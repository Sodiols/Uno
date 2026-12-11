import { matchmakingSchema } from "@/lib/validation/api";
import { startGame } from "@/server/game/service";
import { error, json, parseBody, profileOf, rateLimited, roomCode, withUser } from "@/server/http";

/** Join or keep alive a Quick Play search. Clients call this every few seconds while searching. */
export async function POST(req: Request) {
  return withUser(async ({ userId, db }) => {
    const limited = await rateLimited(db, `matchmaking:${userId}`, 40, 60);
    if (limited) return limited;
    const body = await parseBody(req, matchmakingSchema);
    if (!body.ok) return body.res;
    const profile = await profileOf(userId);
    const res = await db.rpc<{ status: "searching" | "matched" | "in_game"; room_id?: string; game_id?: string; waiting?: number; since?: string }>("matchmake", {
      p_user: userId,
      p_count: body.data.count,
      p_name: profile.display_name,
      p_avatar: profile.avatar,
      p_code: roomCode(),
      p_mode: body.data.mode,
    });
    if (res.status === "matched") {
      // Any matched player may start a matchmade room; create_game makes it happen exactly once.
      const started = await startGame(db, res.room_id!, userId);
      if (!started.ok) return error(started.status, started.code, started.message);
      return json({ status: "matched", gameId: started.data.gameId });
    }
    if (res.status === "in_game") return json({ status: "in_game", gameId: res.game_id });
    return json({ status: "searching", waiting: res.waiting ?? 1, since: res.since });
  });
}

export async function DELETE() {
  return withUser(async ({ userId, db }) => {
    await db.rpc("cancel_matchmaking", { p_user: userId });
    return json({ ok: true });
  });
}
