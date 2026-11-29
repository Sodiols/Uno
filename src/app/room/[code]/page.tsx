import type { Metadata } from "next";
import { Lobby } from "./Lobby";

export const metadata: Metadata = { title: "Room" };

export default async function RoomPage({ params }: PageProps<"/room/[code]">) {
  const { code } = await params;
  return <Lobby codeOrId={decodeURIComponent(code)} />;
}
