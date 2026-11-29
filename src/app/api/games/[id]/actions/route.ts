import { z } from "zod";
import { actionRequestSchema } from "@/lib/game/validation";
import { submitAction } from "@/server/game/service";
import { error, json, parseBody, rateLimited, withUser } from "@/server/http";

export async function POST(req: Request, ctx: RouteContext<"/api/games/[id]/actions">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return error(404, "NOT_FOUND", "Game not found.");
  return withUser(async ({ userId, db }) => {
    const limited = await rateLimited(db, `action:${userId}`, 120, 60);
    if (limited) return limited;
    const body = await parseBody(req, actionRequestSchema);
    if (!body.ok) return body.res;
    const res = await submitAction(db, id, userId, body.data);
    return res.ok ? json(res.data) : error(res.status, res.code, res.message, res.version ? { version: res.version } : {});
  });
}
