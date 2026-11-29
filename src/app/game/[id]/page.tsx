import type { Metadata } from "next";
import { OnlineGameScreen } from "./OnlineGameScreen";

export const metadata: Metadata = { title: "Online match" };

export default async function OnlineGamePage({ params }: PageProps<"/game/[id]">) {
  const { id } = await params;
  return <OnlineGameScreen gameId={id} />;
}
