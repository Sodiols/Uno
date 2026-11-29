import { z } from "zod";
import { isSupabaseConfigured } from "@/config/env";
import { getUserId } from "@/lib/supabase/server";
import { supabaseDb } from "@/server/db";
import { error, json, parseBody, rateLimited } from "@/server/http";
import { verifyTurnstile } from "@/server/turnstile";

const contactSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  topic: z.enum(["general", "bug", "feedback", "account"]),
  message: z.string().trim().min(10).max(4000),
  mayQuote: z.boolean(),
  token: z.string().max(4096).optional(),
  // Honeypot: real people never see or fill this field.
  website: z.string().max(0).optional(),
});

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) return error(503, "NOT_CONFIGURED", "The contact form is not available on this server.");
  const body = await parseBody(req, contactSchema);
  if (!body.ok) return error(400, "INVALID_REQUEST", "Check the form: every field is required and the message needs at least 10 characters.");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  try {
    const db = supabaseDb();
    const limited = await rateLimited(db, `contact:${ip ?? "unknown"}`, 5, 3600);
    if (limited) return limited;
    if (!(await verifyTurnstile(body.data.token, ip))) return error(403, "CAPTCHA_FAILED", "The spam check did not pass. Please try again.");
    const userId = await getUserId().catch(() => null);
    await db.rpc("submit_contact", {
      p_name: body.data.name,
      p_email: body.data.email,
      p_topic: body.data.topic,
      p_message: body.data.message,
      p_may_quote: body.data.mayQuote,
      p_user: userId,
    });
    return json({ ok: true }, 201);
  } catch (e) {
    console.error(JSON.stringify({ level: "error", route: "contact", message: e instanceof Error ? e.message : "unknown" }));
    return error(500, "SERVER_ERROR", "Your message could not be sent. Please try again later.");
  }
}
