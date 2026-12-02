import { z } from "zod";
import { processDue } from "@/server/game/service";
import { error, json, rateLimited, withUser } from "@/server/http";

/**
 * Presence for the server plus a nudge: any connected client advances a game whose bot move or
 * deadline is due. Idempotent, so many clients calling at once is harmless.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/games/[id]/heartbeat">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return error(404, "NOT_FOUND", "Game not found.");
  return withUser(async ({ userId, db }) => {
    // Each call reads a game and may advance it, so keep one client from hammering it.
    const limited = await rateLimited(db, `heartbeat:${userId}`, 120, 60);
    if (limited) return limited;
    await db.rpc("game_heartbeat", { p_user: userId, p_game: id });
    const res = await processDue(db, id);
    return json({ advanced: Boolean(res?.ok) });
  });
}
