import { createDeck } from "@/lib/game/deck";
import { applyAction, assertInvariants, createMatch } from "@/lib/game/engine";
import { seededRng } from "@/lib/game/shuffle";
import type { Actor, Card, CardColor, Direction, GameAction, GameState, Phase } from "@/lib/game/types";

export const byId = new Map(createDeck().map((c) => [c.id, c]));
export const card = (id: string): Card => {
  const c = byId.get(id);
  if (!c) throw new Error(`no card ${id}`);
  return c;
};
export const rng = () => seededRng(42);
export const P = (id: string): Actor => ({ kind: "player", id });
export const SYSTEM: Actor = { kind: "system" };

/** A hand-built state that still satisfies every invariant: unlisted cards fill the draw pile. */
export function scenario(opts: {
  hands: string[][];
  top: string;
  activeColor?: CardColor;
  current?: number;
  direction?: Direction;
  phase?: Phase;
  /** Next cards to be drawn, first element drawn first. */
  draw?: string[];
  discardUnder?: string[];
  scores?: number[];
  emptyDrawPile?: boolean;
  mode?: "classic" | "no-mercy";
}): GameState {
  const deck = createDeck(opts.mode ?? "classic");
  const lookup = new Map(deck.map((c) => [c.id, c]));
  const get = (id: string): Card => {
    const c = lookup.get(id);
    if (!c) throw new Error(`no card ${id}`);
    return c;
  };
  const used = new Set([...opts.hands.flat(), opts.top, ...(opts.draw ?? []), ...(opts.discardUnder ?? [])]);
  const rest = deck.filter((c) => !used.has(c.id));
  const draw = [...rest, ...(opts.draw ?? []).slice().reverse().map(get)];
  const discard = [...(opts.discardUnder ?? []).map(get), get(opts.top)];
  if (opts.emptyDrawPile) discard.unshift(...draw.splice(0));
  const top = get(opts.top);
  return {
    schema: 1,
    version: 1,
    mode: opts.mode ?? "classic",
    phase: opts.phase ?? "AWAITING_ACTION",
    round: 1,
    targetScore: 500,
    players: opts.hands.map((h, i) => ({
      id: `p${i}`,
      name: `Player ${i}`,
      hand: h.map(get),
      score: opts.scores?.[i] ?? 0,
      status: "active",
      roundsWon: 0,
    })),
    drawPile: draw,
    discardPile: discard,
    setAside: [],
    activeColor: opts.activeColor ?? top.color,
    direction: opts.direction ?? 1,
    current: opts.current ?? 0,
    dealer: opts.hands.length - 1,
    drawnCardId: null,
    pendingWild: null,
    pendingDrawFour: null,
    pendingDraw: null,
    pendingSwap: null,
    unoWindow: null,
    unoPreDeclared: null,
    challengeReveal: null,
    roundResults: [],
    winnerId: null,
  };
}

/** Applies an action that must succeed, checking invariants afterwards. */
export function act(s: GameState, actor: Actor | string, action: GameAction, r = seededRng(7)): GameState {
  const res = applyAction(s, typeof actor === "string" ? P(actor) : actor, action, r);
  if (!res.ok) throw new Error(`${action.type} rejected: ${res.code} ${res.message}`);
  assertInvariants(res.state);
  return res.state;
}

export function newMatch(n: number, seed = 1) {
  return createMatch(
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` })),
    seededRng(seed),
  );
}
