import { assertInvariants } from "./engine";
import type { GameState } from "./types";

/** Parses a stored state, rejecting unknown schemas and broken invariants instead of loading them. */
export function parseState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== "object" || (raw as GameState).schema !== 1) return null;
  try {
    assertInvariants(raw as GameState);
    return raw as GameState;
  } catch {
    return null;
  }
}
