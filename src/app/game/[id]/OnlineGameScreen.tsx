"use client";
import { useRouter } from "next/navigation";
import { BoardSkeleton } from "@/components/game/BoardSkeleton";
import { GameBoard } from "@/components/game/GameBoard";
import { StateScreen } from "@/components/layout/StateScreen";
import { ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/config/env";
import { useAuth } from "@/features/authentication/useAuth";
import { useOnlineGame } from "@/features/multiplayer/useOnlineGame";

export function OnlineGameScreen({ gameId }: { gameId: string }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { snap, error, feed, busy, connection, act, ownerGive } = useOnlineGame(gameId, user?.id ?? null);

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
      onLeave={async () => {
        if (isPlayer && snap.status === "active" && snap.view.players.find((p) => p.id === snap.me?.playerId)?.status === "active") await act({ type: "LEAVE_GAME" });
        router.push("/");
      }}
      onPlayAgain={() => router.push(roomLink)}
      playAgainLabel="Rematch lobby"
    />
  );
}
