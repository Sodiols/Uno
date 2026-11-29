import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/game/deck";
import { applyAction, assertInvariants, createMatch, selectDealer } from "@/lib/game/engine";
import { canPlayOn, isDrawFourLegal } from "@/lib/game/rules";
import { seededRng, shuffle } from "@/lib/game/shuffle";
import { act, card, newMatch, P, scenario, SYSTEM } from "./helpers";

describe("deck", () => {
  const deck = createDeck();
  it("has exactly 108 unique physical cards", () => {
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((c) => c.id)).size).toBe(108);
  });
  it("has the classic distribution", () => {
    for (const color of ["red", "yellow", "green", "blue"] as const) {
      const mine = deck.filter((c) => c.color === color);
      expect(mine).toHaveLength(25);
      expect(mine.filter((c) => c.value === "0")).toHaveLength(1);
      for (const v of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw-two"])
        expect(mine.filter((c) => c.value === v)).toHaveLength(2);
    }
    expect(deck.filter((c) => c.value === "wild")).toHaveLength(4);
    expect(deck.filter((c) => c.value === "wild-draw-four")).toHaveLength(4);
    expect(deck.filter((c) => /^\d$/.test(c.value))).toHaveLength(76);
    expect(deck.filter((c) => ["skip", "reverse", "draw-two"].includes(c.value))).toHaveLength(24);
  });
});

describe("shuffle", () => {
  it("is a permutation and deterministic for a seed", () => {
    const deck = createDeck();
    const a = shuffle(deck, seededRng(5));
    expect(a.map((c) => c.id).sort()).toEqual(deck.map((c) => c.id).sort());
    expect(shuffle(deck, seededRng(5))).toEqual(a);
    expect(shuffle(deck, seededRng(6))).not.toEqual(a);
  });
  it("is unbiased: every position equally likely (chi-square)", () => {
    const n = 5;
    const counts = Array.from({ length: n }, () => new Array(n).fill(0));
    const r = seededRng(99);
    const trials = 50_000;
    for (let t = 0; t < trials; t++) shuffle([0, 1, 2, 3, 4], r).forEach((v, pos) => counts[v][pos]++);
    const e = trials / n;
    const chi = counts.flat().reduce((s, o) => s + (o - e) ** 2 / e, 0);
    expect(chi).toBeLessThan(45); // df = 16, p ~ 0.0001 at 45
  });
});

