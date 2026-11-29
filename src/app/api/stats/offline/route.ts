import { offlineResultSchema } from "@/lib/validation/api";
import { json, parseBody, rateLimited, withUser } from "@/server/http";

/** Offline bot results: stored separately from online stats and never ranked. */
export async function POST(req: Request) {
  return withUser(async ({ userId, db }) => {
    const limited = await rateLimited(db, `offline:${userId}`, 30, 3600);
    if (limited) return limited;
    const body = await parseBody(req, offlineResultSchema);
    if (!body.ok) return body.res;
    const recorded = await db.rpc<boolean>("record_offline_result", {
      p_user: userId,
      p_match: body.data.matchId,
      p_result: body.data.result,
      p_points: body.data.points,
      p_rounds: body.data.roundsWon,
    });
    return json({ recorded });
  });
}
