"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { GameBoard } from "@/components/game/GameBoard";
import { BoardSkeleton } from "@/components/game/BoardSkeleton";
import { useLocalGame } from "@/features/single-player/useLocalGame";

export function LocalGameScreen() {
  const router = useRouter();
  const { loaded, save, view, me, feed, act, ownerGive, restart, deadline, breakDeadline, hold } = useLocalGame();
  useEffect(() => {
    if (loaded && !save) router.replace("/play/bots");
  }, [loaded, save, router]);
  if (!save || !view || !me) return <BoardSkeleton />;
  return (
    <GameBoard
      mode="local"
      view={view}
      me={me}
      seats={save.seats}
      onAction={act}
      onOwnerGive={ownerGive}
      busy={false}
      deadline={deadline}
      breakDeadline={breakDeadline}
      onTurnHold={hold}
      feed={feed}
      connection="live"
      onLeave={() => router.push("/")}
      onPlayAgain={() => restart()}
      playAgainLabel="New match"
    />
  );
}
