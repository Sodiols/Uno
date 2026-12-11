import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/game/deck";
import { applyAction, assertInvariants, createMatch, legalActions } from "@/lib/game/engine";
import { seededRng } from "@/lib/game/shuffle";
import type { GameState } from "@/lib/game/types";
import { act, P, scenario, SYSTEM } from "./helpers";

describe("No Mercy deck", () => {
  const deck = createDeck("no-mercy");
  it("has exactly 168 unique physical cards", () => {
    expect(deck).toHaveLength(168);
    expect(new Set(deck.map((c) => c.id)).size).toBe(168);
  });
  it("has the printed distribution", () => {
    const count = (v: string) => deck.filter((c) => c.value === v).length;
    for (const color of ["red", "yellow", "green", "blue"] as const) {
      const mine = deck.filter((c) => c.color === color);
      for (const v of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]) expect(mine.filter((c) => c.value === v)).toHaveLength(2);
      expect(mine.filter((c) => c.value === "skip")).toHaveLength(3);
      expect(mine.filter((c) => c.value === "reverse")).toHaveLength(3);
      expect(mine.filter((c) => c.value === "draw-two")).toHaveLength(3);
      expect(mine.filter((c) => c.value === "draw-four")).toHaveLength(2);
      expect(mine.filter((c) => c.value === "discard-all")).toHaveLength(3);
      expect(mine.filter((c) => c.value === "skip-everyone")).toHaveLength(2);
    }
    expect(count("wild-reverse-draw-four")).toBe(8);
    expect(count("wild-color-roulette")).toBe(8);
    expect(count("wild-draw-six")).toBe(4);
    expect(count("wild-draw-ten")).toBe(4);
  });
});

const nm = (hands: string[][], top: string, extra: Parameters<typeof scenario>[0] = { hands, top }) =>
  scenario({ ...extra, hands, top, mode: "no-mercy" });

