import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LocalGameClient } from "./LocalGameClient";

export const metadata: Metadata = pageMetadata({ title: "Game vs bots", description: "Your UNO game against bots on We Play UNO.", path: "/game/local", noindex: true });

export default function LocalGamePage() {
  return <LocalGameClient />;
}
