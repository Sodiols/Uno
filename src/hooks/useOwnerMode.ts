"use client";
import { useAuth } from "@/features/authentication/useAuth";
import { isOwnerEmail } from "@/lib/owner";

/**
 * True only for the signed-in owner account. Used for tools that are for fun and offline-only,
 * so the session email is all that is needed (there is no server state to protect).
 */
export function useOwnerMode(): boolean {
  const { user } = useAuth();
  return isOwnerEmail(user?.email);
}
