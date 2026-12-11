import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page } from "@/components/layout/Page";
import { QuickPlay } from "./QuickPlay";

export const metadata: Metadata = pageMetadata({ title: "Quick Play: UNO online with real players", description: "Get matched with real players for a 2 to 6 player game of Classic UNO or UNO Show 'em No Mercy. Play as a guest in seconds, no sign-up required.", path: "/play/online" });

export default function OnlinePage() {
  return (
    <Page title="Quick Play" lead="Matched with real players who picked the same rules and table size: Classic to 500, or No Mercy to 1000." width="max-w-[760px]">
      <QuickPlay />
    </Page>
  );
}