describe("No Mercy rules", () => {
  it("deals seven cards and opens on a number card", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = createMatch([{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], seededRng(seed), { mode: "no-mercy" });
      assertInvariants(state);
      expect(state.mode).toBe("no-mercy");
      expect(state.targetScore).toBe(1000);
      expect(/^\d$/.test(state.discardPile[0].value)).toBe(true);
    }
  });

  it("forces a draw when the player holds no match, then the drawn card must be played", () => {
    const s = nm([["red-5-1"], ["blue-9-1"], ["blue-8-1"]], "green-2-1", {
      hands: [["red-5-1"], ["blue-9-1"], ["blue-8-1"]],
      top: "green-2-1",
      draw: ["red-3-1", "green-5-1"],
    });
    const t = act(s, "p0", { type: "DRAW_CARD" });
    // Keeps drawing until a playable card turns up.
    expect(t.phase).toBe("AWAITING_DRAWN_CARD_DECISION");
    expect(t.players[0].hand).toHaveLength(3);
    const rejected = applyAction(t, P("p0"), { type: "PASS_DRAWN_CARD" }, seededRng(2));
    expect(rejected.ok).toBe(false);
  });

  it("refuses to draw while the player can play", () => {
    const s = nm([["red-5-1"], ["blue-9-1"]], "red-2-1");
    const res = applyAction(s, P("p0"), { type: "DRAW_CARD" }, seededRng(1));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("INVALID_ACTION");
  });

  it("stacks a bigger draw card and passes the whole penalty on", () => {
    let s = nm([["red-draw-two-1", "blue-1-1"], ["blue-draw-four-1", "green-1-1"], ["green-2-1", "yellow-2-1"]], "red-5-1");
    s = act(s, "p0", { type: "PLAY_CARD", cardId: "red-draw-two-1" });
    expect(s.phase).toBe("AWAITING_DRAW_STACK");
    expect(s.pendingDraw).toMatchObject({ target: 1, amount: 2 });
    s = act(s, "p1", { type: "PLAY_STACK", cardId: "blue-draw-four-1" });
    expect(s.pendingDraw).toMatchObject({ target: 2, amount: 6 });
    expect(s.players[1].hand).toHaveLength(1);
    const before = s.players[2].hand.length;
    s = act(s, "p2", { type: "ACCEPT_STACK" });
    expect(s.pendingDraw).toBeNull();
    expect(s.players[2].hand.length).toBe(before + 6);
    expect(s.current).toBe(0);
  });

  it("knocks a player out at 25 cards", () => {
    let s = scenario({
      mode: "no-mercy",
      hands: [
        ["red-5-1"],
        [
          ...Array.from({ length: 10 }, (_, i) => `blue-${i}-1`),
          ...Array.from({ length: 10 }, (_, i) => `green-${i}-1`),
          ...Array.from({ length: 4 }, (_, i) => `yellow-${i}-1`),
        ],
        ["green-3-2"],
      ],
      top: "red-9-1",
      draw: ["yellow-9-1"],
    });
    s.pendingDraw = { target: 1, amount: 1, value: 2, by: 0 };
    s.current = 1;
    s.phase = "AWAITING_DRAW_STACK";
    s = act(s, "p1", { type: "ACCEPT_STACK" });
    expect(s.players[1].status).toBe("eliminated");
    expect(s.players[1].hand).toHaveLength(0);
    assertInvariants(s);
  });

  it("swaps hands on a 7, passes hands on a 0 and keeps the turn on Skip Everyone", () => {
    let s = nm([["red-7-1", "blue-3-1"], ["green-1-1"], ["yellow-1-1"]], "red-4-1");
    s = act(s, "p0", { type: "PLAY_CARD", cardId: "red-7-1" });
    expect(s.phase).toBe("AWAITING_SWAP_TARGET");
    s = act(s, "p0", { type: "CHOOSE_SWAP_TARGET", targetId: "p1" });
    expect(s.players[0].hand.map((c) => c.id)).toEqual(["green-1-1"]);
    expect(s.players[0].hand).toHaveLength(1);

    let pass = nm([["red-0-1", "blue-3-1"], ["green-1-1", "green-2-1"], ["yellow-1-1"]], "red-4-1");
    pass = act(pass, "p0", { type: "PLAY_CARD", cardId: "red-0-1" });
    expect(pass.players[1].hand.map((c) => c.id)).toEqual(["blue-3-1"]);
    expect(pass.players[2].hand.map((c) => c.id)).toEqual(["green-1-1", "green-2-1"]);

    let again = nm([["red-skip-everyone-1", "blue-3-1"], ["green-1-1"], ["yellow-1-1"]], "red-4-1");
    again = act(again, "p0", { type: "PLAY_CARD", cardId: "red-skip-everyone-1" });
    expect(again.current).toBe(0);
    expect(again.direction).toBe(1);
  });

  it("discards every card of the played colour", () => {
    let s = nm([["red-discard-all-1", "red-2-1", "red-3-1", "blue-4-1"], ["green-1-1"]], "red-4-1");
    s = act(s, "p0", { type: "PLAY_CARD", cardId: "red-discard-all-1", declareUno: false });
    expect(s.players[0].hand.map((c) => c.id)).toEqual(["blue-4-1"]);
    expect(s.discardPile.at(-1)!.id).toBe("red-discard-all-1");
  });

  it("Color Roulette: the next player picks a colour and draws until it shows", () => {
    let s = nm([["wild-color-roulette-1", "blue-1-1"], ["green-1-1"], ["yellow-1-1"]], "red-4-1", {
      hands: [["wild-color-roulette-1", "blue-1-1"], ["green-1-1"], ["yellow-1-1"]],
      top: "red-4-1",
      draw: ["blue-5-1", "green-6-1", "yellow-7-1", "red-8-1"],
    });
    s = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-color-roulette-1" });
    expect(s.phase).toBe("AWAITING_ROULETTE_COLOR");
    expect(s.current).toBe(1);
    s = act(s, "p1", { type: "CHOOSE_ROULETTE_COLOR", color: "red" });
    // Every revealed card goes to the hand, wilds included, until a red card shows.
    expect(s.players[1].hand.map((c) => c.id)).toEqual(["green-1-1", "blue-5-1", "green-6-1", "yellow-7-1", "red-8-1"]);
    expect(s.current).toBe(2);
  });

  it("plays complete No Mercy matches with only legal actions", async () => {
    let finished = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const n = 2 + (seed % 6);
      const r = seededRng(seed * 6151);
      let s: GameState = createMatch(
        Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
        r,
        { mode: "no-mercy", targetScore: 300 },
      ).state;
      for (let step = 0; step < 30000 && s.phase !== "MATCH_FINISHED"; step++) {
        const actors = s.players.filter((p) => p.status === "active").map((p) => p.id);
        const options = actors.flatMap((id) => legalActions(s, id).map((a) => ({ id, a })));
        expect(options.length).toBeGreaterThan(0);
        const plays = options.filter((o) => o.a.type === "PLAY_CARD" || o.a.type === "PLAY_STACK" || o.a.type === "ACCEPT_STACK");
        const pool = plays.length && r() < 0.9 ? plays : options;
        const pick = pool[Math.floor(r() * pool.length)];
        const res = applyAction(s, P(pick.id), pick.a, r);
        if (!res.ok) throw new Error(`legal action rejected: ${pick.a.type} ${res.code} ${res.message}`);
        assertInvariants(res.state);
        if (res.state.phase === "ROUND_FINISHED" && s.phase !== "ROUND_FINISHED") {
          // The round break needs the clock: advance it as the server would.
          const next = applyAction(res.state, SYSTEM, { type: "START_NEXT_ROUND" }, r);
          if (!next.ok) throw new Error(`next round rejected: ${next.code}`);
          s = next.state;
          assertInvariants(s);
          continue;
        }
        s = res.state;
      }
      if (s.phase === "MATCH_FINISHED") finished++;
      else throw new Error(`seed ${seed} did not finish: ${s.phase} round ${s.round}`);
    }
    expect(finished).toBe(12);
  }, 240_000);
});
