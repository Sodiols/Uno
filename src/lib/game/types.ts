export type CardColor = "red" | "yellow" | "green" | "blue";
export type NumberValue = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
export type ActionValue = "skip" | "reverse" | "draw-two";
export type WildValue = "wild" | "wild-draw-four";
export type CardValue = NumberValue | ActionValue | WildValue;

export interface ColoredCard {
  id: string;
  color: CardColor;
  value: NumberValue | ActionValue;
}
export interface WildCard {
  id: string;
  color: null;
  value: WildValue;
}
export type Card = ColoredCard | WildCard;

export type Phase =
  | "CHOOSING_INITIAL_COLOR"
  | "AWAITING_ACTION"
  | "AWAITING_DRAWN_CARD_DECISION"
  | "AWAITING_WILD_COLOR"
  | "AWAITING_DRAW_FOUR_RESPONSE"
  | "ROUND_FINISHED"
  | "MATCH_FINISHED"
  | "ABANDONED";

export type Direction = 1 | -1;

export interface PlayerState {
  id: string;
  name: string;
  hand: Card[];
  score: number;
  /** "forfeited" players keep their seat for history but take no further part. */
  status: "active" | "forfeited";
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
  phase: Phase;
  round: number;
  targetScore: number;
  players: PlayerState[];
  drawPile: Card[];
  /** Last element is the top card. */
  discardPile: Card[];
  activeColor: CardColor | null;
  direction: Direction;
  current: number;
  dealer: number;
  /** Set while the current player decides about the card they just drew. */
  drawnCardId: string | null;
  /** Set while the player who played a wild must choose a colour. */
  pendingWild: { player: number; value: WildValue; evidence: Card[]; colorAtPlay: CardColor } | null;
  pendingDrawFour: PendingDrawFour | null;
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
  | { type: "DECK_RESHUFFLED"; count: number }
  | { type: "TURN_TIMED_OUT"; playerId: string }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "ROUND_FINISHED"; result: RoundResult }
  | { type: "MATCH_FINISHED"; winnerId: string };

export type DrawReason = "turn" | "draw-two" | "draw-four" | "challenge-failed" | "challenge-penalty" | "uno-penalty" | "deal";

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
