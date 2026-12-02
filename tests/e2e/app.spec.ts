import { expect, test, type Page } from "@playwright/test";

const noHorizontalScroll = async (page: Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
};

test("home offers every way in and has no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Play UNO");
  const main = page.getByRole("main");
  for (const name of ["Play online", "Play vs bots", "Create room"]) await expect(main.getByRole("link", { name })).toBeVisible();
  await expect(page.getByLabel("Have a room code?")).toBeVisible();
  await noHorizontalScroll(page);
});

test("invalid room codes are rejected with a clear message", async ({ page }) => {
  await page.goto("/rooms/join");
  await page.getByLabel("Have a room code?").fill("12");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText(/Room codes are 6 letters and digits/)).toBeVisible();
});

test("how to play shows the supplied artwork with accessible names", async ({ page }) => {
  await page.goto("/how-to-play");
  await expect(page.getByRole("img", { name: "Wild Draw Four" }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: "Red Skip" })).toBeVisible();
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
  expect(broken).toBe(0);
});

test("online pages explain when Supabase is not configured", async ({ page }) => {
  test.skip(Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL), "Supabase is configured for this run");
  await page.goto("/play/online");
  await expect(page.getByRole("heading", { name: "Online play is not set up here" })).toBeVisible();
  await page.getByRole("link", { name: "Play vs bots" }).last().click();
  await expect(page).toHaveURL(/\/play\/bots$/);
});

/** Answers any decision a bot forced on us (challenge, colour) until it is our normal turn. */
async function untilMyTurn(page: Page) {
  for (let i = 0; i < 80; i++) {
    const challenge = page.getByRole("dialog", { name: /played Wild Draw Four/ });
    if (await challenge.isVisible().catch(() => false)) {
      await challenge.getByRole("button", { name: /Accept/ }).click();
      continue;
    }
    const colour = page.getByRole("dialog", { name: "Choose the next colour" });
    if (await colour.isVisible().catch(() => false)) {
      await colour.getByRole("button", { name: /Red/ }).click();
      continue;
    }
    if (await page.getByRole("status").filter({ hasText: /Your turn$/ }).isVisible().catch(() => false)) return;
    await page.waitForTimeout(400);
  }
  throw new Error("it never became our turn");
}

test.describe("single player", () => {
  test("a full local game flow: start, play by drag or draw, survive a reload", async ({ page }, info) => {
    await page.goto("/play/bots");
    await page.getByRole("radio", { name: "1" }).check({ force: true });
    await page.getByRole("radio", { name: "Easy" }).check({ force: true });
    await page.getByRole("button", { name: /Start (a new )?game/ }).click();
    await expect(page).toHaveURL(/\/game\/local$/);

    const hand = page.getByRole("toolbar", { name: /Your hand/ });
    await expect(hand).toBeVisible();
    await expect(page.getByRole("img", { name: /Discard pile/ })).toBeVisible();
    await noHorizontalScroll(page);

    // Wait for our turn (bots may move first), then act once.
    await untilMyTurn(page);
    const before = await hand.getAttribute("aria-label");
    const playable = hand.getByRole("button", { name: /, playable$/ }).first();
    const colour = page.getByRole("dialog", { name: "Choose the next colour" });
    if ((await playable.count()) > 0 && info.project.name === "desktop") {
      const pile = page.getByRole("img", { name: /Discard pile/ });
      await playable.dragTo(pile);
      if (await colour.isVisible().catch(() => false)) await colour.getByRole("button", { name: /Red/ }).click();
      await expect(hand).not.toHaveAttribute("aria-label", before!);
    } else if ((await playable.count()) > 0) {
      await playable.focus();
      await page.keyboard.press("Enter");
      if (await colour.isVisible().catch(() => false)) await colour.getByRole("button", { name: /Blue/ }).click();
      await expect(hand).not.toHaveAttribute("aria-label", before!);
    } else {
      await page.getByRole("button", { name: /Draw pile/ }).click();
      await expect(hand).not.toHaveAttribute("aria-label", before!);
    }

    // Recovery: the saved game, including our exact hand, comes back after a reload. Wait until
    // the table is waiting on us again, so no bot move can change the hand during the reload.
    await untilMyTurn(page);
    const cards = await hand.getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("data-card")));
    await page.reload();
    await expect(hand).toBeVisible();
    const after = await hand.getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("data-card")));
    expect(after.sort()).toEqual(cards.sort());
  });
});
