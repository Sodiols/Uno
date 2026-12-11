import { beforeAll, describe, expect, it } from "vitest";
import { botAction, emptyMemory } from "@/lib/game/bots";
import { actorIndex } from "@/lib/game/engine";
import type { GameState } from "@/lib/game/types";
import { forfeitSeat, processDue, startGame, submitAction } from "@/server/game/service";
import { createTestDb, type TestDb } from "./db";
import { join, makeRoom, ready, startedGame } from "./fixtures";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});

const state = async (gameId: string) => (await t.db.rpc<{ state: GameState }>("load_game", { p_game: gameId })).state;
const uuid = () => crypto.randomUUID();
/** If the opening card was a Wild, the first player names a colour so normal play can begin. */
async function settled(gameId: string) {
  let s = await state(gameId);
  if (s.phase === "CHOOSING_INITIAL_COLOR") {
    await submitAction(t.db, gameId, s.players[s.current].id, { actionId: uuid(), expectedVersion: s.version, action: { type: "CHOOSE_COLOR", color: "red" } });
    s = await state(gameId);
  }
  return s;
}
const setDue = (gameId: string) => t.pg.query(`update public.games set turn_deadline = now() - interval '1 second', bot_due_at = now() - interval '1 second' where id = $1`, [gameId]);

