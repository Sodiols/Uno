"use client";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GuestGate } from "@/components/auth/GuestGate";
import { Panel } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { Segmented, Switch } from "@/components/ui/Choice";
import { FormError } from "@/components/ui/Field";
import { api, ApiError } from "@/features/multiplayer/api";
import type { BotLevel } from "@/lib/game/bots";
import type { GameMode } from "@/lib/game/types";

export function CreateRoomForm() {
  return (
    <GuestGate purpose="host a room">
      <Form />
    </GuestGate>
  );
}

function Form() {
  const router = useRouter();
  const [capacity, setCapacity] = useState(4);
  const [spectators, setSpectators] = useState(false);
  const [bots, setBots] = useState<BotLevel[]>([]);
  const [level, setLevel] = useState<BotLevel>("normal");
  const [mode, setMode] = useState<GameMode>("classic");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const full = bots.length + 1 >= capacity;

  return (
    <Panel>
      <form
        className="flex flex-col gap-7"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const res = await api<{ code: string }>("/api/rooms", { body: { capacity, allowSpectators: spectators, bots, mode } });
            router.push(`/room/${res.code}`);
          } catch (x) {
            if (x instanceof ApiError && x.code === "IN_ACTIVE_GAME" && x.extra.gameId) router.push(`/game/${x.extra.gameId}`);
            setErr(x instanceof Error ? x.message : "Could not create the room.");
            setBusy(false);
          }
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
              ? "The original 108-card rules, first to 500 points."
              : "The 168-card deck with stacking, the 25-card mercy rule and first to 1000 points. Guests play the rules of the room they join."}
          </p>
        </div>
        <Segmented
          label="Seats"
          value={capacity}
          onChange={(c) => {
            setCapacity(c);
            setBots((b) => b.slice(0, c - 1));
          }}
          options={[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: String(n) }))}
        />
        <div>
          <Segmented label="Bots" value={level} onChange={setLevel} options={[{ value: "easy", label: "Easy" }, { value: "normal", label: "Normal" }, { value: "hard", label: "Hard" }]} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => setBots([...bots, level])} disabled={full}>
              Add {level} bot
            </Button>
            {bots.map((b, i) => (
              <span key={i} className="inline-flex h-8 items-center gap-1 rounded-full bg-raised pl-3 pr-1 text-[13px]">
                {b} bot
                <button type="button" aria-label={`Remove ${b} bot ${i + 1}`} onClick={() => setBots(bots.filter((_, j) => j !== i))} className="grid size-6 place-items-center rounded-full hover:bg-raised-2">
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
          <p className="num mt-2 text-[13px] text-muted">
            {capacity - 1 - bots.length} {capacity - 1 - bots.length === 1 ? "seat" : "seats"} left for friends. You can change bots in the lobby too.
          </p>
        </div>
        <Switch label="Allow spectators" description="People with the code can watch once seats are full or the match has started. They never see hands." checked={spectators} onChange={setSpectators} />
        <FormError>{err}</FormError>
        <Button type="submit" variant="primary" size="lg" busy={busy} className="self-start">
          Create room
        </Button>
      </form>
    </Panel>
  );
}
