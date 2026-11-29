import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requirePublicEnv } from "@/config/env";

/** Privileged client. The secret key is read only on the server and never reaches a bundle. */
export function createAdminClient() {
  const { supabaseUrl } = requirePublicEnv();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set (server-only, see .env.example).");
  return createClient(supabaseUrl, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
