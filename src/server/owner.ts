import "server-only";
import { isOwnerEmail } from "@/lib/owner";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Resolves the owner account from the verified session's user id, never from anything the client
 * sends. Anonymous guests have no email, so they never match. Only the server may call this.
 */
export async function isOwnerUser(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().auth.admin.getUserById(userId);
  if (error || !data?.user) return false;
  return isOwnerEmail(data.user.email);
}
