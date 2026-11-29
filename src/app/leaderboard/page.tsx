import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page } from "@/components/layout/Page";
import { LeaderboardTable } from "./LeaderboardTable";

export const metadata: Metadata = pageMetadata({ title: "UNO leaderboard", description: "The top online UNO players on We Play UNO, ranked by matches won, then win rate and points. Bot games never count.", path: "/leaderboard" });

export default function LeaderboardPage() {
  return (
    <Page
      title="Leaderboard"
      lead="Online matches only. Ranked by matches won, then win rate, then total points, then the earlier account. Bot games never count."
      width="max-w-[880px]"
    >
      <LeaderboardTable />
    </Page>
  );
}
