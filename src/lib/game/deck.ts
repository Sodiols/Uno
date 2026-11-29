import { ACTION_VALUES, COLORS, NUMBER_VALUES, COLOR_LABEL } from "./constants";
import type { Card } from "./types";

/** The 108-card classic deck, in a fixed order, each physical card with a unique id. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const color of COLORS) {
    for (const value of NUMBER_VALUES) {
      const copies = value === "0" ? 1 : 2;
      for (let n = 1; n <= copies; n++) deck.push({ id: `${color}-${value}-${n}`, color, value });
    }
    for (const value of ACTION_VALUES) {
      for (let n = 1; n <= 2; n++) deck.push({ id: `${color}-${value}-${n}`, color, value });
    }
  }
  for (let n = 1; n <= 4; n++) deck.push({ id: `wild-${n}`, color: null, value: "wild" });
  for (let n = 1; n <= 4; n++) deck.push({ id: `wild-draw-four-${n}`, color: null, value: "wild-draw-four" });
  return deck;
}

/** Key into public/assets/cards/manifest.json faces. */
export function assetKey(card: Pick<Card, "color" | "value">): string {
  return card.color ? `${card.color}-${card.value}` : card.value;
}

export function assetPath(card: Pick<Card, "color" | "value">): string {
  return card.color ? `/assets/cards/${card.color}/${card.value}.svg` : `/assets/cards/${card.value}.svg`;
}

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const ACTION_WORDS = { skip: "Skip", reverse: "Reverse", "draw-two": "Draw Two" } as const;

/** Accessible name such as "Red Seven" or "Wild Draw Four". */
export function cardName(card: Pick<Card, "color" | "value">): string {
  if (card.color === null) return card.value === "wild" ? "Wild" : "Wild Draw Four";
  const v = card.value as keyof typeof ACTION_WORDS | `${number}`;
  const word = v in ACTION_WORDS ? ACTION_WORDS[v as keyof typeof ACTION_WORDS] : NUMBER_WORDS[Number(v)];
  return `${COLOR_LABEL[card.color]} ${word}`;
}
