import { startGame } from "@/server/game/service";
import type { TestDb } from "./db";

let codeSeq = 0;
export const nextCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let n = ++codeSeq * 7919 + 100000;
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length);
  }
  return out;
};

export async function makeRoom(t: TestDb, host: string, opts: { capacity?: number; bots?: string[]; spectators?: boolean; mode?: string } = {}) {
  return t.db.rpc<{ room_id: string; code: string; error?: string }>("create_room", {
    p_user: host,
    p_code: nextCode(),
    p_capacity: opts.capacity ?? 4,
    p_allow_spectators: opts.spectators ?? false,
    p_name: "Host",
    p_avatar: "red-oval",
    p_bots: opts.bots ?? [],
    p_mode: opts.mode ?? "classic",
  });
}

export async function join(t: TestDb, user: string, code: string, spectate = false) {
  return t.db.rpc<{ room_id?: string; error?: string }>("join_room", { p_user: user, p_code: code, p_name: "Guest", p_avatar: "blue-ring", p_spectate: spectate });
}

export async function ready(t: TestDb, user: string, room: string) {
  return t.db.rpc("room_update", { p_user: user, p_room: room, p_op: "ready", p_args: { ready: true } });
}

/** Host A and guest B in a started two-human game (plus optional bots). */
export async function startedGame(t: TestDb, opts: { bots?: string[]; spectators?: boolean; mode?: string } = {}) {
  const a = await t.createUser();
  const b = await t.createUser();
  const room = await makeRoom(t, a, opts);
  await join(t, b, room.code);
  await ready(t, b, room.room_id);
  const res = await startGame(t.db, room.room_id, a);
  if (!res.ok) throw new Error(res.code);
  return { a, b, roomId: room.room_id, code: room.code, gameId: res.data.gameId };
}
