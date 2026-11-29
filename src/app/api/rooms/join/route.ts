import { joinRoomSchema } from "@/lib/validation/api";
import { error, json, parseBody, profileOf, rateLimited, withUser } from "@/server/http";

const MESSAGES: Record<string, [number, string]> = {
  NOT_FOUND: [404, "No open room has that code. Check it, or ask the host for a new one."],
  FULL: [409, "That room is full."],
  STARTED: [409, "That match has already started and does not allow spectators."],
  SPECTATING_DISABLED: [403, "This room does not allow spectators."],
  IN_ACTIVE_GAME: [409, "Finish or leave your current match first."],
};

export async function POST(req: Request) {
  return withUser(async ({ userId, db }) => {
    // Limit code attempts per user and per address so codes cannot be brute-forced.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limited = (await rateLimited(db, `room-join:${userId}`, 20, 600)) ?? (await rateLimited(db, `room-join-ip:${ip}`, 60, 600));
    if (limited) return limited;
    const body = await parseBody(req, joinRoomSchema);
    if (!body.ok) return error(400, "INVALID_CODE", "Room codes are 6 letters and digits.");
    const profile = await profileOf(userId);
    const res = await db.rpc<{ room_id?: string; code?: string; error?: string; game_id?: string; status?: string; spectator?: boolean }>("join_room", {
      p_user: userId,
      p_code: body.data.code,
      p_name: profile.display_name,
      p_avatar: profile.avatar,
      p_spectate: body.data.spectate ?? false,
    });
    if (res.error) {
      const [status, message] = MESSAGES[res.error] ?? [422, "Could not join that room."];
      return error(status, res.error, message, res.game_id ? { gameId: res.game_id } : {});
    }
    return json({ roomId: res.room_id, code: res.code, status: res.status, gameId: res.game_id ?? null, spectator: res.spectator ?? false });
  });
}
