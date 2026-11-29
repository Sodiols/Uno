/** Accepts "example.com", "https://example.com/" or "localhost:3000" and returns an absolute origin. */
export function normalizeUrl(raw: string | undefined, fallback = "http://localhost:3000"): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return fallback;
  if (/^https?:\/\//i.test(v)) return v;
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(v) ? "http" : "https"}://${v}`;
}

/** Public configuration. Safe in the browser. */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  appUrl: normalizeUrl(process.env.NEXT_PUBLIC_APP_URL),
};

/** Online features need Supabase; local bot games and the card preview work without it. */
export const isSupabaseConfigured = () => Boolean(publicEnv.supabaseUrl && publicEnv.supabaseKey);

export function requirePublicEnv() {
  if (!isSupabaseConfigured())
    throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).");
  return publicEnv;
}
