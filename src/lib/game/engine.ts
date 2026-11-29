import { COLORS, DECK_SIZE, HAND_SIZE, MAX_PLAYERS, MIN_PLAYERS, TARGET_SCORE, UNO_PENALTY } from "./constants";
import { createDeck } from "./deck";
import { canPlayOn, dealerDrawValue, isDrawFourLegal } from "./rules";
import { finishRound } from "./scoring";
import { shuffle } from "./shuffle";
import { activeCount, seatAfter } from "./turn-order";
import type {
  Actor,
  Card,
  CardColor,
  DrawReason,
  EngineErrorCode,
  EngineResult,
  GameAction,
  GameEvent,
  GameState,
  Rng,
} from "./types";

class EngineError extends Error {
  constructor(public code: EngineErrorCode, message: string) {
    super(message);
  }
}
const reject = (code: EngineErrorCode, message: string): never => {
  throw new EngineError(code, message);
};

export interface NewPlayer {
  id: string;
  name: string;
}

/** Creates a match: high-card dealer selection, then deals round 1. */
export function createMatch(players: NewPlayer[], rng: Rng, targetScore = TARGET_SCORE): { state: GameState; events: GameEvent[] } {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`2-10 players required, got ${players.length}`);
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error("duplicate player id");
  const s: GameState = {
    schema: 1,
    version: 1,
    phase: "AWAITING_ACTION",
    round: 0,
    targetScore,
    players: players.map((p) => ({ id: p.id, name: p.name, hand: [], score: 0, status: "active", roundsWon: 0 })),
    drawPile: [],
    discardPile: [],
    activeColor: null,
    direction: 1,
    current: 0,
    dealer: selectDealer(players.length, rng),
    drawnCardId: null,
    pendingWild: null,
    pendingDrawFour: null,
    unoWindow: null,
    unoPreDeclared: null,
    challengeReveal: null,
    roundResults: [],
    winnerId: null,
  };
  const events: GameEvent[] = [];
  startRound(s, rng, events);
  return { state: s, events };
}

/** Classic high-card draw: symbols count as zero, tied players draw again. */
export function selectDealer(count: number, rng: Rng): number {
  let deck = shuffle(createDeck(), rng);
  let contenders = Array.from({ length: count }, (_, i) => i);
  for (;;) {
    if (deck.length < contenders.length) deck = shuffle(createDeck(), rng);
    const draws = contenders.map((i) => ({ i, v: dealerDrawValue(deck.pop()!) }));
    const best = Math.max(...draws.map((d) => d.v));
    contenders = draws.filter((d) => d.v === best).map((d) => d.i);
    if (contenders.length === 1) return contenders[0];
  }
}

function startRound(s: GameState, rng: Rng, events: GameEvent[]): void {
  s.round += 1;
  s.direction = 1;
  s.drawnCardId = null;
  s.pendingWild = null;
  s.pendingDrawFour = null;
  s.unoWindow = null;
  s.unoPreDeclared = null;
  s.challengeReveal = null;
  const deck = shuffle(createDeck(), rng);
  for (const p of s.players) p.hand = [];
  for (let k = 0; k < HAND_SIZE; k++) {
    let i = s.dealer;
    for (let n = 0; n < activeCount(s); n++) {
      i = seatAfter(s, i);
      s.players[i].hand.push(deck.pop()!);
    }
  }
  // A Wild Draw Four may not open play: return it and reshuffle.
  let top = deck.pop()!;
  let pile = deck;
  while (top.value === "wild-draw-four") {
    pile = shuffle([...pile, top], rng);
    top = pile.pop()!;
  }
  s.drawPile = pile;
  s.discardPile = [top];
  s.activeColor = top.color;
  s.phase = "AWAITING_ACTION";
  const left = seatAfter(s, s.dealer);
  events.push({ type: "ROUND_STARTED", round: s.round, dealerId: s.players[s.dealer].id, topCard: top });
  switch (top.value) {
    case "skip":
      events.push({ type: "TURN_SKIPPED", playerId: s.players[left].id });
      s.current = seatAfter(s, left);
      break;
    case "reverse":
      s.direction = -1;
      events.push({ type: "DIRECTION_CHANGED", direction: -1 });
      s.current = s.dealer;
      break;
    case "draw-two":
      drawCards(s, left, 2, "draw-two", rng, events);
      events.push({ type: "TURN_SKIPPED", playerId: s.players[left].id });
      s.current = seatAfter(s, left);
      break;
    case "wild":
      s.current = left;
      s.phase = "CHOOSING_INITIAL_COLOR";
      break;
    default:
      s.current = left;
  }
}

