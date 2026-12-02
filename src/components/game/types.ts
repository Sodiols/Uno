import type { PrivateView, PublicView } from "@/lib/game/projections";
import type { OwnerFace, OwnerGiveMode } from "@/lib/game/owner";
import type { GameAction, GameEvent } from "@/lib/game/types";

/** Display facts about a seat that the engine does not know. */
export interface SeatMeta {
  avatar: string;
  isBot: boolean;
  botLevel?: string | null;
  /** null = unknown (local play). */
  connected: boolean | null;
  /** Epoch ms of the seat's last heartbeat, used for the forfeit countdown. */
  lastSeenAt?: number | null;
}

export interface BoardProps {
  mode: "local" | "online";
  view: PublicView;
  /** null for spectators. */
  me: PrivateView | null;
  seats: Record<string, SeatMeta>;
  onAction: (a: GameAction) => void;
  busy: boolean;
  /** Epoch ms of the server deadline for the current decision. */
  deadline: number | null;
  /** Epoch ms at which the round break ends and the next deal starts. */
  breakDeadline?: number | null;
  /** Latest accepted events (for sound, announcements, bursts), keyed by version. */
  feed: { version: number; events: GameEvent[] } | null;
  connection: "live" | "reconnecting" | "offline";
  /** Epoch ms at which a still-disconnected seat forfeits, for the reconnect countdown. */
  forfeitAt?: number | null;
  onLeave: () => void;
  onPlayAgain?: () => void;
  playAgainLabel?: string;
  /** Owner-only card editor, offered to the owner account. */
  onOwnerGive?: (face: OwnerFace, mode: OwnerGiveMode, cardId?: string) => void;
  /** Local play: pushes the turn clock forward while a choice dialog is open. */
  onTurnHold?: () => void;
}
