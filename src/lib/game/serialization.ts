import { assertInvariants } from "./engine";
import type { GameState } from "./types";

/** Parses a stored state, rejecting unknown schemas and broken invariants instead of loading them. */
export function parseState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== "object" || (raw as GameState).schema !== 1) return null;
  const state = raw as GameState;
  // Saves from before No Mercy existed carry no mode and no set-aside pile.
  state.mode = state.mode === "no-mercy" ? "no-mercy" : "classic";
  state.setAside ??= [];
  state.pendingDraw ??= null;
  state.pendingSwap ??= null;
  try {
    assertInvariants(state);
    return state;
  } catch {
    return null;
  }
}