describe("rooms", () => {
  it("creates a room with a code and seats the host", async () => {
    const a = await t.createUser();
    const r = await makeRoom(t, a, { bots: ["easy"] });
    expect(r.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const room = await t.db.rpc<{ room: { host_id: string }; members: { is_bot: boolean }[] }>("load_room", { p_room: r.room_id });
    expect(room.room.host_id).toBe(a);
    expect(room.members).toHaveLength(2);
  });

  it("enforces capacity and rejects bad codes", async () => {
    const [a, b, c] = [await t.createUser(), await t.createUser(), await t.createUser()];
    const r = await makeRoom(t, a, { capacity: 2 });
    expect((await join(t, b, r.code)).room_id).toBe(r.room_id);
    expect((await join(t, c, r.code)).error).toBe("FULL");
    expect((await join(t, c, "ZZZZZZ")).error).toBe("NOT_FOUND");
    expect((await join(t, b, r.code.toLowerCase())).room_id).toBe(r.room_id); // idempotent re-join
  });

  it("only the host manages bots, seats and options", async () => {
    const [a, b] = [await t.createUser(), await t.createUser()];
    const r = await makeRoom(t, a);
    await join(t, b, r.code);
    expect(await t.db.rpc("room_update", { p_user: b, p_room: r.room_id, p_op: "add_bot", p_args: { level: "hard" } })).toEqual({ error: "NOT_HOST" });
    expect(await t.db.rpc("room_update", { p_user: a, p_room: r.room_id, p_op: "add_bot", p_args: { level: "hard" } })).toEqual({ ok: true });
    const room = await t.db.rpc<{ members: { id: string; is_bot: boolean; bot_level: string }[] }>("load_room", { p_room: r.room_id });
    const bot = room.members.find((m) => m.is_bot)!;
    expect(bot.bot_level).toBe("hard");
    await t.db.rpc("room_update", { p_user: a, p_room: r.room_id, p_op: "remove", p_args: { member_id: bot.id } });
    expect(await t.db.rpc("room_update", { p_user: a, p_room: r.room_id, p_op: "options", p_args: { capacity: 1 } })).toMatchObject({ error: expect.any(String) });
    await t.db.rpc("room_update", { p_user: a, p_room: r.room_id, p_op: "transfer_host", p_args: { user_id: b } });
    expect((await t.db.rpc<{ room: { host_id: string } }>("load_room", { p_room: r.room_id })).room.host_id).toBe(b);
  });

  it("migrates the host when the host leaves or goes silent", async () => {
    const [a, b] = [await t.createUser(), await t.createUser()];
    const r = await makeRoom(t, a);
    await join(t, b, r.code);
    await t.pg.query(`update public.room_players set last_seen_at = now() - interval '5 minutes' where user_id = $1`, [a]);
    await t.db.rpc("room_heartbeat", { p_user: b, p_room: r.room_id });
    expect((await t.db.rpc<{ room: { host_id: string } }>("load_room", { p_room: r.room_id })).room.host_id).toBe(b);
    await t.db.rpc("leave_room", { p_user: b, p_room: r.room_id });
    expect((await t.db.rpc<{ room: { host_id: string } }>("load_room", { p_room: r.room_id })).room.host_id).toBe(a);
  });
});

describe("starting a match", () => {
  it("requires the host and every player ready, and starts exactly once", async () => {
    const [a, b] = [await t.createUser(), await t.createUser()];
    const r = await makeRoom(t, a);
    await join(t, b, r.code);
    expect(await startGame(t.db, r.room_id, b)).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect(await startGame(t.db, r.room_id, a)).toMatchObject({ ok: false, code: "NOT_READY" });
    await ready(t, b, r.room_id);
    const first = await startGame(t.db, r.room_id, a);
    const second = await startGame(t.db, r.room_id, a);
    expect(first.ok && second.ok && first.data.gameId === second.data.gameId).toBe(true);
    const s = await state((first as { data: { gameId: string } }).data.gameId);
    expect(s.players).toHaveLength(2);
    expect(s.players.flatMap((p) => p.hand).length + s.drawPile.length + s.discardPile.length).toBe(108);
  });

  it("stops a player joining a second active match", async () => {
    const g = await startedGame(t);
    const c = await t.createUser();
    const other = await makeRoom(t, c);
    expect((await join(t, g.a, other.code)).error).toBe("IN_ACTIVE_GAME");
  });
});

describe("authoritative actions", () => {
  it("rejects acting out of turn and cards not owned", async () => {
    const g = await startedGame(t);
    const s = await settled(g.gameId);
    const actor = s.players[actorIndex(s)!].id;
    const other = actor === g.a ? g.b : g.a;
    expect(await submitAction(t.db, g.gameId, other, { actionId: uuid(), expectedVersion: s.version, action: { type: "DRAW_CARD" } })).toMatchObject({
      ok: false,
      code: "NOT_YOUR_TURN",
    });
    const notMine = s.players.find((p) => p.id === other)!.hand[0].id;
    const res = await submitAction(t.db, g.gameId, actor, { actionId: uuid(), expectedVersion: s.version, action: { type: "PLAY_CARD", cardId: notMine } });
    expect(res).toMatchObject({ ok: false, code: "CARD_NOT_IN_HAND" });
  });

  it("is idempotent per action id and rejects stale versions", async () => {
    const g = await startedGame(t);
    const s = await settled(g.gameId);
    const actor = s.players[actorIndex(s)!].id;
    const req = { actionId: uuid(), expectedVersion: s.version, action: { type: "DRAW_CARD" as const } };
    const first = await submitAction(t.db, g.gameId, actor, req);
    const replay = await submitAction(t.db, g.gameId, actor, req);
    expect(first).toEqual({ ok: true, data: { version: s.version + 1 } });
    expect(replay).toEqual(first);
    expect((await state(g.gameId)).version).toBe(s.version + 1);
    const stale = await submitAction(t.db, g.gameId, actor, { ...req, actionId: uuid() });
    expect(stale).toMatchObject({ ok: false, status: 409, code: "VERSION_CONFLICT" });
  });

  it("compare-and-swap: two commits against one version, only one lands", async () => {
    const g = await startedGame(t);
    const s = await state(g.gameId);
    const pub = { ...(await t.pg.query<{ public_state: object }>(`select public_state from public.games where id = $1`, [g.gameId])).rows[0].public_state, version: s.version + 1 };
    const args = (id: string) => ({
      p_game: g.gameId, p_expected_version: s.version, p_action_id: id, p_user: null, p_state: { ...s, version: s.version + 1 }, p_public: pub,
      p_privates: [], p_events: [], p_deadline: null, p_bot_due: null, p_bot_memory: null, p_rounds: [], p_results: null, p_status: "active", p_response: {},
    });
    const [x, y] = await Promise.all([t.db.rpc("commit_game_action", args(uuid())), t.db.rpc("commit_game_action", args(uuid()))]);
    expect([x, y]).toContainEqual({ ok: true, version: s.version + 1 });
    expect([x, y]).toContainEqual({ ok: false, reason: "conflict", version: s.version + 1 });
  });

  it("spectators cannot act", async () => {
    const g = await startedGame(t, { spectators: true });
    const d = await t.createUser();
    expect((await join(t, d, g.code, true)).error).toBeUndefined();
    const s = await state(g.gameId);
    expect(await submitAction(t.db, g.gameId, d, { actionId: uuid(), expectedVersion: s.version, action: { type: "DRAW_CARD" } })).toMatchObject({ ok: false, code: "NOT_A_PLAYER" });
  });
});

describe("timeouts, bots and reconnection", () => {
  it("processes an expired turn once, however many callers race", async () => {
    const g = await startedGame(t);
    const before = await state(g.gameId);
    await setDue(g.gameId);
    const results = await Promise.all([processDue(t.db, g.gameId), processDue(t.db, g.gameId), processDue(t.db, g.gameId)]);
    expect(results.filter((r) => r?.ok)).not.toHaveLength(0);
    expect((await state(g.gameId)).version).toBe(before.version + 1);
  });

  it("does nothing before the deadline", async () => {
    const g = await startedGame(t);
    expect(await processDue(t.db, g.gameId, Date.now() - 60_000)).toBeNull();
  });

  it("online bots take their turns through the same engine", async () => {
    const g = await startedGame(t, { bots: ["hard"] });
    for (let i = 0; i < 40; i++) {
      const s = await state(g.gameId);
      const row = (await t.pg.query<{ is_bot: boolean }>(`select is_bot from public.game_players where game_id = $1 and seat = $2`, [g.gameId, actorIndex(s) ?? 0])).rows[0];
      if (!row?.is_bot) break;
      await setDue(g.gameId);
      expect((await processDue(t.db, g.gameId))?.ok).toBe(true);
    }
  });

  it("a disconnected player forfeits, loses and leaves the room", async () => {
    const g = await startedGame(t);
    const s0 = await state(g.gameId);
    const actor = s0.players[actorIndex(s0)!].id;
    const other = actor === g.a ? g.b : g.a;
    await t.pg.query(`update public.game_players set last_seen_at = now() - interval '2 minutes' where game_id = $1 and user_id = $2`, [g.gameId, actor]);
    expect((await processDue(t.db, g.gameId))?.ok).toBe(true);
    const s = await state(g.gameId);
    expect(s.players.find((p) => p.id === actor)!.status).toBe("forfeited");
    // One seat left, so the match ends: the leaver takes the loss, the other player wins.
    expect(s.phase).toBe("MATCH_FINISHED");
    expect(s.winnerId).toBe(other);
    const results = (await t.pg.query<{ user_id: string; result: string }>(`select user_id, result from public.match_results where game_id = $1 order by result`, [g.gameId])).rows;
    expect(results).toEqual([
      { user_id: actor, result: "forfeit" },
      { user_id: other, result: "win" },
    ]);
    // Out of the room for this match, and free to start another.
    expect((await t.pg.query(`select 1 from public.room_players where room_id = $1 and user_id = $2`, [g.roomId, actor])).rows).toHaveLength(0);
    expect(await t.db.rpc("in_active_game", { p_user: actor })).toBeNull();
  });

  it("forfeitSeat gives up a departing account's seat and its room", async () => {
    const g = await startedGame(t);
    expect((await forfeitSeat(t.db, g.gameId, g.a))?.ok).toBe(true);
    const s = await state(g.gameId);
    expect(s.players.find((p) => p.id === g.a)!.status).toBe("forfeited");
    expect((await t.pg.query(`select 1 from public.room_players where room_id = $1 and user_id = $2`, [g.roomId, g.a])).rows).toHaveLength(0);
    expect(await t.db.rpc("in_active_game", { p_user: g.a })).toBeNull();
    // A second call has nothing left to give up.
    expect(await forfeitSeat(t.db, g.gameId, g.a)).toBeNull();
  });

  it("a forfeit in a bigger game leaves the others playing", async () => {
    const g = await startedGame(t, { bots: ["easy"] });
    await t.pg.query(`update public.game_players set last_seen_at = now() - interval '2 minutes' where game_id = $1 and user_id = $2`, [g.gameId, g.a]);
    expect((await processDue(t.db, g.gameId))?.ok).toBe(true);
    const s = await state(g.gameId);
    expect(s.players.find((p) => p.id === g.a)!.status).toBe("forfeited");
    expect(s.phase).not.toBe("MATCH_FINISHED");
    expect((await t.pg.query(`select 1 from public.room_players where room_id = $1 and user_id = $2`, [g.roomId, g.a])).rows).toHaveLength(0);
    expect(await t.db.rpc("in_active_game", { p_user: g.a })).toBeNull();
    expect((await t.db.rpc<{ room_id?: string }>("create_room", { p_user: g.a, p_code: "FRFGT2", p_capacity: 2, p_allow_spectators: false, p_name: "A", p_avatar: "red-oval", p_bots: [] })).room_id).toBeTruthy();
  });

  it("starts a No Mercy room with its own deck and scoring", async () => {
    const g = await startedGame(t, { bots: ["easy"], mode: "no-mercy" });
    const s = await state(g.gameId);
    expect(s.mode).toBe("no-mercy");
    expect(s.targetScore).toBe(1000);
    const cards = s.drawPile.length + s.discardPile.length + s.setAside.length + s.players.reduce((n, p) => n + p.hand.length, 0);
    expect(cards).toBe(168);
    for (const p of s.players) expect(p.hand).toHaveLength(7);
    expect(s.discardPile[0].value).toMatch(/^\d$/);

    // A live online turn commits through the same table and constraint checks.
    for (let step = 0; step < 20; step++) {
      const cur = await state(g.gameId);
      if (cur.phase === "MATCH_FINISHED") break;
      const actor = actorIndex(cur);
      if (actor !== null && [g.a, g.b].includes(cur.players[actor].id)) {
        const action = botAction(cur, cur.players[actor].id, "normal", emptyMemory(), Math.random)!;
        const res = await submitAction(t.db, g.gameId, cur.players[actor].id, { actionId: uuid(), expectedVersion: cur.version, action });
        expect(res.ok).toBe(true);
      } else {
        await setDue(g.gameId);
        await processDue(t.db, g.gameId);
      }
    }
    expect((await state(g.gameId)).version).toBeGreaterThan(1);
  });

  it("Quick Play pairs players only within the same rules", async () => {
    await t.pg.query("delete from public.matchmaking_queue");
    const [a, b, c] = [await t.createUser(), await t.createUser(), await t.createUser()];
    const mm = (u: string, code: string, mode: string) =>
      t.db.rpc<{ status: string; room_id?: string }>("matchmake", { p_user: u, p_count: 2, p_name: "P", p_avatar: "red-oval", p_code: code, p_mode: mode });
    expect((await mm(a, "NMMMAA", "no-mercy")).status).toBe("searching");
    expect((await mm(b, "NMMMAB", "classic")).status).toBe("searching");
    const paired = await mm(c, "NMMMAC", "no-mercy");
    expect(paired.status).toBe("matched");
    const room = await t.db.rpc<{ room: { mode: string } }>("load_room", { p_room: paired.room_id });
    expect(room.room.mode).toBe("no-mercy");
    await t.pg.query("delete from public.matchmaking_queue");
  });

  it("stored private views match the authoritative hands (refresh recovery)", async () => {
    const g = await startedGame(t);
    const s = await state(g.gameId);
    for (const id of [g.a, g.b]) {
      const rows = await t.asUser<{ private_view: { hand: { id: string }[] } }>(id, `select private_view from public.player_hands where game_id = $1`, [g.gameId]);
      expect(rows).toHaveLength(1);
      expect(rows[0].private_view.hand.map((c) => c.id)).toEqual(s.players.find((p) => p.id === id)!.hand.map((c) => c.id));
    }
  });
});

describe("complete online match", () => {
  it("plays to 500, records results and statistics exactly once, and reopens the room", async () => {
    const g = await startedGame(t, { bots: ["normal"] });
    for (let step = 0; step < 5000; step++) {
      const s = await state(g.gameId);
      if (s.phase === "MATCH_FINISHED") break;
      const actor = actorIndex(s);
      const human = actor !== null && [g.a, g.b].includes(s.players[actor].id) ? s.players[actor].id : null;
      if (human) {
        const action = botAction(s, human, "normal", emptyMemory(), Math.random)!;
        const res = await submitAction(t.db, g.gameId, human, { actionId: uuid(), expectedVersion: s.version, action });
        expect(res.ok).toBe(true);
      } else {
        await setDue(g.gameId);
        await processDue(t.db, g.gameId);
      }
    }
    const final = await state(g.gameId);
    expect(final.phase).toBe("MATCH_FINISHED");
    const results = (await t.pg.query<{ user_id: string; result: string }>(`select user_id, result from public.match_results where game_id = $1`, [g.gameId])).rows;
    expect(results).toHaveLength(2);
    const stats = (await t.pg.query<{ matches_played: number }>(`select matches_played from public.player_stats where mode = 'online' and user_id = any($1)`, [[g.a, g.b]])).rows;
    expect(stats.map((r) => r.matches_played)).toEqual([1, 1]);
    const rounds = (await t.pg.query(`select 1 from public.game_rounds where game_id = $1`, [g.gameId])).rows;
    expect(rounds.length).toBe(final.roundResults.length);
    // Replaying or racing the finish cannot award again: the game no longer accepts commits.
    await setDue(g.gameId);
    expect(await processDue(t.db, g.gameId)).toBeNull();
    const room = await t.db.rpc<{ room: { status: string } }>("load_room", { p_room: g.roomId });
    expect(room.room.status).toBe("waiting");
  }, 120_000);
});

describe("matchmaking", () => {
  it("pairs two searching players into one room, race-free, and rejects duplicates", async () => {
    const [a, b] = [await t.createUser(), await t.createUser()];
    const mm = (u: string, code: string) => t.db.rpc<{ status: string; room_id?: string }>("matchmake", { p_user: u, p_count: 2, p_name: "P", p_avatar: "red-oval", p_code: code });
    expect((await mm(a, "MMAAAA")).status).toBe("searching");
    expect((await mm(a, "MMAAAB")).status).toBe("searching"); // heartbeat, not a second entry
    const [x, y] = await Promise.all([mm(b, "MMAAAC"), mm(a, "MMAAAD")]);
    expect(x.status).toBe("matched");
    expect(y.room_id ?? x.room_id).toBe(x.room_id);
    const count = (await t.pg.query(`select 1 from public.matchmaking_queue where user_id = any($1)`, [[a, b]])).rows.length;
    expect(count).toBe(2);
    const started = await startGame(t.db, x.room_id!, b);
    expect(started.ok).toBe(true);
    expect((await t.pg.query(`select 1 from public.matchmaking_queue where user_id = any($1)`, [[a, b]])).rows).toHaveLength(0);
  });

  it("cancels and expires queue entries", async () => {
    const a = await t.createUser();
    await t.db.rpc("matchmake", { p_user: a, p_count: 3, p_name: "P", p_avatar: "red-oval", p_code: "MMBBBB" });
    await t.db.rpc("cancel_matchmaking", { p_user: a });
    expect((await t.pg.query(`select 1 from public.matchmaking_queue where user_id = $1`, [a])).rows).toHaveLength(0);
    await t.db.rpc("matchmake", { p_user: a, p_count: 3, p_name: "P", p_avatar: "red-oval", p_code: "MMBBBC" });
    await t.pg.query(`update public.matchmaking_queue set heartbeat_at = now() - interval '5 minutes' where user_id = $1`, [a]);
    const b = await t.createUser();
    await t.db.rpc("matchmake", { p_user: b, p_count: 3, p_name: "P", p_avatar: "red-oval", p_code: "MMBBBD" });
    expect((await t.pg.query(`select 1 from public.matchmaking_queue where user_id = $1`, [a])).rows).toHaveLength(0);
  });
});

describe("rate limiting and offline stats", () => {
  it("limits per key per window", async () => {
    const hits = [];
    for (let i = 0; i < 4; i++) hits.push(await t.db.rpc<boolean>("check_rate_limit", { p_key: "test:x", p_limit: 3, p_window_seconds: 60 }));
    expect(hits).toEqual([true, true, true, false]);
  });

  it("records an offline result once and keeps it off the leaderboard", async () => {
    const a = await t.createUser();
    const match = uuid();
    expect(await t.db.rpc("record_offline_result", { p_user: a, p_match: match, p_result: "win", p_points: 500, p_rounds: 3 })).toBe(true);
    expect(await t.db.rpc("record_offline_result", { p_user: a, p_match: match, p_result: "win", p_points: 500, p_rounds: 3 })).toBe(false);
    const board = await t.db.rpc<{ user_id: string }[]>("get_leaderboard", { p_limit: 100, p_offset: 0 });
    expect(board.map((r) => r.user_id)).not.toContain(a);
  });
});
