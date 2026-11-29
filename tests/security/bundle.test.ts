import { loadEnvConfig } from "@next/env";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

loadEnvConfig(process.cwd());
const STATIC = join(process.cwd(), ".next", "static");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe.skipIf(!existsSync(STATIC))("client bundles (after `npm run build`)", () => {
  const all = files(STATIC).filter((f) => /\.(js|css|json|html)$/.test(f));
  const text = all.map((f) => readFileSync(f, "utf8")).join("\n");

  it("contain no server secret, by value or by name", () => {
    expect(all.length).toBeGreaterThan(0);
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (secret) expect(text.includes(secret)).toBe(false);
    const cron = process.env.CRON_SECRET;
    if (cron) expect(text.includes(cron)).toBe(false);
    expect(text).not.toMatch(/sb_secret_[A-Za-z0-9_-]{8,}/);
    expect(text).not.toContain("SUPABASE_SECRET_KEY");
  });
});
