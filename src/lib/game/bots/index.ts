import { projectPrivate, projectPublic } from "../projections";
import type { GameAction, GameState, Rng } from "../types";
import { decideEasy } from "./easy";
import { decideHard } from "./hard";
import { decideNormal } from "./normal";
import type { BotDecide, BotLevel, BotMemory } from "./types";

export const BOT_DECIDERS: Record<BotLevel, BotDecide> = { easy: decideEasy, normal: decideNormal, hard: decideHard };

/** Short thinking pause in ms: enough to read the move, never enough to stall the table. */
export function botDelay(level: BotLevel, rng: Rng): number {
  const base = { easy: 340, normal: 480, hard: 640 }[level];
  return Math.round(base + rng() * 340);
}

export const BOT_NAMES = ["Ada", "Basil", "Cleo", "Dmitri", "Esme", "Farid", "Gwen", "Hugo", "Ines", "Jonah"];

export * from "./types";
export { emptyMemory, observe } from "./strategy";

/**
 * Asks a bot for its action. The full state never reaches the decider: it receives only the
 * public projection and its own private view, the same information a human sees.
 */
export function botAction(state: GameState, botId: string, level: BotLevel, memory: BotMemory, rng: Rng): GameAction | null {
  const me = projectPrivate(state, botId);
  if (!me) return null;
  return BOT_DECIDERS[level]({ view: projectPublic(state), me, memory, rng });
}
