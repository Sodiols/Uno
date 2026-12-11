import { legalActions } from "../engine";
import { projectPrivate, projectPublic } from "../projections";
import type { GameAction, GameState, Rng } from "../types";
import { decideEasy } from "./easy";
import { decideHard } from "./hard";
import { decideNormal } from "./normal";
import { mostHeldColor } from "./strategy";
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
 * Safety net for the No Mercy decisions the level deciders do not model: a legal action always
 * exists, so a bot never stalls the table.
 */
function fallbackAction(state: GameState, botId: string, rng: Rng): GameAction | null {
  const options = legalActions(state, botId).filter((a) => a.type !== "CATCH_UNO" && a.type !== "DECLARE_UNO");
  if (options.length === 0) return null;
  const pick = <T extends GameAction["type"]>(type: T) => options.filter((a) => a.type === type) as Extract<GameAction, { type: T }>[];
  const stacks = pick("PLAY_STACK");
  if (stacks.length) {
    // Half the time add to the pile, otherwise take the cards.
    const take = options.find((a) => a.type === "ACCEPT_STACK");
    if (take && rng() < 0.4) return take;
    return stacks[Math.floor(rng() * stacks.length)];
  }
  const swaps = pick("CHOOSE_SWAP_TARGET");
  if (swaps.length) {
    const players = projectPublic(state).players;
    const target = swaps.reduce((best, a) => {
      const n = players.find((p) => p.id === a.targetId)?.cardCount ?? 99;
      const b = players.find((p) => p.id === best.targetId)?.cardCount ?? 99;
      return n < b ? a : best;
    });
    return target;
  }
  const roulette = pick("CHOOSE_ROULETTE_COLOR");
  if (roulette.length) {
    const me = projectPrivate(state, botId)!;
    const color = mostHeldColor(me.hand);
    return roulette.find((a) => a.color === color) ?? roulette[Math.floor(rng() * roulette.length)];
  }
  const plays = pick("PLAY_CARD");
  if (plays.length) return plays[Math.floor(rng() * plays.length)];
  const accept = options.find((a) => a.type === "ACCEPT_STACK");
  if (accept) return accept;
  const draw = options.find((a) => a.type === "DRAW_CARD");
  if (draw) return draw;
  return options[Math.floor(rng() * options.length)];
}

/**
 * Asks a bot for its action. The full state never reaches the decider: it receives only the
 * public projection and its own private view, the same information a human sees.
 */
export function botAction(state: GameState, botId: string, level: BotLevel, memory: BotMemory, rng: Rng): GameAction | null {
  const me = projectPrivate(state, botId);
  if (!me) return null;
  const action = BOT_DECIDERS[level]({ view: projectPublic(state), me, memory, rng });
  return action ?? fallbackAction(state, botId, rng);
}
