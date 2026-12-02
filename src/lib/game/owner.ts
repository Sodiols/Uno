import type { Card, CardColor, CardValue, GameState } from "./types";

/** A card face, before a physical card is chosen for it. */
export interface OwnerFace {
  color: CardColor | null;
  value: CardValue;
}

/**
 * - `swap`: replace one chosen card in the hand with the picked face.
 * - `replace-hand`: the hand becomes exactly the picked face.
 * - `add`: the picked face joins the hand.
 */
export type OwnerGiveMode = "swap" | "replace-hand" | "add";

const sameFace = (c: Card, f: OwnerFace) => c.color === f.color && c.value === f.value;

/**
 * For-fun card change for the owner's own games. The deck must still hold all 108 unique cards,
 * so the wanted card is taken from wherever it already is (draw pile first, then the discard pile
 * under its top card, then another hand, then the rest of this hand) rather than duplicated. Cards
 * leaving the hand go to the bottom of the draw pile.
 *
 * Returns null when nothing would change.
 */
export function ownerSwap(state: GameState, playerId: string, face: OwnerFace, mode: OwnerGiveMode, cardId?: string): GameState | null {
  const seat = state.players.findIndex((p) => p.id === playerId);
  if (seat < 0) return null;
  if (state.phase === "ROUND_FINISHED" || state.phase === "MATCH_FINISHED" || state.phase === "ABANDONED") return null;

  const players = state.players.map((p) => ({ ...p, hand: p.hand.slice() }));
  const me = players[seat];
  const drawPile = state.drawPile.slice();
  const discardPile = state.discardPile.slice();
  const hand = me.hand;

  // The card being given up must exist in the hand, and giving it up for its own face is a no-op.
  if (mode === "swap") {
    const target = hand.find((c) => c.id === cardId);
    if (!target || sameFace(target, face)) return null;
  }

  const take = (pile: Card[], limit = pile.length): Card | null => {
    const i = pile.findIndex((c, idx) => idx < limit && sameFace(c, face));
    return i < 0 ? null : pile.splice(i, 1)[0];
  };

  let wanted = take(drawPile);
  wanted ??= take(discardPile, discardPile.length - 1); // the face showing on top stays put
  if (!wanted) {
    for (const p of players) {
      if (p.id === playerId) continue;
      wanted = take(p.hand);
      if (wanted) break;
    }
  }
  if (!wanted && mode === "swap") {
    // Already held elsewhere in this hand: move it, and the chosen card leaves instead.
    const i = hand.findIndex((c) => c.id !== cardId && sameFace(c, face));
    if (i >= 0) wanted = hand.splice(i, 1)[0];
  }
  if (!wanted && mode === "replace-hand" && hand.length > 1) {
    // Already held: only "keep just this card" can still change anything.
    const i = hand.findIndex((c) => sameFace(c, face));
    if (i >= 0) wanted = hand.splice(i, 1)[0];
  }
  if (!wanted) return null;

  if (mode === "swap") {
    const i = hand.findIndex((c) => c.id === cardId);
    drawPile.push(hand.splice(i, 1)[0]);
    hand.push(wanted);
  } else if (mode === "replace-hand") {
    for (const c of hand) drawPile.push(c);
    hand.length = 0;
    hand.push(wanted);
  } else {
    hand.push(wanted);
  }

  const drawnCardGone = state.phase === "AWAITING_DRAWN_CARD_DECISION" && state.current === seat && !hand.some((c) => c.id === state.drawnCardId);

  return {
    ...state,
    version: state.version + 1,
    drawPile,
    discardPile,
    players: players.map((p, i) => (i === seat ? { ...p, hand } : p)),
    // Taking the drawn card away must not leave the turn waiting on it.
    ...(drawnCardGone ? { phase: "AWAITING_ACTION" as const, drawnCardId: null } : {}),
  };
}
