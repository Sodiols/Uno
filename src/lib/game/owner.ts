import type { Card, CardColor, CardValue, GameState } from "./types";

/** A card face, before a physical card is chosen for it. */
export interface OwnerFace {
  color: CardColor | null;
  value: CardValue;
}

const sameFace = (c: Card, f: OwnerFace) => c.color === f.color && c.value === f.value;

/**
 * For-fun card swap for the owner's own offline games. The deck must still hold all 108 unique
 * cards, so the wanted card is taken from wherever it already is (draw pile first, then the
 * discard pile under its top card, then another hand) rather than duplicated. Cards leaving the
 * hand go back to the bottom of the draw pile.
 *
 * With `replace`, the hand becomes exactly that one card; otherwise the card is added to it.
 * Returns null when nothing would change.
 */
export function ownerSwap(state: GameState, playerId: string, face: OwnerFace, replace: boolean): GameState | null {
  const seat = state.players.findIndex((p) => p.id === playerId);
  if (seat < 0) return null;
  if (state.phase === "ROUND_FINISHED" || state.phase === "MATCH_FINISHED" || state.phase === "ABANDONED") return null;

  const players = state.players.map((p) => ({ ...p, hand: p.hand.slice() }));
  const me = players[seat];
  const drawPile = state.drawPile.slice();
  const discardPile = state.discardPile.slice();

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
  if (!wanted) {
    const held = me.hand.find((c) => sameFace(c, face));
    if (!held) return null;
    // Already held: only "keep just this card" can change anything.
    if (!replace || me.hand.length === 1) return null;
    wanted = held;
  }

  if (replace) for (const c of me.hand) if (c.id !== wanted.id) drawPile.push(c);
  const hand = replace ? [wanted] : [...me.hand, wanted];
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
