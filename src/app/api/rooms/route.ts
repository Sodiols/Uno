import { createRoomSchema } from "@/lib/validation/api";
import { DbError } from "@/server/db";
import { error, json, parseBody, profileOf, rateLimited, roomCode, withUser } from "@/server/http";

export async function POST(req: Request) {
  return withUser(async ({ userId, db }) => {
    const body = await parseBody(req, createRoomSchema);
    if (!body.ok) return body.res;
    const limited = await rateLimited(db, `room-create:${userId}`, 10, 600);
    if (limited) return limited;
    const profile = await profileOf(userId);
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await db.rpc<{ room_id?: string; code?: string; error?: string; game_id?: string }>("create_room", {
          p_user: userId,
          p_code: roomCode(),
          p_capacity: body.data.capacity,
          p_allow_spectators: body.data.allowSpectators,
          p_name: profile.display_name,
          p_avatar: profile.avatar,
          p_bots: body.data.bots,
          p_mode: body.data.mode,
        });
        if (res.error === "IN_ACTIVE_GAME") return error(409, res.error, "Finish or leave your current match first.", { gameId: res.game_id });
        if (res.error) return error(422, res.error, "Too many bots for that room size.");
        return json({ roomId: res.room_id, code: res.code }, 201);
      } catch (e) {
        if (!(e instanceof DbError && /duplicate key/.test(e.message))) throw e; // retry only a code collision
      }
    }
    return error(503, "CODE_EXHAUSTED", "Could not allocate a room code. Try again.");
  });
}
