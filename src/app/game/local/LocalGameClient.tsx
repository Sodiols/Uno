"use client";
import dynamic from "next/dynamic";
import { BoardSkeleton } from "@/components/game/BoardSkeleton";

/** Local games live in browser storage, so this screen renders on the client only. */
export const LocalGameClient = dynamic(() => import("./LocalGameScreen").then((m) => m.LocalGameScreen), {
  ssr: false,
  loading: () => <BoardSkeleton />,
});
