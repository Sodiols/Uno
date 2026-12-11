import type { CardColor, NumberValue, ActionValue } from "./types";

export const COLORS: readonly CardColor[] = ["red", "yellow", "green", "blue"];
export const NUMBER_VALUES: readonly NumberValue[] = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
export const ACTION_VALUES: readonly ActionValue[] = ["skip", "reverse", "draw-two"];
/** The 168-card No Mercy deck. */
export const NO_MERCY_DECK_SIZE = 168;
export const NO_MERCY_HAND_SIZE = 7;
/** Official mercy limit: a hand of this many cards knocks that player out. */
export const NO_MERCY_HAND_LIMIT = 25;
export const NO_MERCY_TARGET_SCORE = 1000;
/** Points for each player knocked out during a hand. */
export const NO_MERCY_KNOCKOUT_BONUS = 250;

export const DECK_SIZE = 108;
export const HAND_SIZE = 7;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const TARGET_SCORE = 500;
export const UNO_PENALTY = 2;
export const TURN_SECONDS = 20;
/** Seconds between rounds, before the next deal. */
export const ROUND_BREAK_SECONDS = 12;
/** Seconds of silence from a player before we stop treating them as present. */
export const PRESENCE_SECONDS = 30;
/** Seconds of silence from a player before the server forfeits their seat. */
export const DISCONNECT_GRACE_SECONDS = 45;

export const COLOR_LABEL: Record<CardColor, string> = { red: "Red", yellow: "Yellow", green: "Green", blue: "Blue" };
