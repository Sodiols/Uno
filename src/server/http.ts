import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { isSupabaseConfigured } from "@/config/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserId } from "@/lib/supabase/server";
import { supabaseDb, type Db } from "./db";

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const error = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  json({ error: { code, message, ...extra } }, status);

/** Authenticated route wrapper: verified user id, server Db, structured errors without internals. */
export async function withUser(fn: (ctx: { userId: string; db: Db }) => Promise<Response>): Promise<Response> {
  if (!isSupabaseConfigured()) return error(503, "NOT_CONFIGURED", "Online play is not configured on this server.");
  const userId = await getUserId();
  if (!userId) return error(401, "UNAUTHENTICATED", "Sign in or continue as a guest first.");
  try {
    return await fn({ userId, db: supabaseDb() });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", route: "api", message: e instanceof Error ? e.message : "unknown" }));
    return error(500, "SERVER_ERROR", "Something went wrong. Please try again.");
  }
}

export async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<{ ok: true; data: T } | { ok: false; res: Response }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = {};
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, res: error(400, "INVALID_REQUEST", "The request was not valid.") };
  return { ok: true, data: parsed.data };
}

/** Database-backed limiter, consistent across every server instance. */
export async function rateLimited(db: Db, key: string, limit: number, windowSeconds: number): Promise<Response | null> {
  const ok = await db.rpc<boolean>("check_rate_limit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  return ok ? null : error(429, "RATE_LIMITED", "Too many requests. Wait a moment and try again.");
}

export async function profileOf(userId: string): Promise<{ display_name: string; avatar: string }> {
  const { data } = await createAdminClient().from("profiles").select("display_name, avatar").eq("id", userId).single();
  return data ?? { display_name: "Guest", avatar: "red-oval" };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function roomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
