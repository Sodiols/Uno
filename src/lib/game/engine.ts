import {
  COLORS,
  DECK_SIZE,
  HAND_SIZE,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NO_MERCY_DECK_SIZE,
  NO_MERCY_HAND_LIMIT,
  NO_MERCY_TARGET_SCORE,
  TARGET_SCORE,
  UNO_PENALTY,
} from "./constants";
import { createDeck, isNumberCard } from "./deck";
import { canPlayOn, dealerDrawValue, drawValue, isDrawFourLegal } from "./rules";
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
  GameMode,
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

export interface MatchOptions {
  targetScore?: number;
  mode?: GameMode;
}

/** Creates a match: high-card dealer selection, then deals round 1. */
export function createMatch(
  players: NewPlayer[],
  rng: Rng,
  targetScoreOrOptions: number | MatchOptions = {},
): { state: GameState; events: GameEvent[] } {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`2-10 players required, got ${players.length}`);
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error("duplicate player id");
  const opts: MatchOptions = typeof targetScoreOrOptions === "number" ? { targetScore: targetScoreOrOptions } : targetScoreOrOptions;
  const mode = opts.mode ?? "classic";
  const targetScore = opts.targetScore ?? (mode === "no-mercy" ? NO_MERCY_TARGET_SCORE : TARGET_SCORE);
  const s: GameState = {
    schema: 1,
    version: 1,
    mode,
    phase: "AWAITING_ACTION",
    round: 0,
    targetScore,
    players: players.map((p) => ({ id: p.id, name: p.name, hand: [], score: 0, status: "active", roundsWon: 0 })),
    drawPile: [],
    discardPile: [],
    setAside: [],
    activeColor: null,
    direction: 1,
    current: 0,
    dealer: selectDealer(players.length, rng, mode),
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
  const events: GameEvent[] = [];
  startRound(s, rng, events);
  return { state: s, events };
}

