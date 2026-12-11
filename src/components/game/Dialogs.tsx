"use client";
import { Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { COLOR_LABEL, COLORS } from "@/lib/game/constants";
import type { PrivateView, PublicView } from "@/lib/game/projections";
import { isDrawFourLegal } from "@/lib/game/rules";
import type { CardColor } from "@/lib/game/types";
import { CardFace } from "./CardFace";
import type { SeatMeta } from "./types";

const SWATCH: Record<CardColor, string> = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };

/** Colour choice with words and colour, never colour alone. */
export function ColorPicker({ open, onPick, counts, onCancel }: { open: boolean; onPick: (c: CardColor) => void; counts: Record<CardColor, number>; onCancel?: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel?.()} dismissable={Boolean(onCancel)} title="Choose the next colour" description="Players must match this colour, or play a wild.">
      <div className="grid grid-cols-2 gap-2.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onPick(c)}
            className="flex h-20 items-center gap-3 rounded-[16px] bg-raised px-4 text-left transition-[transform,background-color] hover:bg-raised-2 active:scale-[0.98]"
          >
            <span className="size-9 shrink-0 rounded-full" style={{ background: SWATCH[c] }} aria-hidden />
            <span className="flex flex-col">
              <span className="text-[17px] font-semibold">{COLOR_LABEL[c]}</span>
              <span className="num text-[13px] text-muted">
                {counts[c]} in hand
              </span>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function ChallengeDialog({ open, offender, onAccept, onChallenge, busy }: { open: boolean; offender: string; onAccept: () => void; onChallenge: () => void; busy: boolean }) {
  return (
    <Dialog open={open} dismissable={false} title={`${offender} played Wild Draw Four`} description="It is only legal if they held no card of the colour that was in play. You decide whether to challenge.">
      <dl className="grid gap-2 text-[14px]">
        {[
          ["Accept", "You draw 4 cards and lose your turn."],
          ["Challenge, and they bluffed", `${offender} draws 4 instead, and you take your turn.`],
          ["Challenge, and it was legal", "You draw 6 cards and lose your turn."],
        ].map(([k, v]) => (
          <div key={k} className="rounded-[14px] bg-raised px-4 py-3">
            <dt className="font-semibold">{k}</dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex gap-2.5">
        <Button variant="secondary" size="lg" className="flex-1" onClick={onAccept} disabled={busy}>
          Accept, draw 4
        </Button>
        <Button variant="primary" size="lg" className="flex-1" onClick={onChallenge} disabled={busy}>
          Challenge
        </Button>
      </div>
    </Dialog>
  );
}

/** Shown only to the challenger: the offender's hand when the card was played. */
export function RevealDialog({ reveal, offender, onClose }: { reveal: PrivateView["challengeReveal"]; offender: string; onClose: () => void }) {
  const guilty = reveal ? !isDrawFourLegal(reveal.cards, reveal.colorAtPlay) : false;
  return (
    <Dialog
      open={Boolean(reveal)}
      onOpenChange={(o) => !o && onClose()}
      title={guilty ? "Challenge won" : "Challenge lost"}
      description={reveal ? `${offender}'s hand when they played it. The colour in play was ${COLOR_LABEL[reveal.colorAtPlay]}. Only you can see this.` : undefined}
      wide
    >
      <div className="flex flex-wrap gap-1.5">
        {reveal?.cards.map((c) => (
          <CardFace key={c.id} card={c} width={52} lazy className={c.color === reveal.colorAtPlay ? "" : "opacity-60"} />
        ))}
        {reveal && reveal.cards.length === 0 ? <p className="text-muted">They held no other cards.</p> : null}
      </div>
      <Button variant="primary" className="mt-5" onClick={onClose}>
        Continue
      </Button>
    </Dialog>
  );
}

function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

export function RoundDialog({
  view,
  seats,
  meId,
  onNext,
  deadline,
  busy,
}: {
  view: PublicView;
  seats: Record<string, SeatMeta>;
  meId: string | null;
  onNext: (() => void) | null;
  deadline: number | null;
  busy: boolean;
}) {
  const result = view.roundResults.at(-1);
  const left = useCountdown(view.phase === "ROUND_FINISHED" ? deadline : null);
  if (!result) return null;
  const winner = view.players.find((p) => p.id === result.winnerId)!;
  const ranked = view.players.slice().sort((a, b) => b.score - a.score);
  return (
    <Dialog open={view.phase === "ROUND_FINISHED"} dismissable={false} title={`${winner.id === meId ? "You win" : `${winner.name} wins`} round ${result.round}`} description={`+${result.points} points from the cards left in other hands.`}>
      <ScoreTable view={view} seats={seats} rows={ranked} handPoints={result.handPoints} />
      {onNext ? (
        <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onNext} busy={busy}>
          Deal round {view.round + 1}
          {left !== null ? <span className="num text-black/60">· {left}s</span> : null}
        </Button>
      ) : null}
    </Dialog>
  );
}

export function ScoreTable({ view, seats, rows, handPoints }: { view: PublicView; seats: Record<string, SeatMeta>; rows: PublicView["players"]; handPoints?: Record<string, number> }) {
  return (
    <table className="w-full text-[14px]">
      <thead>
        <tr className="text-left text-[12px] text-muted">
          <th className="pb-2 font-normal">Player</th>
          {handPoints ? <th className="num pb-2 text-right font-normal">This round</th> : null}
          <th className="num pb-2 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id} className="border-t border-line">
            <td className="py-2.5">
              <span className="flex items-center gap-2.5">
                <Avatar avatar={seats[p.id]?.avatar ?? "red-oval"} name={p.name} size={26} />
                <span className={p.status !== "active" ? "text-faint line-through" : ""}>{p.name}</span>
                {p.status === "eliminated" ? <span className="rounded-full bg-raised px-1.5 text-[11px] text-[#ff9a9a]">Out</span> : null}
                {view.winnerId === p.id ? <Trophy size={14} className="text-[#F5D523]" aria-label="Match winner" /> : null}
              </span>
            </td>
            {handPoints ? <td className="num py-2.5 text-right text-muted">{handPoints[p.id] !== undefined ? `${handPoints[p.id]} left` : "Won"}</td> : null}
            <td className="num py-2.5 text-right font-semibold">{p.score}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MatchDialog({ view, seats, meId, onPlayAgain, playAgainLabel, onLeave }: { view: PublicView; seats: Record<string, SeatMeta>; meId: string | null; onPlayAgain?: () => void; playAgainLabel?: string; onLeave: () => void }) {
  const winner = view.players.find((p) => p.id === view.winnerId);
  const ranked = view.players.slice().sort((a, b) => b.score - a.score);
  const rounds = view.roundResults.length;
  return (
    <Dialog
      open={view.phase === "MATCH_FINISHED" || view.phase === "ABANDONED"}
      dismissable={false}
      title={view.phase === "ABANDONED" ? "Match abandoned" : winner?.id === meId ? "You won the match" : `${winner?.name ?? "Someone"} won the match`}
      description={view.phase === "ABANDONED" ? "Everyone left, so this match does not count." : `First to ${view.targetScore} points, after ${rounds} ${rounds === 1 ? "round" : "rounds"}.`}
    >
      <ScoreTable view={view} seats={seats} rows={ranked} />
      <div className="mt-5 flex gap-2.5">
        <Button variant="secondary" size="lg" className="flex-1" onClick={onLeave}>
          Home
        </Button>
        {onPlayAgain ? (
          <Button variant="primary" size="lg" className="flex-1" onClick={onPlayAgain}>
            {playAgainLabel ?? "Play again"}
          </Button>
        ) : null}
      </div>
    </Dialog>
  );
}
