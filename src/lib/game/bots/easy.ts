import { COLORS } from "../constants";
import type { BotDecide } from "./types";
import { play, playable, unoHousekeeping } from "./strategy";

/** Random legal plays, random colours, often forgets UNO, rarely challenges. */
export const decideEasy: BotDecide = (input) => {
  const { view, me, rng } = input;
  const chore = unoHousekeeping(input, 0.7, 0.3);
  if (chore) return chore;
  if (view.actorId !== me.playerId) return null;
  const randomColor = () => COLORS[Math.floor(rng() * 4)];
  switch (view.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_WILD_COLOR":
      return { type: "CHOOSE_COLOR", color: randomColor() };
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return rng() < 0.15 ? { type: "CHALLENGE_DRAW_FOUR" } : { type: "ACCEPT_DRAW_FOUR" };
    case "AWAITING_DRAWN_CARD_DECISION": {
      const drawn = me.hand.find((c) => c.id === me.drawnCardId);
      // No Mercy forces the drawn card into play.
      if (view.mode === "no-mercy") return drawn ? play(drawn, input, randomColor(), 0.75) : null;
      return drawn && rng() < 0.8 ? play(drawn, input, randomColor(), 0.75) : { type: "PASS_DRAWN_CARD" };
    }
    case "AWAITING_ACTION": {
      const options = playable(input);
      if (options.length === 0) return { type: "DRAW_CARD" };
      if (view.mode !== "no-mercy" && rng() < 0.05) return { type: "DRAW_CARD" };
      return play(options[Math.floor(rng() * options.length)], input, randomColor(), 0.75);
    }
  }
  return null;
};
