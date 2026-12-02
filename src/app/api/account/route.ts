import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { forfeitSeat } from "@/server/game/service";
import { error, json, rateLimited, withUser } from "@/server/http";

/** Deletes the caller's own account. Profile, stats and hands cascade; game history keeps the seat anonymously. */
export async function DELETE(req: Request) {
  if (req.headers.get("x-confirm-delete") !== "DELETE") return error(400, "CONFIRMATION_REQUIRED", "Type DELETE to confirm.");
  return withUser(async ({ userId, db }) => {
    const limited = await rateLimited(db, `account-delete:${userId}`, 3, 3600);
    if (limited) return limited;
    // A seat whose account is about to vanish would never play or forfeit, so give it up first.
    const gameId = await db.rpc<string | null>("in_active_game", { p_user: userId });
    if (gameId) await forfeitSeat(db, gameId, userId);
    const { error: e } = await createAdminClient().auth.admin.deleteUser(userId);
    if (e) return error(500, "DELETE_FAILED", "The account could not be deleted.");
    await (await createClient()).auth.signOut();
    return json({ ok: true });
  });
}
