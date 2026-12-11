import { z } from "zod";
import { roomOpSchema } from "@/lib/validation/api";
import { startGame } from "@/server/game/service";
import { error, json, parseBody, rateLimited, withUser } from "@/server/http";

const ERRORS: Record<string, [number, string]> = {
  NOT_HOST: [403, "Only the host can do that."],
  NOT_A_MEMBER: [403, "You are not in this room."],
  STARTED: [409, "The match has already started."],
  FULL: [409, "The room is full."],
  CAPACITY_BELOW_PLAYERS: [409, "Remove players before shrinking the room."],
  NOT_FOUND: [404, "Room not found."],
};

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[id]">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return error(404, "NOT_FOUND", "Room not found.");
  return withUser(async ({ userId, db }) => {
    const body = await parseBody(req, roomOpSchema);
    if (!body.ok) return body.res;
    const op = body.data;
    if (op.op !== "heartbeat" && op.op !== "prune") {
      const limited = await rateLimited(db, `room-op:${userId}`, 60, 60);
      if (limited) return limited;
    }
    switch (op.op) {
      case "heartbeat":
        await db.rpc("room_heartbeat", { p_user: userId, p_room: id });
        return json({ ok: true });
      case "prune":
        // Drops lobby members whose tab was closed and hands the room to someone still here.
        await db.rpc("prune_lobby", { p_room: id });
        return json({ ok: true });
      case "leave":
        await db.rpc("leave_room", { p_user: userId, p_room: id });
        return json({ ok: true });
      case "start": {
        const res = await startGame(db, id, userId);
        return res.ok ? json({ gameId: res.data.gameId }) : error(res.status, res.code, res.message);
      }
    }
    const args =
      op.op === "ready"
        ? { ready: op.ready }
        : op.op === "add_bot"
          ? { level: op.level }
          : op.op === "bot_level"
            ? { member_id: op.memberId, level: op.level }
            : op.op === "remove"
              ? { member_id: op.memberId }
              : op.op === "transfer_host"
                ? { user_id: op.userId }
                : { capacity: op.capacity, allow_spectators: op.allowSpectators, mode: op.mode };
    const res = await db.rpc<{ ok?: boolean; error?: string }>("room_update", { p_user: userId, p_room: id, p_op: op.op, p_args: args });
    if (res.error) {
      const [status, message] = ERRORS[res.error] ?? [422, "That change is not allowed."];
      return error(status, res.error, message);
    }
    return json({ ok: true });
  });
}
