import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { LeaderboardTable } from "./LeaderboardTable";

export const metadata: Metadata = { title: "Leaderboard" };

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
