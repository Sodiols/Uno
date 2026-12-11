export type CardColor = "red" | "yellow" | "green" | "blue";
export type NumberValue = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
export type ActionValue = "skip" | "reverse" | "draw-two";
/** No Mercy only: a coloured Draw Four, and the two special coloured actions. */
export type NoMercyActionValue = "draw-four" | "skip-everyone" | "discard-all";
export type WildValue =
  | "wild"
  | "wild-draw-four"
  | "wild-reverse-draw-four"
  | "wild-color-roulette"
  | "wild-draw-six"
  | "wild-draw-ten";
export type CardValue = NumberValue | ActionValue | NoMercyActionValue | WildValue;

export interface ColoredCard {
  id: string;
  color: CardColor;
  value: NumberValue | ActionValue | NoMercyActionValue;
}
export interface WildCard {
  id: string;
  color: null;
  value: WildValue;
}
export type Card = ColoredCard | WildCard;

/** Classic UNO, or UNO Show 'em No Mercy. A match never mixes the two. */
export type GameMode = "classic" | "no-mercy";

export type Phase =
  | "CHOOSING_INITIAL_COLOR"
  | "AWAITING_ACTION"
  | "AWAITING_DRAWN_CARD_DECISION"
  | "AWAITING_WILD_COLOR"
  | "AWAITING_DRAW_FOUR_RESPONSE"
  /** No Mercy: the player hit by a draw card may stack a bigger one or take the pile. */
  | "AWAITING_DRAW_STACK"
  /** No Mercy: a 7 was played, so its player must pick who to swap hands with. */
  | "AWAITING_SWAP_TARGET"
  /** No Mercy: a Wild Color Roulette was played; the next player picks the colour. */
  | "AWAITING_ROULETTE_COLOR"
  | "ROUND_FINISHED"
  | "MATCH_FINISHED"
  | "ABANDONED";

export type Direction = 1 | -1;

export type SeatStatus = "active" | "forfeited" | "eliminated";

export interface PlayerState {
  id: string;
  name: string;
  hand: Card[];
  score: number;
  /** "forfeited" players keep their seat for history but take no further part; "eliminated" fell to the mercy rule. */
  status: SeatStatus;
  roundsWon: number;
}

export interface PendingDrawFour {
  offender: number;
  target: number;
  /** Hand of the offender immediately before the play. Server-only until challenged. */
  evidence: Card[];
  /** Colour that had to be matched when the card was played. */
  colorAtPlay: CardColor;
  legal: boolean;
}

/** No Mercy: an open draw penalty that the target may add to. */
export interface PendingDraw {
  /** Player who must answer the penalty now. */
  target: number;
  /** Cards the target draws if they take it. */
  amount: number;
  /** Value of the last draw card, the minimum the next one must match. */
  value: number;
  /** Player who played the last draw card. */
  by: number;
}

export interface RoundResult {
  round: number;
  winnerId: string;
  points: number;
  /** Points left in each opponent's hand. */
  handPoints: Record<string, number>;
}

export interface GameState {
  schema: 1;
  version: number;
  /** Missing on saves made before No Mercy existed; treat as "classic". */
  mode: GameMode;
  phase: Phase;
  round: number;
  targetScore: number;
  players: PlayerState[];
  drawPile: Card[];
  /** Last element is the top card. */
  discardPile: Card[];
  /** No Mercy: cards set aside when a player is knocked out; reshuffled back when the pile runs dry. */
  setAside: Card[];
  activeColor: CardColor | null;
  direction: Direction;
  current: number;
  dealer: number;
  /** Set while the current player decides about the card they just drew. */
  drawnCardId: string | null;
  /** Set while the player who played a wild must choose a colour. */
  pendingWild: { player: number; value: WildValue; evidence: Card[]; colorAtPlay: CardColor } | null;
  pendingDrawFour: PendingDrawFour | null;
  pendingDraw: PendingDraw | null;
  pendingSwap: { player: number } | null;
  /** The last player to go down to one card, open until the next player begins a turn. */
  unoWindow: { player: number; declared: boolean } | null;
  /** The current player pressed UNO before playing their second-to-last card. */
  unoPreDeclared: number | null;
  /** Shown only to the challenger, for one version after a challenge. */
  challengeReveal: { to: number; offender: number; cards: Card[]; colorAtPlay: CardColor } | null;
  roundResults: RoundResult[];
  winnerId: string | null;
}

