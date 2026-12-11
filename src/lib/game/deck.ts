import { ACTION_VALUES, COLORS, COLOR_LABEL, NO_MERCY_DECK_SIZE, NUMBER_VALUES } from "./constants";
import type { Card, CardColor, CardValue, GameMode, NumberValue, WildValue } from "./types";

/** The 108-card classic deck, in a fixed order, each physical card with a unique id. */
export function createDeck(mode: GameMode = "classic"): Card[] {
  if (mode === "no-mercy") return createNoMercyDeck();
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

/**
 * The 168-card UNO Show 'em No Mercy deck, as printed by Mattel:
 * per colour 2× 0–9, 3× Skip, 3× Reverse, 3× Draw Two, 2× Draw Four, 3× Discard All, 2× Skip Everyone;
 * then 8× Wild Reverse Draw Four, 8× Wild Color Roulette, 4× Wild Draw 6 and 4× Wild Draw 10.
 */
function createNoMercyDeck(): Card[] {
  const deck: Card[] = [];
  const add = (color: CardColor, value: CardValue, copies: number) => {
    for (let n = 1; n <= copies; n++) deck.push({ id: `${color}-${value}-${n}`, color, value } as Card);
  };
  for (const color of COLORS) {
    for (const value of NUMBER_VALUES) add(color, value, 2);
    add(color, "skip", 3);
    add(color, "reverse", 3);
    add(color, "draw-two", 3);
    add(color, "draw-four", 2);
    add(color, "discard-all", 3);
    add(color, "skip-everyone", 2);
  }
  const wild = (value: WildValue, copies: number) => {
    for (let n = 1; n <= copies; n++) deck.push({ id: `${value}-${n}`, color: null, value });
  };
  wild("wild-reverse-draw-four", 8);
  wild("wild-color-roulette", 8);
  wild("wild-draw-six", 4);
  wild("wild-draw-ten", 4);
  if (deck.length !== NO_MERCY_DECK_SIZE) throw new Error(`No Mercy deck has ${deck.length} cards`);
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
const ACTION_WORDS: Record<string, string> = {
  skip: "Skip",
  reverse: "Reverse",
  "draw-two": "Draw Two",
  "draw-four": "Draw Four",
  "skip-everyone": "Skip Everyone",
  "discard-all": "Discard All",
};

/** Accessible name such as "Red Seven", "Wild Draw Ten" or "Green Discard All". */
export function cardName(card: Pick<Card, "color" | "value">): string {
  if (card.color === null) {
    switch (card.value) {
      case "wild":
        return "Wild";
      case "wild-draw-four":
        return "Wild Draw Four";
      case "wild-reverse-draw-four":
        return "Wild Reverse Draw Four";
      case "wild-color-roulette":
        return "Wild Color Roulette";
      case "wild-draw-six":
        return "Wild Draw Six";
      case "wild-draw-ten":
        return "Wild Draw Ten";
    }
  }
  const v = card.value as keyof typeof ACTION_WORDS | `${number}`;
  const word = v in ACTION_WORDS ? ACTION_WORDS[v as keyof typeof ACTION_WORDS] : NUMBER_WORDS[Number(v as NumberValue)];
  return `${COLOR_LABEL[card.color!]} ${word}`;
}

/** True for 0–9, the only cards that are not actions. */
export function isNumberCard(card: Pick<Card, "value">): boolean {
  return /^\d$/.test(card.value);
}