/**
 * Moves up to `count` cards to a player. When the pile runs out the discard pile (minus its top
 * card) is reshuffled into it. If both are exhausted the draw stops short: this is the documented
 * digital fallback, so no card is duplicated and no loop can stall.
 */
function drawCards(s: GameState, player: number, count: number, reason: DrawReason, rng: Rng, events: GameEvent[]): Card[] {
  const got: Card[] = [];
  for (let k = 0; k < count; k++) {
    if (s.drawPile.length === 0 && s.discardPile.length > 1) {
      const top = s.discardPile.pop()!;
      s.drawPile = shuffle(s.discardPile, rng);
      s.discardPile = [top];
      events.push({ type: "DECK_RESHUFFLED", count: s.drawPile.length });
    }
    const card = s.drawPile.pop();
    if (!card) break;
    got.push(card);
  }
  const p = s.players[player];
  p.hand.push(...got);
  if (s.unoWindow?.player === player && p.hand.length !== 1) s.unoWindow = null;
  events.push({ type: "CARDS_DRAWN", playerId: p.id, count: got.length, reason, private: { to: p.id, cards: got } });
  return got;
}

/** Index of the player whose decision the game is waiting on, or null when anyone may continue. */
export function actorIndex(s: GameState): number | null {
  switch (s.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_ACTION":
    case "AWAITING_DRAWN_CARD_DECISION":
      return s.current;
    case "AWAITING_WILD_COLOR":
      return s.pendingWild!.player;
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return s.pendingDrawFour!.target;
    default:
      return null;
  }
}

/** Deterministic fallback colour: the colour held most, ties broken in COLORS order. */
export function fallbackColor(hand: readonly Card[]): CardColor {
  let best: CardColor = COLORS[0];
  let bestN = -1;
  for (const c of COLORS) {
    const n = hand.filter((h) => h.color === c).length;
    if (n > bestN) [best, bestN] = [c, n];
  }
  return best;
}

const top = (s: GameState) => s.discardPile[s.discardPile.length - 1];

function requireTurn(s: GameState, idx: number) {
  if (actorIndex(s) !== idx) reject("NOT_YOUR_TURN", "It is not your turn to act.");
}

/** A turn action by anyone closes the catch window on the last player to reach one card. */
function beginTurnAction(s: GameState) {
  s.unoWindow = null;
}

