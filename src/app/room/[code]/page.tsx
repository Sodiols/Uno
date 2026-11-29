import type { Metadata } from "next";
import { Lobby } from "./Lobby";

export const metadata: Metadata = { title: "Game room", description: "A private UNO room on We Play UNO.", robots: { index: false, follow: false } };

export default async function RoomPage({ params }: PageProps<"/room/[code]">) {
  const { code } = await params;
  return <Lobby codeOrId={decodeURIComponent(code)} />;
}
