import type { Metadata } from "next";
import { LocalGameClient } from "./LocalGameClient";

export const metadata: Metadata = { title: "Game vs bots" };

export default function LocalGamePage() {
  return <LocalGameClient />;
}
