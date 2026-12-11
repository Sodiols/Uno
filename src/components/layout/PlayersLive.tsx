"use client";
import { useEffect, useState } from "react";

interface Counts {
  players: number;
  registered: number;
  online: number;
  playing: number;
  tables: number;
}

const ZERO: Counts = { players: 0, registered: 0, online: 0, playing: 0, tables: 0 };

const cardClass = "rounded-[var(--radius-panel)] bg-surface p-5 md:p-6";

/** Home page section: numbers only, no player names or avatars. It keeps counting on its own. */
export function PlayersLive() {
  const [counts, setCounts] = useState<Counts>(ZERO);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const res = await fetch("/api/live", { cache: "no-store" });
        const data = (await res.json()) as Partial<Counts>;
        if (!stopped) setCounts({ ...ZERO, ...data });
      } catch {
        // Keep the last numbers on screen and try again.
      }
      if (!stopped) timer = setTimeout(load, 20_000);
    };
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <section aria-labelledby="players-live-h" className="safe-x mx-auto max-w-[1180px] pb-14">
      <h2 id="players-live-h" className="font-display text-[24px] font-bold tracking-[-0.02em] md:text-[28px]">
        Who is here
      </h2>
      <p className="mt-1 max-w-[56ch] text-[14px] text-muted">Live from the server. Counts refresh every few seconds while this page is open.</p>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <div className={cardClass}>
          <h3 className="text-[13px] text-muted">Players</h3>
          <p className="num mt-1 font-display text-[34px] font-extrabold leading-none">{counts.players}</p>
          <p className="mt-2 text-[13px] text-muted">
            {counts.registered} registered · {Math.max(0, counts.players - counts.registered)} guests
          </p>
        </div>
        <div className={cardClass}>
          <h3 className="flex items-center gap-2 text-[13px] text-muted">
            Online now
            <span className="size-2 rounded-full bg-positive" aria-hidden />
          </h3>
          <p className="num mt-1 font-display text-[34px] font-extrabold leading-none">{counts.online}</p>
          <p className="mt-2 text-[13px] text-muted">A heartbeat from a room, match or search in the last 2 minutes</p>
        </div>
        <div className={cardClass}>
          <h3 className="flex items-center gap-2 text-[13px] text-muted">
            Playing now
            <span className="size-2 rounded-full bg-uno-red" aria-hidden />
          </h3>
          <p className="num mt-1 font-display text-[34px] font-extrabold leading-none">{counts.playing}</p>
          <p className="mt-2 text-[13px] text-muted">
            in {counts.tables} live {counts.tables === 1 ? "match" : "matches"}
          </p>
        </div>
      </div>
    </section>
  );
}
