import { beforeAll, describe, expect, it } from "vitest";
import { actionRequestSchema } from "@/lib/game/validation";
import { createTestDb, type TestDb } from "../integration/db";
import { join, startedGame } from "../integration/fixtures";

let t: TestDb;
let g: Awaited<ReturnType<typeof startedGame>>;
let outsider: string;
beforeAll(async () => {
  t = await createTestDb();
  g = await startedGame(t, { spectators: true });
  outsider = await t.createUser();
  await t.db.rpc("game_heartbeat", { p_user: g.a, p_game: g.gameId });
});

const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission denied/);

describe("hidden information", () => {
  it("a player reads only their own hand", async () => {
    const rows = await t.asUser<{ user_id: string }>(g.b, `select user_id from public.player_hands where game_id = $1`, [g.gameId]);
    expect(rows.map((r) => r.user_id)).toEqual([g.b]);
    expect(await t.asUser(g.b, `select * from public.player_hands where user_id = $1`, [g.a])).toHaveLength(0);
  });

  it("nobody but the server reads the draw pile, full state or challenge evidence", async () => {
    await denied(t.asUser(g.a, `select state from public.game_secrets`));
    await denied(t.asUser(g.a, `select * from public.game_actions`));
    await denied(t.asUser(g.a, `select * from public.rate_limits`));
    await denied(t.asUser(null, `select * from public.games`));
  });

  it("the public game row carries no hidden card", async () => {
    const [{ state }] = (await t.pg.query<{ state: { drawPile: { id: string }[]; players: { hand: { id: string }[] }[] } }>(`select state from public.game_secrets where game_id = $1`, [g.gameId])).rows;
    const rows = await t.asUser<{ public_state: unknown }>(g.a, `select public_state from public.games where id = $1`, [g.gameId]);
    const json = JSON.stringify(rows[0].public_state);
    for (const c of [...state.drawPile, ...state.players.flatMap((p) => p.hand)]) expect(json).not.toContain(`"${c.id}"`);
    const events = JSON.stringify(await t.asUser(g.a, `select events from public.game_events where game_id = $1`, [g.gameId]));
    expect(events).not.toContain('"private"');
  });

  it("spectators see the game but never a hand", async () => {
    const d = await t.createUser();
    await join(t, d, g.code, true);
    expect(await t.asUser(d, `select id from public.games where id = $1`, [g.gameId])).toHaveLength(1);
    expect(await t.asUser(d, `select * from public.player_hands where game_id = $1`, [g.gameId])).toHaveLength(0);
  });
});

describe("no client writes", () => {
  it("clients cannot modify authoritative state", async () => {
    await denied(t.asUser(g.a, `update public.games set version = version + 1 where id = $1`, [g.gameId]));
    await denied(t.asUser(g.a, `update public.player_hands set private_view = '{}'::jsonb where user_id = $1`, [g.a]));
    await denied(t.asUser(g.a, `insert into public.game_events (game_id, version, events) values ($1, 999, '[]')`, [g.gameId]));
    await denied(t.asUser(g.a, `delete from public.room_players where user_id = $1`, [g.b]));
  });

  it("privileged functions are not executable by clients", async () => {
    for (const sql of [
      `select public.commit_game_action(null, 1, null, null, null, null, null, null, null, null, null, null, null, null, null)`,
      `select public.create_room($1, 'AAAAAA', 4, false, 'x', 'red-oval', '{}')`,
      `select public.room_update($1, null, 'add_bot', '{}')`,
      `select public.matchmake($1, 2, 'x', 'red-oval', 'BBBBBB')`,
      `select public.record_stats($1, 'online', 'win', 999, 9)`,
      `select public.load_game(null)`,
    ])
      await denied(t.asUser(g.a, sql, sql.includes("$1") ? [g.a] : []));
  });

  it("profiles: only own display name and avatar are editable", async () => {
    const other = await t.asUser(g.a, `update public.profiles set display_name = 'Hacked' where id = $1 returning id`, [g.b]);
    expect(other).toHaveLength(0);
    expect(await t.asUser(g.a, `update public.profiles set display_name = 'Ada' where id = $1 returning id`, [g.a])).toHaveLength(1);
    await denied(t.asUser(g.a, `update public.profiles set is_guest = false where id = $1`, [g.a]));
    await denied(t.asUser(null, `select * from public.profiles`));
  });
});

describe("membership", () => {
  it("non-members cannot read rooms, codes or games", async () => {
    expect(await t.asUser(outsider, `select code from public.rooms`)).toHaveLength(0);
    expect(await t.asUser(outsider, `select id from public.games`)).toHaveLength(0);
    expect(await t.asUser(outsider, `select * from public.room_players`)).toHaveLength(0);
  });

  it("private Realtime topics deliver only to members", async () => {
    const topic = `game:${g.gameId}`;
    await t.pg.query(`select realtime.send(jsonb_build_object('version', 1), 'state', $1, true)`, [topic]);
    const sql = `select payload from realtime.messages where topic = $1`;
    expect((await t.asUser(g.a, sql, [topic], topic)).length).toBeGreaterThan(0);
    expect(await t.asUser(outsider, sql, [topic], topic)).toHaveLength(0);
    await expect(t.asUser(outsider, `insert into realtime.messages (topic, extension) values ($1, 'presence')`, [topic], topic)).rejects.toThrow(/row-level security/);
    await t.asUser(g.a, `insert into realtime.messages (topic, extension) values ($1, 'presence')`, [topic], topic);
  });

  it("game broadcasts carry only a version number", async () => {
    const rows = (await t.pg.query<{ payload: object }>(`select payload from realtime.messages where topic = $1 and extension = 'broadcast'`, [`game:${g.gameId}`])).rows;
    for (const r of rows) expect(Object.keys(r.payload)).toEqual(["version"]);
  });
});

describe("request validation", () => {
  it("ignores forged identities and rejects server-only actions", () => {
    const parsed = actionRequestSchema.parse({ actionId: crypto.randomUUID(), expectedVersion: 3, action: { type: "DRAW_CARD" }, userId: "forged", playerId: "x" });
    expect(parsed).not.toHaveProperty("userId");
    expect(parsed).not.toHaveProperty("playerId");
    expect(actionRequestSchema.safeParse({ actionId: crypto.randomUUID(), expectedVersion: 3, action: { type: "HANDLE_TURN_TIMEOUT" } }).success).toBe(false);
    expect(actionRequestSchema.safeParse({ actionId: "nope", expectedVersion: 3, action: { type: "DRAW_CARD" } }).success).toBe(false);
  });

  it("the leaderboard exposes only approved fields", async () => {
    const rows = await t.asUser<Record<string, unknown>>(null, `select * from public.get_leaderboard(10, 0)`);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["avatar", "display_name", "matches_played", "matches_won", "points", "rank", "user_id", "win_rate"]);
  });
});

describe("contact messages", () => {
  it("only the server can write or read them", async () => {
    const id = await t.db.rpc<string>("submit_contact", { p_name: "Ana", p_email: "ana@example.com", p_topic: "feedback", p_message: "Lovely game, thanks!", p_may_quote: true, p_user: null });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await denied(t.asUser(g.a, `select * from public.contact_messages`));
    await denied(t.asUser(null, `select * from public.contact_messages`));
    await denied(t.asUser(g.a, `select public.submit_contact('x', 'x@y.z', 'general', 'long enough text', false, null)`));
    await expect(
      t.db.rpc("submit_contact", { p_name: "Bob", p_email: "bob@example.com", p_topic: "spam", p_message: "hello there friend", p_may_quote: false, p_user: null }),
    ).rejects.toThrow();
  });
});
