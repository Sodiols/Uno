import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";

/** Handles email confirmation, password recovery and email-change links (PKCE code or token hash). */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const nextParam = url.searchParams.get("next") ?? "/profile";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/profile";
  if (!isSupabaseConfigured()) return NextResponse.redirect(new URL("/login?error=not_configured", url.origin));
  const supabase = await createClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      : { error: new Error("missing code") };
  if (error) return NextResponse.redirect(new URL("/login?error=link_invalid", url.origin));
  return NextResponse.redirect(new URL(type === "recovery" ? "/reset-password" : next, url.origin));
}
