import type { Card, CardColor } from "./types";

/** Ordinary matching: colour, number or symbol. Wilds always match. */
export function canPlayOn(card: Card, top: Card, activeColor: CardColor | null): boolean {
  if (card.color === null) return true;
  if (card.color === activeColor) return true;
  return top.color !== null && card.value === top.value;
}

/** A Wild Draw Four is legal only when the hand holds no card of the active colour. */
export function isDrawFourLegal(handBeforePlay: readonly Card[], activeColor: CardColor): boolean {
  return !handBeforePlay.some((c) => c.color === activeColor);
}

export function cardPoints(card: Card): number {
  if (card.color === null) return 50;
  if (card.value === "skip" || card.value === "reverse" || card.value === "draw-two") return 20;
  return Number(card.value);
}

export function handPoints(hand: readonly Card[]): number {
  return hand.reduce((sum, c) => sum + cardPoints(c), 0);
}

/** Value used for the high-card dealer draw: symbols count as zero. */
export function dealerDrawValue(card: Card): number {
  return /^\d$/.test(card.value) ? Number(card.value) : 0;
}
