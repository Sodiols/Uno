import type { Direction, GameState } from "./types";

export function activeCount(state: GameState): number {
  return state.players.filter((p) => p.status === "active").length;
}

/** The index `steps` active seats away from `from` in the current direction. */
export function seatAfter(state: GameState, from: number, steps = 1, direction: Direction = state.direction): number {
  const n = state.players.length;
  let i = from;
  for (let s = 0; s < steps; s++) {
    for (let guard = 0; guard < n; guard++) {
      i = (i + direction + n) % n;
      if (state.players[i].status === "active") break;
    }
  }
  return i;
}
