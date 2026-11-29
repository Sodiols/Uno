import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { QuickPlay } from "./QuickPlay";

export const metadata: Metadata = { title: "Quick Play" };

export default function OnlinePage() {
  return (
    <Page title="Quick Play" lead="Matched with real players looking for the same table size. Classic rules, first to 500." width="max-w-[760px]">
      <QuickPlay />
    </Page>
  );
}
