import type { PrivateView, PublicView } from "../projections";
import type { CardColor, GameAction, Rng } from "../types";

export type BotLevel = "easy" | "normal" | "hard";

/** All a bot may know: the public view, its own private view, and what it has observed. */
export interface BotInput {
  view: PublicView;
  me: PrivateView;
  memory: BotMemory;
  rng: Rng;
}

/** Public observations: colours each player was seen to lack (drew instead of matching). */
export interface BotMemory {
  lacks: Record<string, CardColor[]>;
}

export type BotDecide = (input: BotInput) => GameAction | null;