function playCard(s: GameState, idx: number, a: Extract<GameAction, { type: "PLAY_CARD" }>, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "AWAITING_ACTION" && s.phase !== "AWAITING_DRAWN_CARD_DECISION") reject("WRONG_PHASE", "You cannot play a card now.");
  requireTurn(s, idx);
  if (s.phase === "AWAITING_DRAWN_CARD_DECISION" && a.cardId !== s.drawnCardId)
    reject("ONLY_DRAWN_CARD", "After drawing you may only play the card you drew.");
  const p = s.players[idx];
  const pos = p.hand.findIndex((c) => c.id === a.cardId);
  if (pos < 0) reject("CARD_NOT_IN_HAND", "That card is not in your hand.");
  const card = p.hand[pos];
  if (!canPlayOn(card, top(s), s.activeColor)) reject("ILLEGAL_CARD", "That card does not match.");
  const colorAtPlay = s.activeColor!;
  beginTurnAction(s);
  const evidence = p.hand.slice();
  p.hand.splice(pos, 1);
  s.discardPile.push(card);
  s.drawnCardId = null;
  s.phase = "AWAITING_ACTION";
  events.push({ type: "CARD_PLAYED", playerId: p.id, card });
  const declared = a.declareUno === true || s.unoPreDeclared === idx;
  s.unoPreDeclared = null;
  if (p.hand.length === 1) {
    s.unoWindow = { player: idx, declared };
    if (declared) events.push({ type: "UNO_DECLARED", playerId: p.id });
  }

  if (card.color === null) {
    if (card.value === "wild" && p.hand.length === 0) return finishRound(s, idx, events);
    s.pendingWild = { player: idx, value: card.value, evidence, colorAtPlay };
    if (a.chosenColor) return chooseWildColor(s, idx, a.chosenColor, events);
    s.phase = "AWAITING_WILD_COLOR";
    return;
  }

  s.activeColor = card.color;
  const done = p.hand.length === 0;
  const next = seatAfter(s, idx);
  switch (card.value) {
    case "skip":
      events.push({ type: "TURN_SKIPPED", playerId: s.players[next].id });
      s.current = seatAfter(s, idx, 2);
      break;
    case "reverse":
      s.direction = s.direction === 1 ? -1 : 1;
      events.push({ type: "DIRECTION_CHANGED", direction: s.direction });
      if (activeCount(s) === 2) {
        // Two players: Reverse acts like Skip, so the same player goes again.
        events.push({ type: "TURN_SKIPPED", playerId: s.players[next].id });
        s.current = idx;
      } else s.current = seatAfter(s, idx);
      break;
    case "draw-two":
      drawCards(s, next, 2, "draw-two", rng, events);
      events.push({ type: "TURN_SKIPPED", playerId: s.players[next].id });
      s.current = seatAfter(s, idx, 2);
      break;
    default:
      s.current = next;
  }
  if (done) finishRound(s, idx, events);
}

function chooseWildColor(s: GameState, idx: number, color: CardColor, events: GameEvent[]) {
  const pw = s.pendingWild!;
  s.pendingWild = null;
  s.activeColor = color;
  events.push({ type: "COLOR_CHOSEN", playerId: s.players[idx].id, color });
  if (pw.value === "wild") {
    s.current = seatAfter(s, idx);
    s.phase = "AWAITING_ACTION";
    return;
  }
  const target = seatAfter(s, idx);
  const playedId = top(s).id;
  const handAtPlay = pw.evidence.filter((c) => c.id !== playedId);
  s.pendingDrawFour = {
    offender: idx,
    target,
    evidence: handAtPlay,
    colorAtPlay: pw.colorAtPlay,
    legal: isDrawFourLegal(handAtPlay, pw.colorAtPlay),
  };
  s.current = target;
  s.phase = "AWAITING_DRAW_FOUR_RESPONSE";
}

function resolveDrawFour(s: GameState, idx: number, challenge: boolean, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "AWAITING_DRAW_FOUR_RESPONSE") reject("WRONG_PHASE", "There is no Wild Draw Four to answer.");
  requireTurn(s, idx);
  beginTurnAction(s);
  const pd = s.pendingDrawFour!;
  s.pendingDrawFour = null;
  const target = s.players[pd.target];
  const offender = s.players[pd.offender];
  if (!challenge) {
    events.push({ type: "DRAW_FOUR_ACCEPTED", playerId: target.id });
    drawCards(s, pd.target, 4, "draw-four", rng, events);
    events.push({ type: "TURN_SKIPPED", playerId: target.id });
    s.current = seatAfter(s, pd.target);
  } else {
    const success = !pd.legal;
    s.challengeReveal = { to: pd.target, offender: pd.offender, cards: pd.evidence, colorAtPlay: pd.colorAtPlay };
    events.push({ type: "DRAW_FOUR_CHALLENGED", challengerId: target.id, offenderId: offender.id, success });
    if (success) {
      drawCards(s, pd.offender, 4, "challenge-penalty", rng, events);
      s.current = pd.target;
    } else {
      drawCards(s, pd.target, 6, "challenge-failed", rng, events);
      events.push({ type: "TURN_SKIPPED", playerId: target.id });
      s.current = seatAfter(s, pd.target);
    }
  }
  s.phase = "AWAITING_ACTION";
  if (offender.hand.length === 0) finishRound(s, pd.offender, events);
}

