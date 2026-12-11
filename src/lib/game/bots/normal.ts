import type { Card } from "../types";
import type { BotDecide } from "./types";
import { cardPoints, countByColor, drawFourLegal, mostHeldColor, nextOpponent, play, playable, unoHousekeeping } from "./strategy";

/** Plays to shed cards: keeps colour runs, saves wilds, punishes a short-handed next player. */
export const decideNormal: BotDecide = (input) => {
  const { view, me, rng } = input;
  const chore = unoHousekeeping(input, 0.95, 0.7);
  if (chore) return chore;
  if (view.actorId !== me.playerId) return null;
  const color = mostHeldColor(me.hand.filter((c) => c.id !== me.drawnCardId));
  switch (view.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_WILD_COLOR":
      return { type: "CHOOSE_COLOR", color: mostHeldColor(me.hand) };
    case "AWAITING_DRAW_FOUR_RESPONSE": {
      const offender = view.players.find((p) => p.id === view.drawFour?.offenderId);
      return offender && offender.cardCount >= 5 && rng() < 0.4 ? { type: "CHALLENGE_DRAW_FOUR" } : { type: "ACCEPT_DRAW_FOUR" };
    }
    case "AWAITING_DRAWN_CARD_DECISION": {
      const drawn = me.hand.find((c) => c.id === me.drawnCardId)!;
      if (view.mode !== "no-mercy" && drawn.color === null && me.hand.length > 4) return { type: "PASS_DRAWN_CARD" };
      return play(drawn, input, color);
    }
    case "AWAITING_ACTION": {
      let options = playable(input);
      if (!drawFourLegal(input)) options = options.filter((c) => c.value !== "wild-draw-four");
      if (options.length === 0) return { type: "DRAW_CARD" };
      const threat = nextOpponent(view, me.playerId).cardCount <= 3;
      const held = countByColor(me.hand);
      const score = (c: Card) => {
        if (c.color === null) return c.value === "wild-draw-four" ? (threat ? 60 : -40) : threat ? 10 : -30;
        let s = held[c.color] * 4 + cardPoints(c) / 4;
        if ((c.value === "skip" || c.value === "draw-two") && threat) s += 40;
        return s;
      };
      const best = options.reduce((a, b) => (score(b) > score(a) ? b : a));
      return play(best, input, mostHeldColor(me.hand.filter((c) => c.id !== best.id)));
    }
  }
  return null;
};
