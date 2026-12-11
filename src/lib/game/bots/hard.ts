import { COLORS } from "../constants";
import type { Card, CardColor } from "../types";
import type { BotDecide, BotInput } from "./types";
import { bluffProbability, cardPoints, countByColor, drawFourLegal, nextOpponent, play, playable, unoHousekeeping } from "./strategy";

/** Colour I hold most, nudged towards colours the next player was seen to lack and away from discarded ones. */
function bestColor(input: BotInput, hand: readonly Card[]): CardColor {
  const held = countByColor(hand);
  const next = nextOpponent(input.view, input.me.playerId);
  const lacks = input.memory.lacks[next.id] ?? [];
  const recent = input.view.recentDiscards.slice(-8);
  const score = (c: CardColor) => held[c] * 3 + (lacks.includes(c) ? 4 : 0) - recent.filter((d) => d.color === c).length * 0.3;
  return COLORS.reduce((a, b) => (score(b) > score(a) ? b : a), COLORS[0]);
}

/** Heuristic search over legal plays with public-information opponent modelling. */
export const decideHard: BotDecide = (input) => {
  const { view, me, rng } = input;
  const chore = unoHousekeeping(input, 1, 0.95);
  if (chore) return chore;
  if (view.actorId !== me.playerId) return null;
  const opponents = view.players.filter((p) => p.status === "active" && p.id !== me.playerId);
  const next = nextOpponent(view, me.playerId);
  const danger = Math.min(...opponents.map((p) => p.cardCount));
  switch (view.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_WILD_COLOR":
      return { type: "CHOOSE_COLOR", color: bestColor(input, me.hand) };
    case "AWAITING_DRAW_FOUR_RESPONSE": {
      // Challenge wins 4 for them, loses 6 for me instead of 4: break-even near p = 1/3; stay a little cautious.
      const p = bluffProbability(input);
      return rng() < (p > 0.45 ? 0.9 : 0.05) ? { type: "CHALLENGE_DRAW_FOUR" } : { type: "ACCEPT_DRAW_FOUR" };
    }
    case "AWAITING_DRAWN_CARD_DECISION": {
      const drawn = me.hand.find((c) => c.id === me.drawnCardId)!;
      const rest = me.hand.filter((c) => c.id !== drawn.id);
      if (view.mode !== "no-mercy") {
        if (drawn.color === null && danger > 2 && me.hand.length > 3) return { type: "PASS_DRAWN_CARD" };
        if (drawn.value === "wild-draw-four" && !drawFourLegal(input) && danger > 2) return { type: "PASS_DRAWN_CARD" };
      }
      return play(drawn, input, bestColor(input, rest));
    }
    case "AWAITING_ACTION": {
      const options = playable(input);
      if (options.length === 0) return { type: "DRAW_CARD" };
      const held = countByColor(me.hand);
      const legal4 = drawFourLegal(input);
      const nextLacks = input.memory.lacks[next.id] ?? [];
      const score = (c: Card) => {
        const rest = me.hand.filter((h) => h.id !== c.id);
        let s = cardPoints(c) / 5; // shed high values first
        if (c.color) {
          s += held[c.color] * 3;
          if (nextLacks.includes(c.color)) s += 6;
        }
        const disrupt = next.cardCount <= 2 ? 50 : next.cardCount <= 4 ? 15 : 0;
        if (c.value === "skip" || c.value === "draw-two") s += disrupt + (c.value === "draw-two" ? 5 : 0);
        if (c.value === "reverse") s += opponents.length === 1 ? disrupt : disrupt / 3;
        if (c.value === "wild") s += rest.every((r) => r.color === null) ? 30 : danger <= 2 ? 5 : -35;
        if (c.value === "wild-draw-four") {
          if (legal4) s += disrupt + (danger <= 2 ? 20 : -25);
          else s += next.cardCount <= 2 ? 10 : -80; // a bluff is worth it only to stop a near-win
        }
        return s;
      };
      const best = options.reduce((a, b) => (score(b) > score(a) ? b : a));
      // Drawing can beat burning the only wild early (never in No Mercy: you must play).
      if (view.mode !== "no-mercy" && score(best) < -30 && me.hand.length >= 4 && danger > 3) return { type: "DRAW_CARD" };
      return play(best, input, bestColor(input, me.hand.filter((c) => c.id !== best.id)));
    }
  }
  return null;
};