function drawForTurn(s: GameState, idx: number, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "AWAITING_ACTION") reject("WRONG_PHASE", "You cannot draw now.");
  requireTurn(s, idx);
  beginTurnAction(s);
  s.unoPreDeclared = null;
  const [card] = drawCards(s, idx, 1, "turn", rng, events);
  if (card && canPlayOn(card, top(s), s.activeColor)) {
    s.drawnCardId = card.id;
    s.phase = "AWAITING_DRAWN_CARD_DECISION";
  } else {
    s.current = seatAfter(s, idx);
  }
}

function passDrawn(s: GameState, idx: number, events: GameEvent[]) {
  if (s.phase !== "AWAITING_DRAWN_CARD_DECISION") reject("WRONG_PHASE", "There is no drawn card to keep.");
  requireTurn(s, idx);
  s.drawnCardId = null;
  s.phase = "AWAITING_ACTION";
  events.push({ type: "DRAWN_CARD_KEPT", playerId: s.players[idx].id });
  s.current = seatAfter(s, idx);
}

function declareUno(s: GameState, idx: number, events: GameEvent[]) {
  const p = s.players[idx];
  if (s.unoWindow?.player === idx && !s.unoWindow.declared && p.hand.length === 1) {
    s.unoWindow.declared = true;
  } else if (
    actorIndex(s) === idx &&
    (s.phase === "AWAITING_ACTION" || s.phase === "AWAITING_DRAWN_CARD_DECISION") &&
    p.hand.length === 2 &&
    s.unoPreDeclared !== idx
  ) {
    s.unoPreDeclared = idx;
  } else reject("CANNOT_DECLARE", "There is nothing to declare.");
  events.push({ type: "UNO_DECLARED", playerId: p.id });
}

function catchUno(s: GameState, idx: number, targetId: string, rng: Rng, events: GameEvent[]) {
  const t = s.players.findIndex((p) => p.id === targetId);
  const w = s.unoWindow;
  if (t < 0 || t === idx || !w || w.player !== t || w.declared || s.players[t].hand.length !== 1)
    reject("NOTHING_TO_CATCH", "There is no undeclared UNO to catch.");
  s.unoWindow = null;
  events.push({ type: "UNO_CAUGHT", playerId: targetId, byId: s.players[idx].id });
  drawCards(s, t, UNO_PENALTY, "uno-penalty", rng, events);
}

function chooseColor(s: GameState, idx: number, color: CardColor, events: GameEvent[]) {
  requireTurn(s, idx);
  if (s.phase === "CHOOSING_INITIAL_COLOR") {
    beginTurnAction(s);
    s.activeColor = color;
    s.phase = "AWAITING_ACTION";
    events.push({ type: "COLOR_CHOSEN", playerId: s.players[idx].id, color });
  } else if (s.phase === "AWAITING_WILD_COLOR") {
    chooseWildColor(s, idx, color, events);
  } else reject("WRONG_PHASE", "There is no colour to choose.");
}

function nextRound(s: GameState, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "ROUND_FINISHED") reject("WRONG_PHASE", "The round is still in play.");
  s.dealer = seatAfter(s, s.dealer, 1, 1);
  startRound(s, rng, events);
}

/** Server timeout: a deterministic legal action for whoever the game is waiting on. */
function timeout(s: GameState, rng: Rng, events: GameEvent[]) {
  if (s.phase === "ROUND_FINISHED") return nextRound(s, rng, events);
  const idx = actorIndex(s);
  if (idx === null) reject("WRONG_PHASE", "Nothing is waiting.");
  timeoutFor(s, idx!, rng, events);
}