describe("starting a match", () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])("deals seven cards to each of %i players", (n) => {
    const { state } = newMatch(n, n);
    assertInvariants(state);
    for (const p of state.players) expect(p.hand.length === 7 || p.hand.length === 9).toBe(true);
    expect(state.discardPile).toHaveLength(1);
    expect(state.round).toBe(1);
  });
  it("rejects fewer than 2 or more than 10 players", () => {
    expect(() => newMatch(1)).toThrow();
    expect(() => newMatch(11)).toThrow();
  });
  it("selects the dealer by high card with fair redraws", () => {
    const counts = [0, 0, 0, 0];
    for (let seed = 0; seed < 4000; seed++) counts[selectDealer(4, seededRng(seed))]++;
    for (const c of counts) expect(c).toBeGreaterThan(850);
  });
  it("rotates the dealer to the left each round", () => {
    let s = scenario({ hands: [["red-5-1"], ["blue-2-1"], ["green-3-1"]], top: "red-4-1" });
    s.dealer = 0;
    s = act(s, "p0", { type: "PLAY_CARD", cardId: "red-5-1" });
    expect(s.phase).toBe("ROUND_FINISHED");
    s = act(s, "p1", { type: "START_NEXT_ROUND" });
    expect(s.dealer).toBe(1);
    expect(s.round).toBe(2);
  });

  const openingWith = (pred: (v: string) => boolean, n = 4) => {
    for (let seed = 1; seed < 20000; seed++) {
      const m = newMatch(n, seed);
      if (pred(m.state.discardPile[0].value)) return m;
    }
    throw new Error("no seed");
  };
  it("never opens with Wild Draw Four", () => {
    for (let seed = 1; seed < 3000; seed++) expect(newMatch(3, seed).state.discardPile[0].value).not.toBe("wild-draw-four");
  });
  it("opening number: player left of dealer starts", () => {
    const { state: s } = openingWith((v) => /^\d$/.test(v));
    expect(s.current).toBe((s.dealer + 1) % 4);
    expect(s.phase).toBe("AWAITING_ACTION");
  });
  it("opening Skip: player left of dealer is skipped", () => {
    const { state: s } = openingWith((v) => v === "skip");
    expect(s.current).toBe((s.dealer + 2) % 4);
  });
  it("opening Reverse: dealer starts and play goes right", () => {
    const { state: s } = openingWith((v) => v === "reverse");
    expect(s.current).toBe(s.dealer);
    expect(s.direction).toBe(-1);
  });
  it("opening Draw Two: left of dealer draws two and is skipped", () => {
    const { state: s } = openingWith((v) => v === "draw-two");
    const left = (s.dealer + 1) % 4;
    expect(s.players[left].hand).toHaveLength(9);
    expect(s.current).toBe((s.dealer + 2) % 4);
  });
  it("opening Wild: left of dealer chooses the colour, then plays", () => {
    const { state: s } = openingWith((v) => v === "wild");
    const left = (s.dealer + 1) % 4;
    expect(s.phase).toBe("CHOOSING_INITIAL_COLOR");
    expect(s.current).toBe(left);
    const other = `p${(left + 1) % 4}`;
    expect(applyAction(s, P(other), { type: "CHOOSE_COLOR", color: "red" }, seededRng(1)).ok).toBe(false);
    const t = act(s, `p${left}`, { type: "CHOOSE_COLOR", color: "green" });
    expect(t.activeColor).toBe("green");
    expect(t.current).toBe(left);
    expect(t.phase).toBe("AWAITING_ACTION");
  });
});

describe("matching", () => {
  it("matches colour, number and symbol; wilds always", () => {
    expect(canPlayOn(card("red-3-1"), card("red-7-1"), "red")).toBe(true);
    expect(canPlayOn(card("blue-7-1"), card("red-7-1"), "red")).toBe(true);
    expect(canPlayOn(card("blue-skip-1"), card("red-skip-1"), "red")).toBe(true);
    expect(canPlayOn(card("blue-3-1"), card("red-7-1"), "red")).toBe(false);
    expect(canPlayOn(card("blue-skip-1"), card("red-reverse-1"), "red")).toBe(false);
    expect(canPlayOn(card("wild-1"), card("red-7-1"), "red")).toBe(true);
    expect(canPlayOn(card("wild-draw-four-1"), card("red-7-1"), "red")).toBe(true);
  });
  it("after a wild only the chosen colour matches", () => {
    expect(canPlayOn(card("blue-3-1"), card("wild-1"), "green")).toBe(false);
    expect(canPlayOn(card("green-3-1"), card("wild-1"), "green")).toBe(true);
    expect(canPlayOn(card("blue-1-1"), card("wild-draw-four-1"), "yellow")).toBe(false);
  });
  it("rejects an illegal card and a card not held", () => {
    const s = scenario({ hands: [["blue-3-1", "red-2-1"], ["green-1-1"]], top: "red-7-1" });
    expect(applyAction(s, P("p0"), { type: "PLAY_CARD", cardId: "blue-3-1" }, seededRng(1))).toMatchObject({ ok: false, code: "ILLEGAL_CARD" });
    expect(applyAction(s, P("p0"), { type: "PLAY_CARD", cardId: "green-1-1" }, seededRng(1))).toMatchObject({ ok: false, code: "CARD_NOT_IN_HAND" });
    expect(applyAction(s, P("p1"), { type: "PLAY_CARD", cardId: "green-1-1" }, seededRng(1))).toMatchObject({ ok: false, code: "NOT_YOUR_TURN" });
  });
  it("increments the version on every accepted action", () => {
    const s = scenario({ hands: [["red-3-1", "red-2-1"], ["green-1-1", "red-9-1"]], top: "red-7-1" });
    expect(act(s, "p0", { type: "PLAY_CARD", cardId: "red-3-1" }).version).toBe(2);
  });
});