export type GameAction =
  | { type: "PLAY_CARD"; cardId: string; chosenColor?: CardColor; declareUno?: boolean }
  | { type: "DRAW_CARD" }
  | { type: "PASS_DRAWN_CARD" }
  | { type: "CHOOSE_COLOR"; color: CardColor }
  | { type: "DECLARE_UNO" }
  | { type: "CATCH_UNO"; targetId: string }
  | { type: "ACCEPT_DRAW_FOUR" }
  | { type: "CHALLENGE_DRAW_FOUR" }
  | { type: "PLAY_STACK"; cardId: string; chosenColor?: CardColor; declareUno?: boolean }
  | { type: "ACCEPT_STACK" }
  | { type: "CHOOSE_SWAP_TARGET"; targetId: string }
  | { type: "CHOOSE_ROULETTE_COLOR"; color: CardColor }
  | { type: "HANDLE_TURN_TIMEOUT" }
  | { type: "START_NEXT_ROUND" }
  | { type: "LEAVE_GAME" };

/** The engine identifies who sent an action; "system" is the server's scheduler. */
export type Actor = { kind: "player"; id: string } | { kind: "system" };

/** A public event. `private` parts are delivered only to the named player. */
export type GameEvent =
  | { type: "ROUND_STARTED"; round: number; dealerId: string; topCard: Card }
  | { type: "CARD_PLAYED"; playerId: string; card: Card }
  | { type: "CARDS_DRAWN"; playerId: string; count: number; reason: DrawReason; private?: { to: string; cards: Card[] } }
  | { type: "DRAWN_CARD_KEPT"; playerId: string }
  | { type: "COLOR_CHOSEN"; playerId: string; color: CardColor }
  | { type: "TURN_SKIPPED"; playerId: string }
  | { type: "DIRECTION_CHANGED"; direction: Direction }
  | { type: "UNO_DECLARED"; playerId: string }
  | { type: "UNO_CAUGHT"; playerId: string; byId: string }
  | { type: "DRAW_FOUR_ACCEPTED"; playerId: string }
  | { type: "DRAW_FOUR_CHALLENGED"; challengerId: string; offenderId: string; success: boolean }
  | { type: "DRAW_STACK_PLAYED"; playerId: string; card: Card; amount: number }
  | { type: "DRAW_STACK_TAKEN"; playerId: string; amount: number }
  | { type: "HANDS_SWAPPED"; playerId: string; withId: string }
  | { type: "HANDS_PASSED" }
  | { type: "DISCARDS_MADE"; playerId: string; count: number }
  | { type: "PLAYER_ELIMINATED"; playerId: string }
  | { type: "ROULETTE_SPUN"; playerId: string; color: CardColor; count: number }
  | { type: "MERCIED"; playerId: string }
  | { type: "DECK_RESHUFFLED"; count: number }
  | { type: "TURN_TIMED_OUT"; playerId: string }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "ROUND_FINISHED"; result: RoundResult }
  | { type: "MATCH_FINISHED"; winnerId: string };

export type DrawReason =
  | "turn"
  | "draw-two"
  | "draw-four"
  | "challenge-failed"
  | "challenge-penalty"
  | "uno-penalty"
  | "deal"
  | "stack"
  | "roulette";

export type EngineErrorCode =
  | "MATCH_OVER"
  | "NOT_YOUR_TURN"
  | "WRONG_PHASE"
  | "CARD_NOT_IN_HAND"
  | "ILLEGAL_CARD"
  | "COLOR_REQUIRED"
  | "ONLY_DRAWN_CARD"
  | "NOT_A_PLAYER"
  | "NOTHING_TO_CATCH"
  | "CANNOT_DECLARE"
  | "SYSTEM_ONLY"
  | "INVALID_ACTION";

export type EngineResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: EngineErrorCode; message: string };

export type Rng = () => number;