function timeoutFor(s: GameState, idx: number, rng: Rng, events: GameEvent[]) {
  events.push({ type: "TURN_TIMED_OUT", playerId: s.players[idx].id });
  switch (s.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_WILD_COLOR":
      return chooseColor(s, idx, fallbackColor(s.players[idx].hand), events);
    case "AWAITING_ACTION":
      drawForTurn(s, idx, rng, events);
      // drawForTurn mutates s.phase; TypeScript's narrowing does not see that.
      if ((s.phase as GameState["phase"]) === "AWAITING_DRAWN_CARD_DECISION") passDrawn(s, idx, events);
      return;
    case "AWAITING_DRAWN_CARD_DECISION":
      return passDrawn(s, idx, events);
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return resolveDrawFour(s, idx, false, rng, events);
  }
}

/**
 * Forfeit. The leaver's pending decision is resolved by the timeout fallback, their hand is
 * shuffled back into the draw pile, and a Wild Draw Four they played is cancelled. With one
 * active player left the match ends in their favour.
 */
function leave(s: GameState, idx: number, rng: Rng, events: GameEvent[]) {
  if (actorIndex(s) === idx) timeoutFor(s, idx, rng, events);
  if (s.phase === "MATCH_FINISHED") return;
  const p = s.players[idx];
  if (s.pendingDrawFour?.offender === idx) {
    s.current = s.pendingDrawFour.target;
    s.pendingDrawFour = null;
    s.phase = "AWAITING_ACTION";
  }
  if (s.unoWindow?.player === idx) s.unoWindow = null;
  if (s.unoPreDeclared === idx) s.unoPreDeclared = null;
  s.drawPile = shuffle([...s.drawPile, ...p.hand], rng);
  p.hand = [];
  p.status = "forfeited";
  events.push({ type: "PLAYER_LEFT", playerId: p.id });
  if (activeCount(s) === 1) {
    const winner = s.players.find((q) => q.status === "active")!;
    s.phase = "MATCH_FINISHED";
    s.winnerId = winner.id;
    s.pendingWild = null;
    s.pendingDrawFour = null;
    s.drawnCardId = null;
    events.push({ type: "MATCH_FINISHED", winnerId: winner.id });
    return;
  }
  if (s.current === idx) s.current = seatAfter(s, idx);
}

/** The engine's single entry point: validates and applies one action, never mutating `state`. */
export function applyAction(state: GameState, actor: Actor, action: GameAction, rng: Rng): EngineResult {
  try {
    if (state.phase === "MATCH_FINISHED" || state.phase === "ABANDONED") reject("MATCH_OVER", "The match is over.");
    const s = structuredClone(state);
    const events: GameEvent[] = [];
    s.challengeReveal = null;
    if (actor.kind === "system") {
      if (action.type !== "HANDLE_TURN_TIMEOUT" && action.type !== "START_NEXT_ROUND") reject("INVALID_ACTION", "System may only time out or advance rounds.");
      if (action.type === "HANDLE_TURN_TIMEOUT") timeout(s, rng, events);
      else nextRound(s, rng, events);
    } else {
      const idx = s.players.findIndex((p) => p.id === actor.id);
      if (idx < 0 || s.players[idx].status !== "active") reject("NOT_A_PLAYER", "You are not playing in this game.");
      switch (action.type) {
        case "PLAY_CARD":
          playCard(s, idx, action, rng, events);
          break;
        case "DRAW_CARD":
          drawForTurn(s, idx, rng, events);
          break;
        case "PASS_DRAWN_CARD":
          passDrawn(s, idx, events);
          break;
        case "CHOOSE_COLOR":
          chooseColor(s, idx, action.color, events);
          break;
        case "DECLARE_UNO":
          declareUno(s, idx, events);
          break;
        case "CATCH_UNO":
          catchUno(s, idx, action.targetId, rng, events);
          break;
        case "ACCEPT_DRAW_FOUR":
          resolveDrawFour(s, idx, false, rng, events);
          break;
        case "CHALLENGE_DRAW_FOUR":
          resolveDrawFour(s, idx, true, rng, events);
          break;
        case "START_NEXT_ROUND":
          nextRound(s, rng, events);
          break;
        case "LEAVE_GAME":
          leave(s, idx, rng, events);
          break;
        case "HANDLE_TURN_TIMEOUT":
          reject("SYSTEM_ONLY", "Only the server can time out a turn.");
      }
    }
    s.version = state.version + 1;
    return { ok: true, state: s, events };
  } catch (e) {
    if (e instanceof EngineError) return { ok: false, code: e.code, message: e.message };
    throw e;
  }
}

