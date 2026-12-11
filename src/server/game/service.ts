import { createHash } from "node:crypto";
import { botAction, botDelay, emptyMemory, observe, type BotLevel, type BotMemory } from "@/lib/game/bots";
import { DISCONNECT_GRACE_SECONDS, PRESENCE_SECONDS, ROUND_BREAK_SECONDS, TURN_SECONDS } from "@/lib/game/constants";
import { actorIndex, applyAction, assertInvariants, createMatch } from "@/lib/game/engine";
import { ownerSwap, type OwnerFace, type OwnerGiveMode } from "@/lib/game/owner";
import { projectEvents, projectPrivate, projectPublic } from "@/lib/game/projections";
import { parseState } from "@/lib/game/serialization";
import { secureRng } from "@/lib/game/shuffle";
import type { Actor, GameAction, GameEvent, GameState, Rng } from "@/lib/game/types";
import type { Db } from "@/server/db";
import { isOwnerUser } from "@/server/owner";

export { DISCONNECT_GRACE_SECONDS };

export interface GamePlayerRow {
  player_key: string;
  user_id: string | null;
  seat: number;
  display_name: string;
  avatar: string;
  is_bot: boolean;
  bot_level: BotLevel | null;
  controller: "human" | "bot";
  last_seen_at: string;
}
interface LoadedGame {
  prior: Record<string, unknown> | null;
  game: { id: string; room_id: string; status: string; version: number; turn_deadline: string | null; bot_due_at: string | null };
  state: unknown;
  bot_memory: Record<string, BotMemory>;
  room: { id: string; host_id: string | null; is_public: boolean; mode: string | null };
  players: GamePlayerRow[];
}
interface RoomMember {
  id: string;
  user_id: string | null;
  role: "player" | "spectator";
  seat: number;
  display_name: string;
  avatar: string;
  is_bot: boolean;
  bot_level: BotLevel | null;
  ready: boolean;
}

export type ServiceResult<T = { version: number }> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string; version?: number };
const fail = (status: number, code: string, message: string, version?: number) => ({ ok: false as const, status, code, message, version });

const botKey = (memberId: string) => `bot-${memberId.slice(0, 8)}`;