/** Classic high-card draw: symbols count as zero, tied players draw again. */
export function selectDealer(count: number, rng: Rng, mode: GameMode = "classic"): number {
  let deck = shuffle(createDeck(mode), rng);
  let contenders = Array.from({ length: count }, (_, i) => i);
  for (;;) {
    if (deck.length < contenders.length) deck = shuffle(createDeck(mode), rng);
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
  s.pendingDraw = null;
  s.pendingSwap = null;
  s.unoWindow = null;
  s.unoPreDeclared = null;
  s.challengeReveal = null;
  let deck = shuffle(createDeck(s.mode), rng);
  for (const p of s.players) p.hand = [];
  if (s.players[s.dealer].status !== "active") s.dealer = seatAfter(s, s.dealer);
  for (let k = 0; k < HAND_SIZE; k++) {
    let i = s.dealer;
    for (let n = 0; n < activeCount(s); n++) {
      i = seatAfter(s, i);
      s.players[i].hand.push(deck.pop()!);
    }
  }

  let top = deck.pop()!;
  if (s.mode === "no-mercy") {
    // No Mercy: an action card cannot open the hand, so flip until a number card shows.
    const ignored: Card[] = [];
    while (!isNumberCard(top)) {
      ignored.push(top);
      if (deck.length === 0) {
        deck = shuffle([...deck, ...ignored], rng);
        ignored.length = 0;
      }
      top = deck.pop()!;
    }
    if (ignored.length) deck = shuffle([...deck, ...ignored], rng);
  } else {
    // A Wild Draw Four may not open play: return it and reshuffle.
    while (top.value === "wild-draw-four") {
      deck = shuffle([...deck, top], rng);
      top = deck.pop()!;
    }
  }
  s.drawPile = deck;
  s.discardPile = [top];
  s.activeColor = top.color;
  s.phase = "AWAITING_ACTION";
  const left = seatAfter(s, s.dealer);
  events.push({ type: "ROUND_STARTED", round: s.round, dealerId: s.players[s.dealer].id, topCard: top });
  if (s.mode === "no-mercy") {
    // Only number cards can open a No Mercy hand.
    s.current = left;
    return;
  }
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
 * card) and any cards set aside by the mercy rule are reshuffled into it. If everything is
 * exhausted the draw stops short: this is the documented digital fallback, so no card is
 * duplicated and no loop can stall.
 */
function drawCards(s: GameState, player: number, count: number, reason: DrawReason, rng: Rng, events: GameEvent[]): Card[] {
  const got: Card[] = [];
  for (let k = 0; k < count; k++) {
    if (s.drawPile.length === 0 && (s.discardPile.length > 1 || s.setAside.length > 0)) {
      const top = s.discardPile.pop()!;
      s.drawPile = shuffle([...s.discardPile, ...s.setAside], rng);
      s.setAside = [];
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
    case "AWAITING_ROULETTE_COLOR":
      return s.current;
    case "AWAITING_WILD_COLOR":
      return s.pendingWild!.player;
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return s.pendingDrawFour!.target;
    case "AWAITING_DRAW_STACK":
      return s.pendingDraw!.target;
    case "AWAITING_SWAP_TARGET":
      return s.pendingSwap!.player;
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
const isNoMercy = (s: GameState) => s.mode === "no-mercy";

function requireTurn(s: GameState, idx: number) {
  if (actorIndex(s) !== idx) reject("NOT_YOUR_TURN", "It is not your turn to act.");
}

/** A turn action by anyone closes the catch window on the last player to reach one card. */
function beginTurnAction(s: GameState) {
  s.unoWindow = null;
}

/** No Mercy draw penalty that the next player may stack onto. */
function startDrawStack(s: GameState, by: number, amount: number, target = seatAfter(s, by)) {
  s.pendingDraw = { target, amount, value: amount, by };
  s.current = target;
  s.phase = "AWAITING_DRAW_STACK";
}

/** No Mercy: 25 or more cards knocks a player out of the match. */
function resolveMercy(s: GameState, events: GameEvent[]): void {
  if (!isNoMercy(s)) return;
  const hit = s.players.map((p, i) => ({ p, i })).filter(({ p }) => p.status === "active" && p.hand.length >= NO_MERCY_HAND_LIMIT);
  if (hit.length === 0) return;
  for (const { p, i } of hit) {
    s.setAside.push(...p.hand);
    p.hand = [];
    p.status = "eliminated";
    events.push({ type: "PLAYER_ELIMINATED", playerId: p.id });
    events.push({ type: "MERCIED", playerId: p.id });
    if (s.unoWindow?.player === i) s.unoWindow = null;
    if (s.unoPreDeclared === i) s.unoPreDeclared = null;
    s.pendingWild = s.pendingWild?.player === i ? null : s.pendingWild;
  }
  if (activeCount(s) <= 1) {
    const winner = s.players.find((p) => p.status === "active");
    if (winner) {
      s.phase = "MATCH_FINISHED";
      s.winnerId = winner.id;
      s.pendingWild = null;
      s.pendingDrawFour = null;
      s.pendingDraw = null;
      s.pendingSwap = null;
      s.drawnCardId = null;
      events.push({ type: "MATCH_FINISHED", winnerId: winner.id });
    }
    return;
  }
  // The eliminated player no longer answers anything: the turn passes on.
  if (s.pendingSwap && s.players[s.pendingSwap.player].status !== "active") {
    s.pendingSwap = null;
    if (s.phase === "AWAITING_SWAP_TARGET") {
      s.phase = "AWAITING_ACTION";
      s.current = seatAfter(s, s.current);
    }
  }
  if (s.pendingDraw && s.players[s.pendingDraw.target].status !== "active") {
    s.pendingDraw.target = seatAfter(s, s.pendingDraw.target);
    s.current = s.pendingDraw.target;
  }
  if (s.phase === "AWAITING_ACTION" && s.players[s.current].status !== "active") s.current = seatAfter(s, s.current);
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
  beginTurnAction(s);
  const colorAtPlay = s.activeColor!;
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

  if (isNoMercy(s)) {
    if (card.color === null) {
      if (card.value === "wild-color-roulette") return startRoulette(s, idx);
      s.pendingWild = { player: idx, value: card.value, evidence, colorAtPlay };
      if (card.value === "wild-reverse-draw-four") {
        s.direction = s.direction === 1 ? -1 : 1;
        events.push({ type: "DIRECTION_CHANGED", direction: s.direction });
      }
      if (a.chosenColor) return chooseWildColor(s, idx, a.chosenColor, events);
      s.phase = "AWAITING_WILD_COLOR";
      return;
    }

    s.activeColor = card.color;
    const done = p.hand.length === 0;
    if (done) return finishRound(s, idx, events);
    switch (card.value) {
      case "skip":
        events.push({ type: "TURN_SKIPPED", playerId: s.players[seatAfter(s, idx)].id });
        s.current = seatAfter(s, idx, 2);
        break;
      case "reverse":
        s.direction = s.direction === 1 ? -1 : 1;
        events.push({ type: "DIRECTION_CHANGED", direction: s.direction });
        if (activeCount(s) === 2) {
          events.push({ type: "TURN_SKIPPED", playerId: s.players[seatAfter(s, idx)].id });
          s.current = idx;
        } else s.current = seatAfter(s, idx);
        break;
      case "draw-two":
      case "draw-four":
        return startDrawStack(s, idx, drawValue(card)!);
      case "skip-everyone":
        s.current = idx;
        break;
      case "discard-all": {
        const color = card.color;
        const matching = p.hand.filter((c) => c.color === color);
        p.hand = p.hand.filter((c) => c.color !== color);
        s.discardPile.splice(s.discardPile.length - 1, 0, ...matching);
        events.push({ type: "DISCARDS_MADE", playerId: p.id, count: matching.length });
        if (p.hand.length === 0) return finishRound(s, idx, events);
        if (p.hand.length === 1 && !s.unoWindow) s.unoWindow = { player: idx, declared: false };
        s.current = seatAfter(s, idx);
        break;
      }
      case "0": {
        passHands(s);
        events.push({ type: "HANDS_PASSED" });
        s.current = seatAfter(s, idx);
        break;
      }
      case "7":
        s.pendingSwap = { player: idx };
        s.current = idx;
        s.phase = "AWAITING_SWAP_TARGET";
        if (activeCount(s) === 1) s.current = seatAfter(s, idx);
        break;
      default:
        s.current = seatAfter(s, idx);
    }
    return;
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

/** No Mercy 0: every active player passes their whole hand on in the play direction. */
function passHands(s: GameState) {
  const actives = s.players.map((p, i) => ({ p, i })).filter(({ p }) => p.status === "active");
  const hands = new Map(actives.map(({ p, i }) => [i, p.hand]));
  for (const { i } of actives) s.players[seatAfter(s, i)].hand = hands.get(i)!;
}

/** No Mercy Wild Color Roulette: the next player names a colour, then draws until one shows. */
function startRoulette(s: GameState, idx: number) {
  const target = seatAfter(s, idx);
  s.current = target;
  s.phase = "AWAITING_ROULETTE_COLOR";
}

function resolveRoulette(s: GameState, idx: number, color: CardColor, rng: Rng, events: GameEvent[]) {
  beginTurnAction(s);
  s.activeColor = color;
  events.push({ type: "COLOR_CHOSEN", playerId: s.players[idx].id, color });
  const got: Card[] = [];
  const total = s.drawPile.length + s.discardPile.length + s.setAside.length + s.players.reduce((n, p) => n + p.hand.length, 0);
  for (let guard = 0; guard < total; guard++) {
    if (s.drawPile.length === 0 && (s.discardPile.length > 1 || s.setAside.length > 0)) {
      const shown = s.discardPile.pop()!;
      s.drawPile = shuffle([...s.discardPile, ...s.setAside], rng);
      s.setAside = [];
      s.discardPile = [shown];
      events.push({ type: "DECK_RESHUFFLED", count: s.drawPile.length });
    }
    const card = s.drawPile.pop();
    if (!card) break;
    got.push(card);
    if (card.color === color) break;
  }
  const p = s.players[idx];
  p.hand.push(...got);
  if (s.unoWindow?.player === idx && p.hand.length !== 1) s.unoWindow = null;
  if (got.length) events.push({ type: "CARDS_DRAWN", playerId: p.id, count: got.length, reason: "roulette", private: { to: p.id, cards: got } });
  events.push({ type: "ROULETTE_SPUN", playerId: p.id, color, count: got.length });
  s.phase = "AWAITING_ACTION";
  s.current = seatAfter(s, idx);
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
  if (isNoMercy(s)) {
    const amount = drawValue({ value: pw.value }) ?? 0;
    // Wild Reverse Draw Four already turned play around. Heads-up it makes the player draw it themselves.
    s.phase = "AWAITING_ACTION";
    const target = pw.value === "wild-reverse-draw-four" && activeCount(s) === 2 ? idx : seatAfter(s, idx);
    return startDrawStack(s, idx, amount, target);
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

function acceptStack(s: GameState, idx: number, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "AWAITING_DRAW_STACK") reject("WRONG_PHASE", "There is no draw penalty to take.");
  requireTurn(s, idx);
  beginTurnAction(s);
  const pd = s.pendingDraw!;
  s.pendingDraw = null;
  const target = s.players[pd.target];
  events.push({ type: "DRAW_STACK_TAKEN", playerId: target.id, amount: pd.amount });
  drawCards(s, pd.target, pd.amount, "stack", rng, events);
  events.push({ type: "TURN_SKIPPED", playerId: target.id });
  s.phase = "AWAITING_ACTION";
  s.current = seatAfter(s, pd.target);
}

function playStack(s: GameState, idx: number, cardId: string, chosenColor: CardColor | undefined, events: GameEvent[]) {
  if (s.phase !== "AWAITING_DRAW_STACK") reject("WRONG_PHASE", "There is no draw penalty to answer.");
  requireTurn(s, idx);
  const pd = s.pendingDraw!;
  const p = s.players[idx];
  const pos = p.hand.findIndex((c) => c.id === cardId);
  if (pos < 0) reject("CARD_NOT_IN_HAND", "That card is not in your hand.");
  const card = p.hand[pos];
  const value = drawValue(card);
  if (value === null) throw new EngineError("ILLEGAL_CARD", "Only a draw card can be stacked.");
  if (value < pd.value) reject("ILLEGAL_CARD", `A draw card must be +${pd.value} or higher to stack.`);
  if (card.color === null && !chosenColor) reject("COLOR_REQUIRED", "Choose a colour for the wild card.");
  beginTurnAction(s);
  p.hand.splice(pos, 1);
  s.discardPile.push(card);
  s.activeColor = card.color ?? chosenColor!;
  s.pendingDraw = null;
  events.push({ type: "DRAW_STACK_PLAYED", playerId: p.id, card, amount: pd.amount + value });
  events.push({ type: "CARD_PLAYED", playerId: p.id, card });
  if (card.color === null) events.push({ type: "COLOR_CHOSEN", playerId: p.id, color: s.activeColor });
  if (p.hand.length === 0) return finishRound(s, idx, events);
  if (card.value === "wild-reverse-draw-four") {
    s.direction = s.direction === 1 ? -1 : 1;
    events.push({ type: "DIRECTION_CHANGED", direction: s.direction });
  }
  startDrawStack(s, idx, pd.amount + value, seatAfter(s, idx));
  s.phase = "AWAITING_DRAW_STACK";
}

function chooseSwapTarget(s: GameState, idx: number, targetId: string, events: GameEvent[]) {
  if (s.phase !== "AWAITING_SWAP_TARGET") reject("WRONG_PHASE", "There is no hand to swap.");
  requireTurn(s, idx);
  const ps = s.pendingSwap!;
  const t = s.players.findIndex((p) => p.id === targetId);
  if (t < 0 || t === idx) reject("INVALID_ACTION", "Pick another player.");
  if (s.players[t].status !== "active") reject("INVALID_ACTION", "That player is not in this hand.");
  beginTurnAction(s);
  const mine = s.players[idx].hand;
  s.players[idx].hand = s.players[t].hand;
  s.players[t].hand = mine;
  s.pendingSwap = null;
  s.phase = "AWAITING_ACTION";
  s.current = seatAfter(s, idx);
  events.push({ type: "HANDS_SWAPPED", playerId: s.players[ps.player].id, withId: s.players[t].id });
}

function drawForTurn(s: GameState, idx: number, rng: Rng, events: GameEvent[]) {
  if (s.phase !== "AWAITING_ACTION") reject("WRONG_PHASE", "You cannot draw now.");
  requireTurn(s, idx);
  if (isNoMercy(s)) {
    const hand = s.players[idx].hand;
    if (hand.some((c) => canPlayOn(c, top(s), s.activeColor))) reject("INVALID_ACTION", "You have a card you can play, so you must play it.");
    beginTurnAction(s);
    s.unoPreDeclared = null;
    // Official rule: draw until a card you can play turns up, then play that card.
    let playable: Card | null = null;
    for (let guard = 0; guard < 200; guard++) {
      const [card] = drawCards(s, idx, 1, "turn", rng, events);
      if (!card) break;
      if (canPlayOn(card, top(s), s.activeColor)) {
        playable = card;
        break;
      }
    }
    if (playable) {
      s.drawnCardId = playable.id;
      s.phase = "AWAITING_DRAWN_CARD_DECISION";
    } else {
      s.current = seatAfter(s, idx);
    }
    return;
  }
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
  if (isNoMercy(s)) reject("INVALID_ACTION", "You must play the card you drew.");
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
    case "AWAITING_ACTION": {
      // No Mercy forbids drawing when a card can be played, so the clock plays it for them.
      const forced = isNoMercy(s) ? s.players[idx].hand.find((c) => canPlayOn(c, top(s), s.activeColor)) : undefined;
      if (forced)
        return playCard(
          s,
          idx,
          { type: "PLAY_CARD", cardId: forced.id, chosenColor: forced.color === null ? fallbackColor(s.players[idx].hand) : undefined },
          rng,
          events,
        );
      drawForTurn(s, idx, rng, events);
      // drawForTurn mutates s.phase; TypeScript's narrowing does not see that.
      if ((s.phase as GameState["phase"]) === "AWAITING_DRAWN_CARD_DECISION") timeoutFor(s, idx, rng, events);
      return;
    }
    case "AWAITING_DRAWN_CARD_DECISION": {
      if (isNoMercy(s)) {
        const drawn = s.players[idx].hand.find((c) => c.id === s.drawnCardId);
        if (drawn) return playCard(s, idx, { type: "PLAY_CARD", cardId: drawn.id, chosenColor: drawn.color === null ? fallbackColor(s.players[idx].hand) : undefined }, rng, events);
      }
      return passDrawn(s, idx, events);
    }
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return resolveDrawFour(s, idx, false, rng, events);
    case "AWAITING_DRAW_STACK":
      return acceptStack(s, idx, rng, events);
    case "AWAITING_SWAP_TARGET": {
      const target = s.players.find((p, i) => i !== idx && p.status === "active");
      if (target) return chooseSwapTarget(s, idx, target.id, events);
      s.pendingSwap = null;
      s.phase = "AWAITING_ACTION";
      s.current = seatAfter(s, idx);
      return;
    }
    case "AWAITING_ROULETTE_COLOR":
      return resolveRoulette(s, idx, fallbackColor(s.players[idx].hand), rng, events);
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
  if (s.pendingDraw?.target === idx || s.pendingDraw?.by === idx) {
    s.pendingDraw = null;
    s.phase = "AWAITING_ACTION";
    s.current = seatAfter(s, idx);
  }
  if (s.pendingSwap?.player === idx) {
    s.pendingSwap = null;
    s.phase = "AWAITING_ACTION";
    s.current = seatAfter(s, idx);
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
    s.pendingDraw = null;
    s.pendingSwap = null;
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
        case "PLAY_STACK":
          playStack(s, idx, action.cardId, action.chosenColor, events);
          break;
        case "ACCEPT_STACK":
          acceptStack(s, idx, rng, events);
          break;
        case "CHOOSE_SWAP_TARGET":
          chooseSwapTarget(s, idx, action.targetId, events);
          break;
        case "CHOOSE_ROULETTE_COLOR":
          if (s.phase !== "AWAITING_ROULETTE_COLOR") reject("WRONG_PHASE", "There is no colour to choose.");
          requireTurn(s, idx);
          resolveRoulette(s, idx, action.color, rng, events);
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
    if (s.mode === "no-mercy" && s.phase !== "MATCH_FINISHED") resolveMercy(s, events);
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
    case "AWAITING_ROULETTE_COLOR":
      return [...out, ...COLORS.map((color) => ({ type: "CHOOSE_ROULETTE_COLOR" as const, color }))];
    case "AWAITING_DRAW_FOUR_RESPONSE":
      return [...out, { type: "ACCEPT_DRAW_FOUR" }, { type: "CHALLENGE_DRAW_FOUR" }];
    case "AWAITING_DRAW_STACK": {
      const pd = s.pendingDraw!;
      const stackable = hand.filter((c) => (drawValue(c) ?? 0) >= pd.value);
      const actions: GameAction[] = [...out, { type: "ACCEPT_STACK" }];
      for (const c of stackable) {
        if (c.color === null) for (const chosenColor of COLORS) actions.push({ type: "PLAY_STACK", cardId: c.id, chosenColor });
        else actions.push({ type: "PLAY_STACK", cardId: c.id });
      }
      return actions;
    }
    case "AWAITING_SWAP_TARGET":
      return [...out, ...s.players.filter((p, i) => i !== idx && p.status === "active").map((p) => ({ type: "CHOOSE_SWAP_TARGET" as const, targetId: p.id }))];
    case "AWAITING_DRAWN_CARD_DECISION": {
      const drawn = hand.find((c) => c.id === s.drawnCardId)!;
      return [...out, ...playOptions(drawn, hand.length)];
    }
    case "AWAITING_ACTION": {
      if (hand.length === 2 && s.unoPreDeclared !== idx) out.push({ type: "DECLARE_UNO" });
      const playable = hand.filter((c) => canPlayOn(c, top(s), s.activeColor));
      for (const c of playable) out.push(...playOptions(c, hand.length));
      if (s.mode === "no-mercy" && playable.length > 0) return out;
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
  const deckSize = s.mode === "no-mercy" ? NO_MERCY_DECK_SIZE : DECK_SIZE;
  const ids = [...s.drawPile, ...s.discardPile, ...(s.setAside ?? []), ...s.players.flatMap((p) => p.hand)].map((c) => c.id);
  if (ids.length !== deckSize) throw new Error(`card count ${ids.length} != ${deckSize}`);
  if (new Set(ids).size !== deckSize) throw new Error("a card exists in two places");
  if (s.discardPile.length === 0) throw new Error("empty discard pile");
  if (s.players.some((p) => p.score < 0)) throw new Error("negative score");
  if (s.current < 0 || s.current >= s.players.length) throw new Error("current player out of range");
  if (s.players.some((p) => p.status === "eliminated" && p.hand.length > 0)) throw new Error("eliminated player still holds cards");
  const live = s.phase !== "ROUND_FINISHED" && s.phase !== "MATCH_FINISHED" && s.phase !== "ABANDONED";
  if (live && s.players[s.current].status !== "active") throw new Error("current player is not active");
  if (s.phase === "AWAITING_DRAWN_CARD_DECISION" && !s.players[s.current].hand.some((c) => c.id === s.drawnCardId))
    throw new Error("drawn card missing");
  if (s.phase === "AWAITING_WILD_COLOR" && !s.pendingWild) throw new Error("wild phase without pending wild");
  if (s.phase === "AWAITING_DRAW_FOUR_RESPONSE" && !s.pendingDrawFour) throw new Error("draw-four phase without pending");
  if (s.phase === "AWAITING_DRAW_STACK" && !s.pendingDraw) throw new Error("stack phase without pending draw");
  if (s.phase === "AWAITING_SWAP_TARGET" && !s.pendingSwap) throw new Error("swap phase without pending swap");
  if (
    live &&
    s.phase !== "CHOOSING_INITIAL_COLOR" &&
    s.phase !== "AWAITING_WILD_COLOR" &&
    s.phase !== "AWAITING_ROULETTE_COLOR" &&
    !s.activeColor
  )
    throw new Error("no active colour");
}
