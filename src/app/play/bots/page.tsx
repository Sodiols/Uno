import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { BotSetupClient } from "./BotSetupClient";

export const metadata: Metadata = { title: "Play vs bots" };

export default function BotsPage() {
  return (
    <Page title="Play vs bots" lead="Same Classic rules as online. Difficulty changes how bots think, never the rules. Works offline, no account needed." width="max-w-[760px]">
      <BotSetupClient />
    </Page>
  );
}
