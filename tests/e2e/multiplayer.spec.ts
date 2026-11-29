import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Two independent browser contexts against a real Supabase backend. Needs the app built with
 * Supabase env vars, anonymous sign-ins enabled, and E2E_SUPABASE=1 (see README > Testing).
 */
test.skip(!process.env.E2E_SUPABASE, "Set E2E_SUPABASE=1 with a configured Supabase project to run multiplayer tests");

async function guest(browser: Browser, name: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/rooms/create");
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  return page;
}

test("two guests play a real match in a private room, with refresh recovery", async ({ browser }) => {
  const host = await guest(browser, "Hosty");
  await host.getByRole("button", { name: "Create room" }).click();
  await expect(host).toHaveURL(/\/room\/[A-Z2-9]{6}$/);
  const code = host.url().split("/").pop()!;

  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(`/room/${code}`);
  await friend.getByLabel("Display name").fill("Friendo");
  await friend.getByRole("button", { name: "Continue as guest" }).click();
  await expect(friend.getByText("Hosty")).toBeVisible();
  await friend.getByRole("button", { name: "I'm ready" }).click();

  await expect(host.getByText("Friendo")).toBeVisible();
  await host.getByRole("button", { name: "Start match" }).click();
  await expect(host).toHaveURL(/\/game\//);
  await expect(friend).toHaveURL(/\/game\//);

  // Whoever is up draws; the other sees the turn move on (synchronised through Supabase).
  const actor = (await host.getByText("Your turn").count()) ? host : friend;
  const other = actor === host ? friend : host;
  await actor.getByRole("button", { name: /Draw pile/ }).click();
  await expect(other.getByText(/turn/).first()).toBeVisible();

  // Refresh recovery: the same private hand comes back.
  const hand = other.getByRole("toolbar", { name: /Your hand/ });
  const before = await hand.getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("data-card")).sort());
  await other.reload();
  await expect(hand).toBeVisible({ timeout: 20_000 });
  const after = await hand.getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("data-card")).sort());
  expect(after).toEqual(before);
});
