import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page } from "@/components/layout/Page";
import { BotSetupClient } from "./BotSetupClient";

export const metadata: Metadata = pageMetadata({ title: "Play UNO against bots", description: "Play UNO offline against 1 to 9 bots on easy, normal or hard. No account needed, and your game is saved if you close the tab.", path: "/play/bots" });

export default function BotsPage() {
  return (
    <Page
      title="Play vs bots"
      lead="Classic UNO, or the full UNO Show 'em No Mercy deck. Difficulty changes how bots think, never the rules. Works offline, no account needed."
      width="max-w-[760px]"
    >
      <BotSetupClient />
    </Page>
  );
}
