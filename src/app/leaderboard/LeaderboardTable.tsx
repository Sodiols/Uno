"use client";
import { useEffect, useState } from "react";
import { Panel } from "@/components/layout/Page";
import { StateScreen } from "@/components/layout/StateScreen";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { isSupabaseConfigured } from "@/config/env";
import { useAuth } from "@/features/authentication/useAuth";
import { getBrowserClient } from "@/lib/supabase/client";

interface Row {
  rank: number;
  user_id: string;
  display_name: string;
  avatar: string;
  matches_won: number;
  matches_played: number;
  win_rate: number | null;
  points: number;
}
const PAGE = 25;

export function LeaderboardTable() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase) return;
    void Promise.all([supabase.rpc("get_leaderboard", { p_limit: PAGE, p_offset: page * PAGE }), supabase.rpc("leaderboard_size")]).then(([r, n]) => {
      if (r.error) return setFailed(true);
      setRows((r.data ?? []) as Row[]);
      setTotal(Number(n.data ?? 0));
    });
  }, [page]);

  if (!isSupabaseConfigured()) return <StateScreen kind="not-configured" />;
  if (failed) return <p className="text-negative" role="alert">The leaderboard could not be loaded. Try again shortly.</p>;
  if (!rows) return <p className="text-muted" role="status">Loading rankings…</p>;
  if (rows.length === 0)
    return (
      <Panel>
        <h2 className="text-[16px] font-semibold">No ranked matches yet</h2>
        <p className="mt-1 text-[14px] text-muted">Finish an online match to put the first name on the board.</p>
        <ButtonLink href="/play/online" variant="primary" className="mt-4">
          Find a match
        </ButtonLink>
      </Panel>
    );
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <Panel>
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left text-[12px] text-muted">
            <th className="num w-12 pb-3 font-normal">Rank</th>
            <th className="pb-3 font-normal">Player</th>
            <th className="num pb-3 text-right font-normal">Wins</th>
            <th className="num hidden pb-3 text-right font-normal sm:table-cell">Played</th>
            <th className="num pb-3 text-right font-normal">Win rate</th>
            <th className="num hidden pb-3 text-right font-normal sm:table-cell">Points</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.user_id} className={`border-t border-line ${r.user_id === user?.id ? "bg-raised" : ""}`}>
              <td className="num py-3 text-muted">{r.rank}.</td>
              <td className="py-3">
                <span className="flex items-center gap-2.5">
                  <Avatar avatar={r.avatar} name={r.display_name} size={28} />
                  <span className="font-medium">{r.display_name}</span>
                  {r.user_id === user?.id ? <span className="text-muted">(you)</span> : null}
                </span>
              </td>
              <td className="num py-3 text-right font-semibold">{r.matches_won}</td>
              <td className="num hidden py-3 text-right sm:table-cell">{r.matches_played}</td>
              <td className="num py-3 text-right">{r.win_rate === null ? "–" : `${Math.round(r.win_rate * 100)}%`}</td>
              <td className="num hidden py-3 text-right sm:table-cell">{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5 flex items-center justify-between">
        <span className="num text-[13px] text-muted">
          {total} ranked {total === 1 ? "player" : "players"} · page {page + 1} of {pages}
        </span>
        <div className="flex gap-2">
          <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      </div>
    </Panel>
  );
}
