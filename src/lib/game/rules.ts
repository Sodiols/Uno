import type { Card, CardColor, GameMode } from "./types";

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

const DRAW_VALUES: Partial<Record<Card["value"], number>> = {
  "draw-two": 2,
  "draw-four": 4,
  "wild-draw-four": 4,
  "wild-draw-six": 6,
  "wild-draw-ten": 10,
  "wild-reverse-draw-four": 4,
};

/** The penalty a draw card adds, or null for every other card. */
export function drawValue(card: Pick<Card, "value">): number | null {
  return DRAW_VALUES[card.value] ?? null;
}

/** No Mercy scoring: numbers face value, coloured actions 20, wild actions 50. */
export function cardPoints(card: Card, mode: GameMode = "classic"): number {
  if (card.color === null) return 50;
  if (mode === "no-mercy") {
    if (/^\d$/.test(card.value)) return Number(card.value);
    return 20;
  }
  if (card.value === "skip" || card.value === "reverse" || card.value === "draw-two") return 20;
  if (/^\d$/.test(card.value)) return Number(card.value);
  return 20;
}

export function handPoints(hand: readonly Card[], mode: GameMode = "classic"): number {
  return hand.reduce((sum, c) => sum + cardPoints(c, mode), 0);
}

/** Value used for the high-card dealer draw: symbols count as zero. */
export function dealerDrawValue(card: Card): number {
  return /^\d$/.test(card.value) ? Number(card.value) : 0;
}