describe("drawing", () => {
  it("mandatory draw of an unplayable card ends the turn", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"]], top: "red-7-1", draw: ["yellow-4-1"] });
    const t = act(s, "p0", { type: "DRAW_CARD" });
    expect(t.players[0].hand.map((c) => c.id)).toContain("yellow-4-1");
    expect(t.current).toBe(1);
    expect(t.phase).toBe("AWAITING_ACTION");
  });
  it("voluntary draw is allowed with a playable card in hand", () => {
    const s = scenario({ hands: [["red-3-1", "red-2-1"], ["green-1-1"]], top: "red-7-1", draw: ["yellow-4-1"] });
    expect(act(s, "p0", { type: "DRAW_CARD" }).current).toBe(1);
  });
  it("a playable drawn card may be played, and only that card", () => {
    const s = scenario({ hands: [["red-3-1", "blue-2-1"], ["green-1-1"]], top: "red-7-1", draw: ["red-9-1"] });
    const t = act(s, "p0", { type: "DRAW_CARD" });
    expect(t.phase).toBe("AWAITING_DRAWN_CARD_DECISION");
    expect(t.drawnCardId).toBe("red-9-1");
    expect(applyAction(t, P("p0"), { type: "PLAY_CARD", cardId: "red-3-1" }, seededRng(1))).toMatchObject({ ok: false, code: "ONLY_DRAWN_CARD" });
    const u = act(t, "p0", { type: "PLAY_CARD", cardId: "red-9-1" });
    expect(u.discardPile.at(-1)!.id).toBe("red-9-1");
    expect(u.current).toBe(1);
  });
  it("a playable drawn card may be kept, ending the turn", () => {
    const s = scenario({ hands: [["blue-2-1"], ["green-1-1"]], top: "red-7-1", draw: ["red-9-1"] });
    const t = act(act(s, "p0", { type: "DRAW_CARD" }), "p0", { type: "PASS_DRAWN_CARD" });
    expect(t.current).toBe(1);
    expect(t.players[0].hand).toHaveLength(2);
  });
  it("cannot draw twice", () => {
    const s = scenario({ hands: [["blue-2-1"], ["green-1-1"]], top: "red-7-1", draw: ["red-9-1"] });
    const t = act(s, "p0", { type: "DRAW_CARD" });
    expect(applyAction(t, P("p0"), { type: "DRAW_CARD" }, seededRng(1))).toMatchObject({ ok: false, code: "WRONG_PHASE" });
  });
});

describe("action cards", () => {
  const three = (top: string, play: string) => scenario({ hands: [[play, "blue-1-1"], ["green-1-1", "green-2-1"], ["yellow-1-1", "yellow-2-1"]], top });
  it("Skip skips the next player", () => {
    expect(act(three("red-5-1", "red-skip-1"), "p0", { type: "PLAY_CARD", cardId: "red-skip-1" }).current).toBe(2);
  });
  it("Reverse changes direction", () => {
    const t = act(three("red-5-1", "red-reverse-1"), "p0", { type: "PLAY_CARD", cardId: "red-reverse-1" });
    expect(t.direction).toBe(-1);
    expect(t.current).toBe(2);
  });
  it("Draw Two: next draws two and loses the turn", () => {
    const t = act(three("red-5-1", "red-draw-two-1"), "p0", { type: "PLAY_CARD", cardId: "red-draw-two-1" });
    expect(t.players[1].hand).toHaveLength(4);
    expect(t.current).toBe(2);
  });
  it("no stacking: a Draw Two cannot be answered by the victim", () => {
    const s = scenario({ hands: [["red-draw-two-1", "blue-1-1"], ["red-draw-two-2", "green-2-1"], ["yellow-1-1"]], top: "red-5-1" });
    const t = act(s, "p0", { type: "PLAY_CARD", cardId: "red-draw-two-1" });
    expect(t.current).toBe(2);
    expect(applyAction(t, P("p1"), { type: "PLAY_CARD", cardId: "red-draw-two-2" }, seededRng(1)).ok).toBe(false);
  });
  it("Wild: colour chosen in a separate step or with the play", () => {
    const s = three("red-5-1", "wild-1");
    const t = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-1" });
    expect(t.phase).toBe("AWAITING_WILD_COLOR");
    expect(applyAction(t, P("p1"), { type: "DRAW_CARD" }, seededRng(1)).ok).toBe(false);
    const u = act(t, "p0", { type: "CHOOSE_COLOR", color: "blue" });
    expect(u.activeColor).toBe("blue");
    expect(u.current).toBe(1);
    expect(act(s, "p0", { type: "PLAY_CARD", cardId: "wild-1", chosenColor: "yellow" }).activeColor).toBe("yellow");
  });
});

