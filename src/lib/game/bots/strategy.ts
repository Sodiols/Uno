import { COLORS } from "../constants";
import { createDeck } from "../deck";
import { playableIds, type PublicView } from "../projections";
import { canPlayOn, cardPoints, isDrawFourLegal } from "../rules";
import type { Card, CardColor, GameAction, GameEvent } from "../types";
import type { BotInput, BotMemory } from "./types";

export const emptyMemory = (): BotMemory => ({ lacks: {} });

/** Updates memory from public events. `colorBefore` is the active colour when the events began. */
export function observe(memory: BotMemory, events: GameEvent[], colorBefore: CardColor | null): BotMemory {
  const lacks = { ...memory.lacks };
  let color = colorBefore;
  for (const e of events) {
    if (e.type === "CARDS_DRAWN" && e.reason === "turn" && color) {
      lacks[e.playerId] = [...new Set([...(lacks[e.playerId] ?? []), color])];
    } else if (e.type === "CARD_PLAYED") {
      if (e.card.color) lacks[e.playerId] = (lacks[e.playerId] ?? []).filter((c) => c !== e.card.color);
      color = e.card.color ?? color;
    } else if (e.type === "COLOR_CHOSEN") color = e.color;
    else if (e.type === "ROUND_STARTED") return { lacks: {} };
  }
  return { lacks };
}

export function countByColor(hand: readonly Card[]): Record<CardColor, number> {
  const out = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) if (c.color) out[c.color]++;
  return out;
}

export function mostHeldColor(hand: readonly Card[]): CardColor {
  const n = countByColor(hand);
  return COLORS.reduce((a, b) => (n[b] > n[a] ? b : a), COLORS[0]);
}

/** The opponent who plays after me in the current direction. */
export function nextOpponent(view: PublicView, meId: string) {
  const active = view.players.filter((p) => p.status === "active");
  const i = active.findIndex((p) => p.id === meId);
  return active[(i + view.direction + active.length) % active.length];
}

/** Housekeeping every bot level shares: UNO declarations and catches. */
export function unoHousekeeping(input: BotInput, declareChance: number, catchChance: number): GameAction | null {
  const { view, me, rng } = input;
  const w = view.unoWindow;
  if (w && !w.declared) {
    if (w.playerId === me.playerId && me.hand.length === 1 && rng() < declareChance) return { type: "DECLARE_UNO" };
    const target = view.players.find((p) => p.id === w.playerId);
    if (w.playerId !== me.playerId && target?.cardCount === 1 && rng() < catchChance) return { type: "CATCH_UNO", targetId: w.playerId };
  }
  return null;
}

export function playable(input: BotInput): Card[] {
  const ids = playableIds(input.view, input.me);
  return input.me.hand.filter((c) => ids.has(c.id));
}

export function play(card: Card, input: BotInput, color: CardColor, declareChance = 1): GameAction {
  const declareUno = input.me.hand.length === 2 && input.rng() < declareChance;
  return card.color === null ? { type: "PLAY_CARD", cardId: card.id, chosenColor: color, declareUno } : { type: "PLAY_CARD", cardId: card.id, declareUno };
}

export function drawFourLegal(input: BotInput): boolean {
  return input.view.activeColor ? isDrawFourLegal(input.me.hand, input.view.activeColor) : true;
}

/**
 * Probability the Wild Draw Four player held the previous colour, estimated only from public
 * information: their card count, my hand, and the visible discards.
 */
export function bluffProbability(input: BotInput): number {
  const { view, me } = input;
  const offender = view.players.find((p) => p.id === view.drawFour?.offenderId);
  const under = view.recentDiscards[view.recentDiscards.length - 2];
  const prevColor = under?.color;
  if (!offender || !prevColor) return 0.3;
  const seen = new Set([...me.hand, ...view.recentDiscards].map((c) => c.id));
  const unseen = createDeck().filter((c) => !seen.has(c.id));
  const matching = unseen.filter((c) => c.color === prevColor).length;
  const n = offender.cardCount; // hand size when the card was played, minus the card itself
  let pNone = 1;
  for (let k = 0; k < n; k++) pNone *= Math.max(0, unseen.length - matching - k) / Math.max(1, unseen.length - k);
  return 1 - pNone;
}

export { canPlayOn, cardPoints };
