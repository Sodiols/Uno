"use client";
import { useRouter } from "next/navigation";
import { BoardSkeleton } from "@/components/game/BoardSkeleton";
import { GameBoard } from "@/components/game/GameBoard";
import { StateScreen } from "@/components/layout/StateScreen";
import { ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/config/env";
import { useAuth } from "@/features/authentication/useAuth";
import { useOnlineGame } from "@/features/multiplayer/useOnlineGame";
import { toast } from "@/components/ui/Toast";

export function OnlineGameScreen({ gameId }: { gameId: string }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { snap, error, feed, busy, connection, forfeitAt, act, ownerGive } = useOnlineGame(gameId, user?.id ?? null);

  if (!isSupabaseConfigured()) return <StateScreen kind="not-configured" />;
  if (!loading && !user) return <StateScreen kind="unauthorized" />;
  if (error === "not_found")
    return (
      <StateScreen kind="custom" title="This match is not available" text="It does not exist, or you are not a player or permitted spectator in it.">
        <ButtonLink href="/play" variant="primary">
          Find a game
        </ButtonLink>
      </StateScreen>
    );
  if (!snap) return <BoardSkeleton label={connection === "live" ? "Joining the table…" : "Reconnecting…"} />;

  const isPlayer = Boolean(snap.me);
  const mePlayer = snap.view.players.find((p) => p.id === snap.me?.playerId) ?? null;
  // A forfeited seat is out of this match for good, so the board is closed to it.
  if (mePlayer?.status === "forfeited")
    return (
      <StateScreen
        kind="custom"
        title="You forfeited this match"
        text="Your seat was given up and the match counts as a loss. You were removed from the room, so you cannot rejoin or watch this match — start a new one whenever you like."
      >
        <ButtonLink href="/play" variant="primary">
          Start a new match
        </ButtonLink>
        <ButtonLink href="/">Home</ButtonLink>
      </StateScreen>
    );
  const roomLink = `/room/${snap.roomId}`;
  return (
    <GameBoard
      mode="online"
      view={snap.view}
      me={snap.me}
      seats={snap.seats}
      onAction={(a) => void act(a)}
      onOwnerGive={(face, giveMode, cardId) => void ownerGive(face, giveMode, cardId)}
      busy={busy}
      deadline={snap.deadline}
      feed={feed}
      connection={connection}
      forfeitAt={forfeitAt}
      onLeave={async () => {
        if (isPlayer && snap.status === "active" && mePlayer?.status === "active") {
          await act({ type: "LEAVE_GAME" });
          toast("You forfeited. This match counts as a loss — start a new one any time.");
        }
        router.push("/play");
      }}
      onPlayAgain={() => router.push(roomLink)}
      playAgainLabel="Rematch lobby"
    />
  );
}
