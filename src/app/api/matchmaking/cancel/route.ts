import { json, withUser } from "@/server/http";

/** sendBeacon target used when the search page is closed (beacons can only POST). */
export async function POST() {
  return withUser(async ({ userId, db }) => {
    await db.rpc("cancel_matchmaking", { p_user: userId });
    return json({ ok: true });
  });
}