describe("Wild Draw Four", () => {
  it("legality depends only on holding the active colour", () => {
    expect(isDrawFourLegal([card("red-1-1")], "red")).toBe(false);
    expect(isDrawFourLegal([card("blue-7-1"), card("wild-1")], "red")).toBe(true);
  });
  const setup = (offenderHand: string[]) =>
    scenario({ hands: [offenderHand, ["green-1-1", "green-2-1"], ["yellow-1-1", "yellow-2-1"]], top: "red-7-1" });
  const playIt = (s: ReturnType<typeof setup>) => act(s, "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-1", chosenColor: "blue" });

  it("accepting: target draws four and is skipped", () => {
    const t = act(playIt(setup(["wild-draw-four-1", "blue-7-1", "blue-8-1"])), "p1", { type: "ACCEPT_DRAW_FOUR" });
    expect(t.players[1].hand).toHaveLength(6);
    expect(t.current).toBe(2);
  });
  it("only the affected next player may respond", () => {
    const t = playIt(setup(["wild-draw-four-1", "blue-7-1", "blue-8-1"]));
    expect(t.phase).toBe("AWAITING_DRAW_FOUR_RESPONSE");
    expect(applyAction(t, P("p2"), { type: "CHALLENGE_DRAW_FOUR" }, seededRng(1))).toMatchObject({ ok: false, code: "NOT_YOUR_TURN" });
    expect(applyAction(t, P("p0"), { type: "ACCEPT_DRAW_FOUR" }, seededRng(1)).ok).toBe(false);
  });
  it("a bluff is allowed, and a successful challenge makes the offender draw four", () => {
    const t = playIt(setup(["wild-draw-four-1", "red-1-1", "blue-8-1"]));
    expect(t.pendingDrawFour!.legal).toBe(false);
    const u = act(t, "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(u.players[0].hand).toHaveLength(6);
    expect(u.players[1].hand).toHaveLength(2);
    expect(u.current).toBe(1); // challenger takes a normal turn
    expect(u.challengeReveal).toMatchObject({ to: 1, offender: 0 });
    expect(u.challengeReveal!.cards.map((c) => c.id).sort()).toEqual(["blue-8-1", "red-1-1"]);
  });
  it("a failed challenge costs six cards and the turn", () => {
    const u = act(playIt(setup(["wild-draw-four-1", "blue-7-1", "green-8-1"])), "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(u.players[1].hand).toHaveLength(8);
    expect(u.current).toBe(2);
  });
  it("matching number of another colour does not make it illegal", () => {
    expect(playIt(setup(["wild-draw-four-1", "blue-7-2", "green-3-1"])).pendingDrawFour!.legal).toBe(true);
  });
  it("the reveal is cleared on the next action", () => {
    const u = act(playIt(setup(["wild-draw-four-1", "red-1-1", "blue-8-1"])), "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(act(u, "p1", { type: "DRAW_CARD" }).challengeReveal).toBeNull();
  });
});

describe("two players", () => {
  const two = (play: string) => scenario({ hands: [[play, "blue-1-1"], ["green-1-1", "green-2-1"]], top: "red-5-1" });
  it("Reverse acts as Skip", () => {
    expect(act(two("red-reverse-1"), "p0", { type: "PLAY_CARD", cardId: "red-reverse-1" }).current).toBe(0);
  });
  it("Skip lets the same player go again", () => {
    expect(act(two("red-skip-1"), "p0", { type: "PLAY_CARD", cardId: "red-skip-1" }).current).toBe(0);
  });
  it("Draw Two returns play to the player", () => {
    const t = act(two("red-draw-two-1"), "p0", { type: "PLAY_CARD", cardId: "red-draw-two-1" });
    expect(t.current).toBe(0);
    expect(t.players[1].hand).toHaveLength(4);
  });
  it("accepted Wild Draw Four returns play to the player", () => {
    let t = act(two("wild-draw-four-1"), "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-1", chosenColor: "blue" });
    t = act(t, "p1", { type: "ACCEPT_DRAW_FOUR" });
    expect(t.current).toBe(0);
  });
  it("successful challenge gives the challenger the turn", () => {
    const s = scenario({ hands: [["wild-draw-four-1", "red-1-1"], ["green-1-1"]], top: "red-5-1" });
    let t = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-1", chosenColor: "blue" });
    t = act(t, "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(t.current).toBe(1);
    expect(t.players[0].hand).toHaveLength(5);
  });
});

describe("UNO", () => {
  const s = () => scenario({ hands: [["red-1-1", "red-2-1"], ["green-1-1", "green-2-1"], ["yellow-1-1", "yellow-2-1"]], top: "red-5-1" });
  it("declaring with the play protects the player", () => {
    const t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1", declareUno: true });
    expect(t.unoWindow).toEqual({ player: 0, declared: true });
    expect(applyAction(t, P("p2"), { type: "CATCH_UNO", targetId: "p0" }, seededRng(1))).toMatchObject({ ok: false, code: "NOTHING_TO_CATCH" });
  });
  it("pressing UNO before playing counts as declaring", () => {
    const t = act(act(s(), "p0", { type: "DECLARE_UNO" }), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    expect(t.unoWindow!.declared).toBe(true);
  });
  it("forgetting is not penalised automatically", () => {
    const t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    expect(t.players[0].hand).toHaveLength(1);
    expect(act(t, "p1", { type: "DRAW_CARD" }).players[0].hand).toHaveLength(1);
  });
  it("can still declare after playing, before the next player begins", () => {
    let t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    t = act(t, "p0", { type: "DECLARE_UNO" });
    expect(t.unoWindow!.declared).toBe(true);
  });
  it("an opponent can catch an undeclared UNO for two cards", () => {
    let t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    t = act(t, "p2", { type: "CATCH_UNO", targetId: "p0" });
    expect(t.players[0].hand).toHaveLength(3);
    expect(t.unoWindow).toBeNull();
  });
  it("the window closes once the next player begins their turn", () => {
    let t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    t = act(t, "p1", { type: "DRAW_CARD" });
    expect(applyAction(t, P("p2"), { type: "CATCH_UNO", targetId: "p0" }, seededRng(1)).ok).toBe(false);
    expect(applyAction(t, P("p0"), { type: "DECLARE_UNO" }, seededRng(1)).ok).toBe(false);
  });
  it("declare and catch race: only the first applies, penalties never double", () => {
    const t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    const caught = act(t, "p1", { type: "CATCH_UNO", targetId: "p0" });
    expect(applyAction(caught, P("p0"), { type: "DECLARE_UNO" }, seededRng(1)).ok).toBe(false);
    expect(applyAction(caught, P("p2"), { type: "CATCH_UNO", targetId: "p0" }, seededRng(1)).ok).toBe(false);
    const declared = act(t, "p0", { type: "DECLARE_UNO" });
    expect(applyAction(declared, P("p1"), { type: "CATCH_UNO", targetId: "p0" }, seededRng(1)).ok).toBe(false);
  });
  it("a player cannot catch themselves", () => {
    const t = act(s(), "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    expect(applyAction(t, P("p0"), { type: "CATCH_UNO", targetId: "p0" }, seededRng(1)).ok).toBe(false);
  });
});

describe("draw pile exhaustion", () => {
  it("recycles the discards under the top card, keeping colour and identity", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"]], top: "wild-1", activeColor: "red", emptyDrawPile: true });
    expect(s.drawPile).toHaveLength(0);
    const t = act(s, "p0", { type: "DRAW_CARD" });
    expect(t.discardPile.map((c) => c.id)).toEqual(["wild-1"]);
    expect(t.activeColor).toBe("red");
    expect(t.players[0].hand).toHaveLength(2);
  });
  it("draws short without duplicating cards when nothing can be recycled", () => {
    const deck = createDeck();
    const hands = [deck.slice(0, 53).map((c) => c.id), deck.slice(53, 107).map((c) => c.id)];
    const s = scenario({ hands, top: deck[107].id, activeColor: "red" });
    expect(s.drawPile).toHaveLength(0);
    const p0 = s.players[0].hand.length;
    const r = applyAction(s, P("p0"), { type: "DRAW_CARD" }, seededRng(1));
    expect(r.ok).toBe(true);
    if (r.ok) {
      assertInvariants(r.state);
      expect(r.state.players[0].hand).toHaveLength(p0);
      expect(r.state.current).toBe(1);
    }
  });
});

describe("round end and scoring", () => {
  it("scores opponents' hands for the winner", () => {
    const s = scenario({ hands: [["red-1-1"], ["green-9-1", "blue-skip-1"], ["wild-1", "yellow-0-1"]], top: "red-5-1" });
    const t = act(s, "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    expect(t.phase).toBe("ROUND_FINISHED");
    expect(t.roundResults[0]).toMatchObject({ winnerId: "p0", points: 9 + 20 + 50 + 0 });
    expect(t.players[0].score).toBe(79);
  });
  it("a final Draw Two still makes the next player draw, and those cards count", () => {
    const s = scenario({ hands: [["red-draw-two-1"], ["green-9-1"], ["yellow-0-1"]], top: "red-5-1", draw: ["blue-5-1", "blue-6-1"] });
    const t = act(s, "p0", { type: "PLAY_CARD", cardId: "red-draw-two-1" });
    expect(t.players[1].hand).toHaveLength(3);
    expect(t.players[0].score).toBe(9 + 5 + 6);
  });
  it("a final plain Wild ends the round without choosing a colour", () => {
    const s = scenario({ hands: [["wild-2"], ["green-9-1"]], top: "red-5-1" });
    expect(act(s, "p0", { type: "PLAY_CARD", cardId: "wild-2" }).phase).toBe("ROUND_FINISHED");
  });
  it("a final Wild Draw Four resolves the response before the round ends", () => {
    const s = scenario({ hands: [["wild-draw-four-2"], ["green-9-1"], ["yellow-1-1"]], top: "red-5-1" });
    let t = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-2", chosenColor: "green" });
    expect(t.phase).toBe("AWAITING_DRAW_FOUR_RESPONSE");
    t = act(t, "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(t.phase).toBe("ROUND_FINISHED"); // a lone final card is always legal
    expect(t.players[1].hand).toHaveLength(7);
  });
  it("a successful final-card challenge keeps the round going", () => {
    // Engine-level: forge the evidence so the generic path is exercised.
    const s = scenario({ hands: [["wild-draw-four-2"], ["green-9-1"], ["yellow-1-1"]], top: "red-5-1" });
    let t = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-2", chosenColor: "green" });
    t = { ...t, pendingDrawFour: { ...t.pendingDrawFour!, legal: false } };
    t = act(t, "p1", { type: "CHALLENGE_DRAW_FOUR" });
    expect(t.phase).toBe("AWAITING_ACTION");
    expect(t.players[0].hand).toHaveLength(4);
    expect(t.current).toBe(1);
  });
  it("finishes the match at 500 and rejects further actions", () => {
    const s = scenario({ hands: [["red-1-1"], ["wild-1", "wild-2"]], top: "red-5-1", scores: [420, 0] });
    const t = act(s, "p0", { type: "PLAY_CARD", cardId: "red-1-1" });
    expect(t.phase).toBe("MATCH_FINISHED");
    expect(t.winnerId).toBe("p0");
    expect(t.players[0].score).toBe(520);
    expect(applyAction(t, P("p1"), { type: "START_NEXT_ROUND" }, seededRng(1))).toMatchObject({ ok: false, code: "MATCH_OVER" });
    expect(applyAction(t, SYSTEM, { type: "HANDLE_TURN_TIMEOUT" }, seededRng(1))).toMatchObject({ ok: false, code: "MATCH_OVER" });
  });
});

describe("timeouts and leaving", () => {
  it("only the system can time out a turn", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"]], top: "red-7-1" });
    expect(applyAction(s, P("p1"), { type: "HANDLE_TURN_TIMEOUT" }, seededRng(1))).toMatchObject({ ok: false, code: "SYSTEM_ONLY" });
  });
  it("timeout draws and passes", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"]], top: "red-7-1", draw: ["red-9-1"] });
    const t = act(s, SYSTEM, { type: "HANDLE_TURN_TIMEOUT" });
    expect(t.players[0].hand).toHaveLength(2);
    expect(t.current).toBe(1);
  });
  it("timeout accepts a pending Wild Draw Four and picks a colour deterministically", () => {
    const s = scenario({ hands: [["wild-draw-four-1", "blue-1-1", "blue-2-1"], ["green-1-1"]], top: "red-7-1" });
    let t = act(s, "p0", { type: "PLAY_CARD", cardId: "wild-draw-four-1" });
    t = act(t, SYSTEM, { type: "HANDLE_TURN_TIMEOUT" });
    expect(t.activeColor).toBe("blue");
    t = act(t, SYSTEM, { type: "HANDLE_TURN_TIMEOUT" });
    expect(t.players[1].hand).toHaveLength(5);
  });
  it("a forfeit returns the hand to the pile and ends a two-player match", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"]], top: "red-7-1" });
    const t = act(s, "p1", { type: "LEAVE_GAME" });
    expect(t.phase).toBe("MATCH_FINISHED");
    expect(t.winnerId).toBe("p0");
  });
  it("a forfeit on your turn passes the turn on", () => {
    const s = scenario({ hands: [["blue-3-1"], ["green-1-1"], ["yellow-1-1"]], top: "red-7-1" });
    const t = act(s, "p0", { type: "LEAVE_GAME" });
    expect(t.players[0].status).toBe("forfeited");
    expect(t.current).toBe(1);
    expect(applyAction(t, P("p0"), { type: "DRAW_CARD" }, seededRng(1))).toMatchObject({ ok: false, code: "NOT_A_PLAYER" });
  });
});

describe("full-game simulation", () => {
  it("random legal play keeps every invariant through many complete matches", async () => {
    const { legalActions } = await import("@/lib/game/engine");
    let finished = 0;
    let rounds = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const n = 2 + (seed % 9);
      const r = seededRng(seed * 7919);
      let s = createMatch(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), r, 150).state;
      for (let step = 0; step < 20000 && s.phase !== "MATCH_FINISHED"; step++) {
        const actors = s.players.filter((p) => p.status === "active").map((p) => p.id);
        const options = actors.flatMap((id) => legalActions(s, id).map((a) => ({ id, a })));
        expect(options.length).toBeGreaterThan(0);
        // Mostly play when possible so rounds finish; still exercise every action type.
        const plays = options.filter((o) => o.a.type === "PLAY_CARD");
        const pool = plays.length && r() < 0.85 ? plays : options;
        const pick = pool[Math.floor(r() * pool.length)];
        const res = applyAction(s, P(pick.id), pick.a, r);
        if (!res.ok) throw new Error(`legal action rejected: ${pick.a.type} ${res.code}`);
        expect(res.state.version).toBe(s.version + 1);
        assertInvariants(res.state);
        if (res.state.phase === "ROUND_FINISHED" || res.state.phase === "MATCH_FINISHED") rounds++;
        s = res.state;
      }
      if (s.phase === "MATCH_FINISHED") finished++;
    }
    expect(finished).toBe(40);
    expect(rounds).toBeGreaterThan(40);
  }, 180_000);
});

describe("config", () => {
  it("normalizes the app URL with or without a protocol", async () => {
    const { normalizeUrl } = await import("@/config/env");
    expect(normalizeUrl("weplayuno.vercel.app")).toBe("https://weplayuno.vercel.app");
    expect(normalizeUrl("https://weplayuno.vercel.app/")).toBe("https://weplayuno.vercel.app");
    expect(normalizeUrl("localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeUrl("")).toBe("http://localhost:3000");
  });
});
