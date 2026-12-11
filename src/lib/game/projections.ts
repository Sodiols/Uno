import { actorIndex } from "./engine";
import { canPlayOn, drawValue } from "./rules";
import type { Card, CardColor, Direction, GameEvent, GameMode, GameState, Phase, RoundResult } from "./types";

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  cardCount: number;
  score: number;
  roundsWon: number;
  status: "active" | "forfeited" | "eliminated";
  unoDeclared: boolean;
}

/** Everything any participant or spectator may see. Contains no hidden card. */
export interface PublicView {
  version: number;
  mode: GameMode;
  phase: Phase;
  round: number;
  targetScore: number;
  direction: Direction;
  activeColor: CardColor | null;
  topCard: Card;
  /** Recent discards, oldest first: public history for display and for bots. */
  recentDiscards: Card[];
  discardCount: number;
  drawCount: number;
  players: PublicPlayer[];
  currentPlayerId: string;
  actorId: string | null;
  dealerId: string;
  unoWindow: { playerId: string; declared: boolean } | null;
  drawFour: { offenderId: string; targetId: string } | null;
  /** No Mercy: an open draw penalty the target may stack onto. */
  drawStack: { targetId: string; amount: number; value: number } | null;
  /** No Mercy: the player who played a 7 must pick a hand to swap with. */
  swapTarget: { playerId: string } | null;
  roundResults: RoundResult[];
  winnerId: string | null;
}

/** What one player may see beyond the public view. */
export interface PrivateView {
  playerId: string;
  hand: Card[];
  drawnCardId: string | null;
  challengeReveal: { offenderId: string; cards: Card[]; colorAtPlay: CardColor } | null;
}

export function projectPublic(s: GameState): PublicView {
  const actor = actorIndex(s);
  const unoSeat = s.unoWindow?.declared ? s.unoWindow.player : s.unoPreDeclared;
  return {
    version: s.version,
    mode: s.mode ?? "classic",
    phase: s.phase,
    round: s.round,
    targetScore: s.targetScore,
    direction: s.direction,
    activeColor: s.activeColor,
    topCard: s.discardPile[s.discardPile.length - 1],
    recentDiscards: s.discardPile.slice(-24),
    discardCount: s.discardPile.length,
    drawCount: s.drawPile.length,
    players: s.players.map((p, seat) => ({
      id: p.id,
      name: p.name,
      seat,
      cardCount: p.hand.length,
      score: p.score,
      roundsWon: p.roundsWon,
      status: p.status,
      unoDeclared: unoSeat === seat,
    })),
    currentPlayerId: s.players[s.current].id,
    actorId: actor === null ? null : s.players[actor].id,
    dealerId: s.players[s.dealer].id,
    unoWindow: s.unoWindow ? { playerId: s.players[s.unoWindow.player].id, declared: s.unoWindow.declared } : null,
    drawFour: s.pendingDrawFour
      ? { offenderId: s.players[s.pendingDrawFour.offender].id, targetId: s.players[s.pendingDrawFour.target].id }
      : null,
    drawStack: s.pendingDraw
      ? { targetId: s.players[s.pendingDraw.target].id, amount: s.pendingDraw.amount, value: s.pendingDraw.value }
      : null,
    swapTarget: s.pendingSwap ? { playerId: s.players[s.pendingSwap.player].id } : null,
    roundResults: s.roundResults,
    winnerId: s.winnerId,
  };
}

export function projectPrivate(s: GameState, playerId: string): PrivateView | null {
  const idx = s.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return null;
  const reveal = s.challengeReveal && s.challengeReveal.to === idx ? s.challengeReveal : null;
  return {
    playerId,
    hand: s.players[idx].hand,
    drawnCardId: s.current === idx ? s.drawnCardId : null,
    challengeReveal: reveal
      ? { offenderId: s.players[reveal.offender].id, cards: reveal.cards, colorAtPlay: reveal.colorAtPlay }
      : null,
  };
}

/** Strips private payloads not addressed to `viewerId` (null = spectator). */
export function projectEvents(events: GameEvent[], viewerId: string | null): GameEvent[] {
  return events.map((e) => {
    if (e.type !== "CARDS_DRAWN" || !e.private) return e;
    if (e.private.to === viewerId) return e;
    const { private: _hidden, ...rest } = e;
    void _hidden;
    return rest;
  });
}

/** Ids of cards the viewer may play right now. Wild Draw Four is never blocked: bluffing is legal. */
export function playableIds(view: PublicView, me: PrivateView): Set<string> {
  if (view.actorId !== me.playerId) return new Set();
  if (view.phase === "AWAITING_DRAWN_CARD_DECISION") return new Set(me.drawnCardId ? [me.drawnCardId] : []);
  if (view.phase !== "AWAITING_ACTION") return new Set();
  return new Set(me.hand.filter((c) => canPlayOn(c, view.topCard, view.activeColor)).map((c) => c.id));
}

/** No Mercy: cards that can answer an open draw penalty. */
export function stackableIds(view: PublicView, me: PrivateView): Set<string> {
  const stack = view.drawStack;
  if (!stack || stack.targetId !== me.playerId) return new Set();
  return new Set(me.hand.filter((c) => (drawValue(c) ?? 0) >= stack.value).map((c) => c.id));
}