/** Every action `playerId` could legally send now (used by bots and simulations). */
export function legalActions(s: GameState, playerId: string): GameAction[] {
  const idx = s.players.findIndex((p) => p.id === playerId);
  if (idx < 0 || s.players[idx].status !== "active" || s.phase === "MATCH_FINISHED" || s.phase === "ABANDONED") return [];
  const out: GameAction[] = [];
  const hand = s.players[idx].hand;
  const w = s.unoWindow;
  if (w && w.player !== idx && !w.declared && s.players[w.player].hand.length === 1)
    out.push({ type: "CATCH_UNO", targetId: s.players[w.player].id });
  if (w && w.player === idx && !w.declared && hand.length === 1) out.push({ type: "DECLARE_UNO" });
  if (s.phase === "ROUND_FINISHED") return [...out, { type: "START_NEXT_ROUND" }];
  if (actorIndex(s) !== idx) return out;
  switch (s.phase) {
    case "CHOOSING_INITIAL_COLOR":
    case "AWAITING_WILD_COLOR":
      return [...out, ...COLORS.map((color) => ({ type: "CHOOSE_COLOR" as const, color }))];
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return [...out, { type: "ACCEPT_DRAW_FOUR" }, { type: "CHALLENGE_DRAW_FOUR" }];
    case "AWAITING_DRAWN_CARD_DECISION": {
      const drawn = hand.find((c) => c.id === s.drawnCardId)!;
      return [...out, ...playOptions(drawn, hand.length), { type: "PASS_DRAWN_CARD" }];
    }
    case "AWAITING_ACTION": {
      if (hand.length === 2 && s.unoPreDeclared !== idx) out.push({ type: "DECLARE_UNO" });
      for (const c of hand) if (canPlayOn(c, top(s), s.activeColor)) out.push(...playOptions(c, hand.length));
      return [...out, { type: "DRAW_CARD" }];
    }
  }
  return out;
}

function playOptions(c: Card, handSize: number): GameAction[] {
  const declareUno = handSize === 2;
  if (c.color !== null) return [{ type: "PLAY_CARD", cardId: c.id, declareUno }];
  return COLORS.map((chosenColor) => ({ type: "PLAY_CARD" as const, cardId: c.id, chosenColor, declareUno }));
}

/** Throws if a structural invariant is broken. Cheap enough to run after every action in tests. */
export function assertInvariants(s: GameState): void {
  const ids = [...s.drawPile, ...s.discardPile, ...s.players.flatMap((p) => p.hand)].map((c) => c.id);
  if (ids.length !== DECK_SIZE) throw new Error(`card count ${ids.length} != ${DECK_SIZE}`);
  if (new Set(ids).size !== DECK_SIZE) throw new Error("a card exists in two places");
  if (s.discardPile.length === 0) throw new Error("empty discard pile");
  if (s.players.some((p) => p.score < 0)) throw new Error("negative score");
  if (s.current < 0 || s.current >= s.players.length) throw new Error("current player out of range");
  const live = s.phase !== "ROUND_FINISHED" && s.phase !== "MATCH_FINISHED" && s.phase !== "ABANDONED";
  if (live && s.players[s.current].status !== "active") throw new Error("current player is not active");
  if (s.phase === "AWAITING_DRAWN_CARD_DECISION" && !s.players[s.current].hand.some((c) => c.id === s.drawnCardId))
    throw new Error("drawn card missing");
  if (s.phase === "AWAITING_WILD_COLOR" && !s.pendingWild) throw new Error("wild phase without pending wild");
  if (s.phase === "AWAITING_DRAW_FOUR_RESPONSE" && !s.pendingDrawFour) throw new Error("draw-four phase without pending");
  if (live && s.phase !== "CHOOSING_INITIAL_COLOR" && s.phase !== "AWAITING_WILD_COLOR" && !s.activeColor)
    throw new Error("no active colour");
}
