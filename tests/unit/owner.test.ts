import { describe, expect, it } from "vitest";
import { assertInvariants } from "@/lib/game/engine";
import { ownerSwap } from "@/lib/game/owner";
import { scenario } from "./helpers";

describe("ownerSwap", () => {
  it("adds the wanted card from the draw pile without breaking the deck", () => {
    const s = scenario({ hands: [["red-1-1"], ["blue-2-1"]], top: "red-5-1", current: 0 });
    const next = ownerSwap(s, "p0", { color: "red", value: "7" }, false)!;
    assertInvariants(next);
    expect(next.players[0].hand).toHaveLength(2);
    expect(next.players[0].hand.some((c) => c.color === "red" && c.value === "7")).toBe(true);
    expect(next.version).toBe(s.version + 1);
  });

  it("replaces the whole hand with one card and returns the rest to the draw pile", () => {
    const s = scenario({ hands: [["red-1-1", "blue-2-1"], ["green-3-1"]], top: "red-5-1", current: 0 });
    const next = ownerSwap(s, "p0", { color: "red", value: "5" }, true)!;
    assertInvariants(next);
    expect(next.players[0].hand).toHaveLength(1);
    expect(next.players[0].hand[0].value).toBe("5");
  });

  it("takes the card from another hand when the draw pile has none", () => {
    const s = scenario({ hands: [["red-1-1"], ["red-7-1", "red-7-2"]], top: "blue-5-1", current: 0, emptyDrawPile: true });
    const next = ownerSwap(s, "p0", { color: "red", value: "7" }, false)!;
    assertInvariants(next);
    expect(next.players[0].hand).toHaveLength(2);
    expect(next.players[1].hand).toHaveLength(1);
  });

  it("leaves the showing top card alone", () => {
    const s = scenario({ hands: [["red-1-1"], ["blue-2-1"]], top: "red-7-1", current: 0, emptyDrawPile: true });
    // The other red 7 sits in the discard pile, under the card showing.
    const next = ownerSwap(s, "p0", { color: "red", value: "7" }, false)!;
    assertInvariants(next);
    expect(next.discardPile.at(-1)!.id).toBe(s.discardPile.at(-1)!.id);
  });

  it("does nothing when the only copy is already held, unless replacing", () => {
    const s = scenario({ hands: [["red-1-1", "red-7-1", "red-7-2"], ["blue-2-1"]], top: "blue-5-1", current: 0, emptyDrawPile: true });
    expect(ownerSwap(s, "p0", { color: "red", value: "7" }, false)).toBeNull();
    const next = ownerSwap(s, "p0", { color: "red", value: "7" }, true)!;
    assertInvariants(next);
    expect(next.players[0].hand).toHaveLength(1);
  });

  it("clears a pending drawn-card decision when that card leaves the hand", () => {
    const s = scenario({ hands: [["red-1-1", "red-7-1"], ["blue-2-1"]], top: "blue-5-1", current: 0, phase: "AWAITING_DRAWN_CARD_DECISION" });
    s.drawnCardId = "red-7-1";
    const next = ownerSwap(s, "p0", { color: "green", value: "4" }, true)!;
    assertInvariants(next);
    expect(next.phase).toBe("AWAITING_ACTION");
    expect(next.drawnCardId).toBeNull();
  });
});