/** A UUID derived from text, so the same scheduled step always carries the same action id. */
export function deterministicId(text: string): string {
  const h = createHash("sha256").update(text).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Deadlines live in the database; nothing in a server process waits on a timer. */
export function schedule(s: GameState, players: GamePlayerRow[], now: number, rng: Rng) {
  if (s.phase === "MATCH_FINISHED" || s.phase === "ABANDONED") return { deadline: null, botDue: null };
  const at = (sec: number) => new Date(now + sec * 1000).toISOString();
  if (s.phase === "ROUND_FINISHED") return { deadline: at(ROUND_BREAK_SECONDS), botDue: null };
  const actor = players[actorIndex(s)!];
  const botsPresent = players.some((p, i) => p.controller !== "human" && s.players[i].status === "active");
  const catchable = s.unoWindow && !s.unoWindow.declared;
  if (actor.controller !== "human") return { deadline: at(TURN_SECONDS), botDue: new Date(now + botDelay(actor.bot_level ?? "normal", rng)).toISOString() };
  return { deadline: at(TURN_SECONDS), botDue: botsPresent && catchable ? new Date(now + botDelay("normal", rng)).toISOString() : null };
}

function privatesFor(s: GameState, players: GamePlayerRow[]) {
  return players.filter((p) => p.user_id).map((p) => ({ player_key: p.player_key, user_id: p.user_id, private: projectPrivate(s, p.player_key) }));
}

/** Builds the match from the room's current members and creates it atomically. */
export async function startGame(db: Db, roomId: string, userId: string, rng: Rng = secureRng): Promise<ServiceResult<{ gameId: string }>> {
  const loaded = await db.rpc<{ room: { id: string; status: string; game_id: string | null; mode: string | null }; members: RoomMember[] } | null>("load_room", { p_room: roomId });
  if (!loaded) return fail(404, "NOT_FOUND", "Room not found.");
  if (loaded.room.status === "playing" && loaded.room.game_id) return { ok: true, data: { gameId: loaded.room.game_id } };
  const members = loaded.members.filter((m) => m.role === "player").sort((a, b) => a.seat - b.seat);
  if (members.length < 2) return fail(422, "PLAYER_COUNT", "At least two players are needed.");
  const players: GamePlayerRow[] = members.map((m, seat) => ({
    player_key: m.user_id ?? botKey(m.id),
    user_id: m.user_id,
    seat,
    display_name: m.display_name,
    avatar: m.avatar,
    is_bot: m.is_bot,
    bot_level: m.bot_level,
    controller: m.is_bot ? "bot" : "human",
    last_seen_at: new Date().toISOString(),
  }));
  const mode = loaded.room.mode === "no-mercy" ? "no-mercy" : "classic";
  const { state, events } = createMatch(
    players.map((p) => ({ id: p.player_key, name: p.display_name })),
    rng,
    { mode },
  );
  const gameId = crypto.randomUUID();
  const { deadline, botDue } = schedule(state, players, Date.now(), rng);
  const res = await db.rpc<{ game_id?: string; error?: string }>("create_game", {
    p_room: roomId,
    p_user: userId,
    p_game: gameId,
    p_member_ids: members.map((m) => m.id),
    p_players: players,
    p_state: state,
    p_public: projectPublic(state),
    p_privates: privatesFor(state, players),
    p_events: projectEvents(events, null),
    p_deadline: deadline,
    p_bot_due: botDue,
  });
  if (res.game_id) return { ok: true, data: { gameId: res.game_id } };
  if (res.error === "ALREADY_STARTED") return { ok: true, data: { gameId: (res as { game_id: string }).game_id } };
  const messages: Record<string, [number, string]> = {
    NOT_HOST: [403, "Only the host can start the match."],
    NOT_A_MEMBER: [403, "You are not in this room."],
    NOT_READY: [409, "Every player must be ready."],
    STALE_ROOM: [409, "The room changed; try again."],
    PLAYER_IN_OTHER_GAME: [409, "A player is still in another match."],
  };
  const [status, message] = messages[res.error ?? ""] ?? [422, "The match could not start."];
  return fail(status, res.error ?? "START_FAILED", message);
}

/** Applies one engine step and commits it with compare-and-swap. */
async function commitStep(
  db: Db,
  loaded: LoadedGame,
  state: GameState,
  actor: Actor,
  action: GameAction,
  actionId: string,
  userId: string | null,
  rng: Rng,
  overrideNext?: (s: GameState) => GameState,
): Promise<ServiceResult> {
  const res = applyAction(state, actor, action, rng);
  if (!res.ok) return fail(422, res.code, res.message, state.version);
  const next = overrideNext ? overrideNext(res.state) : res.state;
  return commitState(db, loaded, state, next, res.events, actionId, userId, rng);
}

/**
 * Ends a match once no human is left to play it. The best remaining seat wins, so a player who
 * forfeited still takes the loss; with no active seat at all it is abandoned (no statistics).
 */
export function finishWithoutHumans(next: GameState, players: GamePlayerRow[]): GameState {
  if (next.phase === "MATCH_FINISHED" || next.phase === "ABANDONED") return next;
  if (players.some((p) => p.user_id && next.players[p.seat].status === "active")) return next;
  const active = next.players.map((p, seat) => ({ p, seat })).filter((x) => x.p.status === "active");
  if (active.length === 0) return { ...next, phase: "ABANDONED" };
  const winner = active.reduce((best, x) => (x.p.score > best.p.score ? x : best));
  return {
    ...next,
    phase: "MATCH_FINISHED",
    winnerId: winner.p.id,
    pendingWild: null,
    pendingDrawFour: null,
    drawnCardId: null,
    unoWindow: null,
    unoPreDeclared: null,
  };
}

async function commitState(db: Db, loaded: LoadedGame, prev: GameState, rawNext: GameState, events: GameEvent[], actionId: string, userId: string | null, rng: Rng): Promise<ServiceResult> {
  const players = loaded.players;
  const next = finishWithoutHumans(rawNext, players);
  if (next !== rawNext && next.phase === "MATCH_FINISHED" && next.winnerId) events.push({ type: "MATCH_FINISHED", winnerId: next.winnerId });
  const memory: Record<string, BotMemory> = { ...loaded.bot_memory };
  for (const p of players)
    if (p.controller !== "human") memory[p.player_key] = observe(memory[p.player_key] ?? emptyMemory(), projectEvents(events, p.player_key), prev.activeColor);
  const finished = next.phase === "MATCH_FINISHED" || next.phase === "ABANDONED";
  const results =
    next.phase === "MATCH_FINISHED"
      ? players
          .filter((p) => p.user_id)
          .map((p) => {
            const ps = next.players[p.seat];
            return {
              user_id: p.user_id,
              result: next.winnerId === p.player_key ? "win" : ps.status === "forfeited" ? "forfeit" : "loss",
              points: ps.score,
              rounds_won: ps.roundsWon,
              players: next.players.length,
            };
          })
      : null;
  const { deadline, botDue } = schedule(next, players, Date.now(), rng);
  const res = await db.rpc<{ ok: boolean; duplicate?: boolean; reason?: string; version?: number; response?: { version: number } }>("commit_game_action", {
    p_game: loaded.game.id,
    p_expected_version: prev.version,
    p_action_id: actionId,
    p_user: userId,
    p_state: next,
    p_public: projectPublic(next),
    p_privates: privatesFor(next, players),
    p_events: projectEvents(events, null),
    p_deadline: deadline,
    p_bot_due: botDue,
    p_bot_memory: memory,
    p_rounds: next.roundResults.slice(prev.roundResults.length).map((r) => ({ round: r.round, winner_key: r.winnerId, points: r.points, hand_points: r.handPoints })),
    p_results: results,
    p_status: next.phase === "ABANDONED" ? "abandoned" : finished ? "finished" : "active",
    p_response: { version: next.version },
  });
  if (res.ok && res.duplicate) return { ok: true, data: { version: res.response?.version ?? next.version } };
  if (res.ok) return { ok: true, data: { version: res.version! } };
  return fail(409, "VERSION_CONFLICT", "The game moved on; your view has been refreshed.", res.version);
}

async function load(db: Db, gameId: string, actionId?: string) {
  const loaded = await db.rpc<LoadedGame | null>("load_game", { p_game: gameId, p_action_id: actionId ?? null });
  if (!loaded) return null;
  const state = parseState(loaded.state);
  if (!state) throw new Error(`stored state for game ${gameId} failed validation`);
  return { loaded, state };
}

/** A player's action, validated by the same engine bots and local games use. */
export async function submitAction(
  db: Db,
  gameId: string,
  userId: string,
  req: { actionId: string; expectedVersion: number; action: GameAction },
  rng: Rng = secureRng,
): Promise<ServiceResult> {
  const got = await load(db, gameId, req.actionId);
  if (!got) return fail(404, "NOT_FOUND", "Game not found.");
  const { loaded, state } = got;
  if (loaded.prior) return { ok: true, data: { version: Number(loaded.prior.version) } };
  const me = loaded.players.find((p) => p.user_id === userId);
  if (!me) return fail(403, "NOT_A_PLAYER", "Only seated players can act.");
  if (loaded.game.status !== "active") return fail(409, "MATCH_OVER", "The match is over.", state.version);
  if (state.version !== req.expectedVersion) return fail(409, "VERSION_CONFLICT", "The game moved on; your view has been refreshed.", state.version);
  return commitStep(db, loaded, state, { kind: "player", id: me.player_key }, req.action, req.actionId, userId, rng);
}

/**
 * The owner's for-fun hand swap, applied to their own seat only. The account is checked here from
 * the session's user id, so a client can never claim to be the owner, and the change is committed
 * with the same compare-and-swap as a normal action.
 */
export async function ownerGive(
  db: Db,
  gameId: string,
  userId: string,
  req: { actionId: string; expectedVersion: number; face: OwnerFace; mode: OwnerGiveMode; cardId?: string },
  rng: Rng = secureRng,
): Promise<ServiceResult> {
  if (!(await isOwnerUser(userId))) return fail(403, "NOT_OWNER", "This tool belongs to the owner account.");
  const got = await load(db, gameId, req.actionId);
  if (!got) return fail(404, "NOT_FOUND", "Game not found.");
  const { loaded, state } = got;
  if (loaded.prior) return { ok: true, data: { version: Number(loaded.prior.version) } };
  const me = loaded.players.find((p) => p.user_id === userId);
  if (!me) return fail(403, "NOT_A_PLAYER", "Only seated players can act.");
  if (loaded.game.status !== "active") return fail(409, "MATCH_OVER", "The match is over.", state.version);
  if (state.version !== req.expectedVersion) return fail(409, "VERSION_CONFLICT", "The game moved on; your view has been refreshed.", state.version);
  const next = ownerSwap(state, me.player_key, req.face, req.mode, req.cardId);
  if (!next)
    return fail(
      422,
      "NO_CHANGE",
      req.mode === "swap"
        ? "Pick a different card to swap — that change would do nothing."
        : req.mode === "replace-hand"
          ? "That card is already all you hold."
          : "That card is already in your hand.",
      state.version,
    );
  assertInvariants(next);
  return commitState(db, loaded, state, next, [], req.actionId, userId, rng);
}

/**
 * Forfeits one player's seat in an active game, whatever the reason (a disconnect, or the account
 * being deleted). Returns null when there is nothing to give up.
 */
export async function forfeitSeat(db: Db, gameId: string, userId: string, rng: Rng = secureRng): Promise<ServiceResult | null> {
  const got = await load(db, gameId);
  if (!got || got.loaded.game.status !== "active") return null;
  const { loaded, state } = got;
  const me = loaded.players.find((p) => p.user_id === userId);
  if (!me || state.players[me.seat].status !== "active") return null;
  const id = deterministicId(`leave:${gameId}:${state.version}:${me.player_key}`);
  return commitStep(db, loaded, state, { kind: "player", id: me.player_key }, { type: "LEAVE_GAME" }, id, userId, rng);
}

/**
 * Advances a game whose bot or deadline is due. Safe to call from any number of clients and
 * the cron job at once: the action id is derived from the version, so only one commit lands.
 */
export async function processDue(db: Db, gameId: string, now = Date.now(), rng: Rng = secureRng): Promise<ServiceResult | null> {
  const got = await load(db, gameId);
  if (!got || got.loaded.game.status !== "active") return null;
  const { loaded, state } = got;
  const t = (iso: string | null) => (iso ? Date.parse(iso) : Infinity);
  const seen = (p: GamePlayerRow) => now - Date.parse(p.last_seen_at);
  // A player whose connection has been gone past the grace period forfeits, whether or not it is
  // their turn: they are out of this match, it counts as a loss, and they are free to play again.
  const gone = loaded.players.find(
    (p) => p.user_id && state.players[p.seat].status === "active" && seen(p) > DISCONNECT_GRACE_SECONDS * 1000,
  );
  if (gone) {
    const id = deterministicId(`leave:${gameId}:${state.version}:${gone.player_key}`);
    return commitStep(db, loaded, state, { kind: "player", id: gone.player_key }, { type: "LEAVE_GAME" }, id, gone.user_id, rng);
  }
  const botDue = t(loaded.game.bot_due_at) <= now;
  const deadlineDue = t(loaded.game.turn_deadline) <= now;
  if (!botDue && !deadlineDue) return null;
  const id = deterministicId(`tick:${gameId}:${state.version}`);
  const asBot = (p: GamePlayerRow) => {
    const a = botAction(state, p.player_key, p.bot_level ?? "normal", loaded.bot_memory[p.player_key] ?? emptyMemory(), rng);
    return a ? { p, a } : null;
  };
  const actor = actorIndex(state);
  const actorRow = actor === null ? null : loaded.players[actor];
  // A human whose heartbeat has stopped cannot see the table, so their turn is held until the
  // forfeit grace runs out instead of spending their cards for them.
  const actorAway = Boolean(
    actorRow && actorRow.controller === "human" && actorRow.user_id && seen(actorRow) > PRESENCE_SECONDS * 1000,
  );
  const botSeats = loaded.players.filter((p) => p.controller !== "human" && state.players[p.seat].status === "active");
  if (botDue || deadlineDue) {
    // UNO catches and declarations by bots that are not the actor come first.
    for (const p of botSeats) {
      if (p.seat === actor) continue;
      const d = asBot(p);
      if (d && (d.a.type === "CATCH_UNO" || d.a.type === "DECLARE_UNO")) return commitStep(db, loaded, state, { kind: "player", id: p.player_key }, d.a, id, null, rng);
    }
    if (actorRow && actorRow.controller !== "human") {
      const d = asBot(actorRow);
      if (d) return commitStep(db, loaded, state, { kind: "player", id: actorRow.player_key }, d.a, id, null, rng);
    }
  }
  if (!deadlineDue) {
    // A bot had nothing to do (it chose not to catch): stop polling until the next commit.
    await db.rpc("clear_bot_due", { p_game: gameId, p_version: state.version });
    return null;
  }
  if (actorAway) return null;
  if (state.phase === "ROUND_FINISHED") return commitStep(db, loaded, state, { kind: "system" }, { type: "START_NEXT_ROUND" }, id, null, rng);
  return commitStep(db, loaded, state, { kind: "system" }, { type: "HANDLE_TURN_TIMEOUT" }, id, null, rng);
}

export type { LoadedGame };
