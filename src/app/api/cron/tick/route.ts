import { timingSafeEqual } from "node:crypto";
import { isSupabaseConfigured } from "@/config/env";
import { supabaseDb } from "@/server/db";
import { processDue } from "@/server/game/service";
import { error, json } from "@/server/http";

/**
 * Durable fallback scheduler: advances every game with a due bot move or expired deadline,
 * so matches progress even when every browser has closed. Call it every minute (see README).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret)))
    return error(401, "UNAUTHORIZED", "Missing or wrong cron secret.");
  if (!isSupabaseConfigured()) return error(503, "NOT_CONFIGURED", "Supabase is not configured.");
  const db = supabaseDb();
  const started = Date.now();
  let advanced = 0;
  // Several passes so a run of bot turns completes within one invocation (bounded to ~50s).
  while (Date.now() - started < 50_000) {
    const ids = await db.rpc<string[]>("due_games", { p_limit: 25 });
    if (!ids.length) break;
    const results = await Promise.all(ids.map((id) => processDue(db, id).catch(() => null)));
    const n = results.filter((r) => r?.ok).length;
    advanced += n;
    if (n === 0) break;
  }
  return json({ advanced });
}
