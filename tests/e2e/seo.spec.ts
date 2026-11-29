import { expect, test } from "@playwright/test";

const PUBLIC = ["/", "/play", "/play/bots", "/play/online", "/rooms/create", "/rooms/join", "/how-to-play", "/faq", "/leaderboard", "/contact", "/privacy", "/login", "/register"];

test.describe("SEO and launch checks", () => {
  test.skip(({ isMobile }) => isMobile, "markup is the same on every device");

  test("every public page has a unique title, description, canonical and share image", async ({ page }) => {
    const titles = new Set<string>();
    for (const path of PUBLIC) {
      await page.goto(path);
      const title = await page.title();
      expect(title.length, path).toBeGreaterThan(5);
      expect(titles.has(title), `duplicate title on ${path}: ${title}`).toBe(false);
      titles.add(title);
      const meta = (sel: string) => page.locator(sel).first().getAttribute("content");
      expect((await meta('meta[name="description"]'))?.length ?? 0, path).toBeGreaterThan(50);
      expect(await meta('meta[property="og:image"]'), path).toMatch(/opengraph-image/);
      expect(await meta('meta[name="twitter:card"]'), path).toBe("summary_large_image");
      expect(await page.locator('link[rel="canonical"]').getAttribute("href"), path).toContain(path === "/" ? "" : path);
      expect(await page.locator('meta[name="robots"][content*="noindex"]').count(), path).toBe(0);
      // Every image has an alt attribute (empty for decorative ones).
      expect(await page.locator("img:not([alt])").count(), path).toBe(0);
      // Internal links in the footer.
      await expect(page.getByRole("contentinfo").getByRole("link", { name: "FAQ" })).toBeVisible();
    }
  });

  test("private pages are not indexed", async ({ request }) => {
    // Checked on the served HTML: /game/local redirects in the browser when no game is saved.
    for (const path of ["/profile", "/settings", "/game/local", "/contact/thanks", "/reset-password"]) {
      const html = await (await request.get(path)).text();
      expect(html, path).toMatch(/<meta name="robots" content="noindex/);
    }
  });

  test("robots.txt, sitemap.xml, manifest, icons and share image are served", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Sitemap:");
    expect(robots).toContain("Disallow: /api/");
    const sitemap = await (await request.get("/sitemap.xml")).text();
    for (const p of ["/faq", "/how-to-play", "/privacy"]) expect(sitemap).toContain(p);
    expect((await request.get("/manifest.webmanifest")).ok()).toBe(true);
    expect((await request.get("/favicon.ico")).headers()["content-type"]).toContain("image");
    expect((await request.get("/icon.svg")).ok()).toBe(true);
    expect((await request.get("/apple-icon.png")).ok()).toBe(true);
    const og = await request.get("/opengraph-image");
    expect(og.headers()["content-type"]).toBe("image/png");
  });

  test("unknown pages return a real 404 with a way back", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Nothing on this table" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Home" }).first()).toBeVisible();
  });

  test("structured data is present on home and FAQ", async ({ page }) => {
    await page.goto("/");
    expect(await page.locator('script[type="application/ld+json"]').first().textContent()).toContain("VideoGame");
    await page.goto("/faq");
    expect(await page.locator('script[type="application/ld+json"]').first().textContent()).toContain("FAQPage");
  });

  test("cookie banner: analytics wait for consent and the choice persists", async ({ page }) => {
    await page.goto("/how-to-play");
    const banner = page.getByRole("region", { name: "Cookie consent" });
    await expect(banner).toBeVisible();
    expect(await page.locator('script[src*="googletagmanager"]').count()).toBe(0);
    await banner.getByRole("button", { name: "Decline" }).click();
    await page.reload();
    await expect(banner).toHaveCount(0);
  });

  test("contact form validates before sending and carries spam protection", async ({ page }) => {
    await page.goto("/contact");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("Write at least 10 characters.")).toBeVisible();
    await expect(page.getByText("Enter a valid email so we can reply.")).toBeVisible();
    expect(await page.locator('input[name="botcheck"]').count()).toBe(1); // Web3Forms honeypot
    expect(await page.locator('input[name="access_key"]').count()).toBe(1);
  });
});
