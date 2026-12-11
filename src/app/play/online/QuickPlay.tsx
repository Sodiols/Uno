"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuestGate } from "@/components/auth/GuestGate";
import { Panel } from "@/components/layout/Page";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Choice";
import { FormError } from "@/components/ui/Field";
import { api } from "@/features/multiplayer/api";
import type { GameMode } from "@/lib/game/types";

type Result = { status: "searching"; waiting: number; since?: string } | { status: "matched" | "in_game"; gameId: string };

export function QuickPlay() {
  return (
    <GuestGate purpose="find a match">
      <Search />
    </GuestGate>
  );
}

function Search() {
  const router = useRouter();
  const [count, setCount] = useState(2);
  const [mode, setMode] = useState<GameMode>("classic");
  const [searching, setSearching] = useState(false);
  const [since, setSince] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const active = useRef(false);

  const poll = useCallback(async () => {
    try {
      const r = await api<Result>("/api/matchmaking", { body: { count, mode } });
      if (!active.current) return;
      if (r.status === "searching") {
        setWaiting(r.waiting);
        if (r.since) setSince(Date.parse(r.since));
      } else {
        active.current = false;
        router.push(`/game/${r.gameId}`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Search failed.");
    }
  }, [count, mode, router]);

  useEffect(() => {
    if (!searching) return;
    active.current = true;
    const first = setTimeout(poll, 0);
    const p = setInterval(poll, 3000);
    const c = setInterval(() => setNow(Date.now()), 1000);
    const cancel = () => navigator.sendBeacon?.("/api/matchmaking/cancel");
    window.addEventListener("pagehide", cancel);
    return () => {
      active.current = false;
      clearTimeout(first);
      clearInterval(p);
      clearInterval(c);
      window.removeEventListener("pagehide", cancel);
    };
  }, [searching, poll]);

  const stop = async () => {
    setSearching(false);
    setSince(null);
    await api("/api/matchmaking", { method: "DELETE" }).catch(() => undefined);
  };
  const elapsed = since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  const mm = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <Panel>
      {!searching ? (
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(null);
            setSearching(true);
          }}
        >
          <div>
            <Segmented
              label="Rules"
              value={mode}
              onChange={setMode}
              options={[
                { value: "classic", label: "Classic" },
                { value: "no-mercy", label: "No Mercy" },
              ]}
            />
            <p className="mt-2 text-[14px] text-muted">
              {mode === "classic"
                ? "The original 108-card rules, first to 500."
                : "The 168-card deck: stacking, the 25-card mercy rule, swaps, passes and first to 1000."}
            </p>
            <p className="mt-3 text-[13px] text-muted">You are matched only with players who picked the same rules and table size.</p>
          </div>
          <Segmented label="Table size" value={count} onChange={setCount} options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n} players` }))} />
          <FormError>{err}</FormError>
          <Button type="submit" variant="primary" size="lg" className="self-start">
            Find match
          </Button>
        </form>
      ) : (
        <div role="status" aria-live="polite">
          <div className="flex items-center gap-3">
            <span className="size-3 animate-pulse rounded-full bg-white" aria-hidden />
            <h2 className="text-[18px] font-semibold">
              Looking for {count - 1} {count === 2 ? "opponent" : "opponents"} · {mode === "no-mercy" ? "No Mercy" : "Classic"}
            </h2>
          </div>
          <p className="num mt-2 text-muted">
            {mm} elapsed · {waiting} of {count} at this table size
          </p>
          {elapsed >= 30 ? (
            <p className="mt-4 max-w-[52ch] text-[14px]">
              Few people are searching right now. Keep waiting, switch rules, or play the same rules against bots now. Bots never replace real opponents here without your say.
            </p>
          ) : null}
          <FormError>{err}</FormError>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Button onClick={stop}>Cancel search</Button>
            {elapsed >= 30 ? (
              <ButtonLink href="/play/bots" variant="primary" onClick={() => void stop()}>
                Play bots instead
              </ButtonLink>
            ) : null}
          </div>
        </div>
      )}
    </Panel>
  );
}
