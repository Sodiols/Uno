import type { Metadata } from "next";
import { OnlineGameScreen } from "./OnlineGameScreen";

export const metadata: Metadata = { title: "Online match", description: "An online UNO match on We Play UNO.", robots: { index: false, follow: false } };

export default async function OnlineGamePage({ params }: PageProps<"/game/[id]">) {
  const { id } = await params;
  return <OnlineGameScreen gameId={id} />;
}
