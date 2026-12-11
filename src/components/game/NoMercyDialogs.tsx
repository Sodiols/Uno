"use client";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { cardName } from "@/lib/game/deck";
import type { PublicView } from "@/lib/game/projections";
import { drawValue } from "@/lib/game/rules";
import type { Card } from "@/lib/game/types";
import { CardFace } from "./CardFace";
import type { SeatMeta } from "./types";

/** No Mercy: answer a draw penalty with a bigger draw card, or take the whole pile. */
export function DrawStackDialog({
  open,
  amount,
  value,
  cards,
  onStack,
  onTake,
  busy,
}: {
  open: boolean;
  amount: number;
  value: number;
  cards: Card[];
  onStack: (card: Card) => void;
  onTake: () => void;
  busy: boolean;
}) {
  return (
    <Dialog
      open={open}
      dismissable={false}
      title={`The pile is +${amount}`}
      description={`Play a +${value} or higher draw card to pass the penalty on, or take all ${amount} cards.`}
    >
      {cards.length ? (
        <div className="flex flex-wrap gap-2">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onStack(c)}
              disabled={busy}
              aria-label={`Stack ${cardName(c)}`}
              className="rounded-[14px] p-1 transition-[transform,background-color] hover:bg-raised active:scale-[0.98]"
            >
              <CardFace card={c} width={62} lazy />
              <span className="num mt-1 block text-center text-[12px] text-muted">+{drawValue(c)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-muted">You hold no draw card big enough to stack.</p>
      )}
      <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onTake} disabled={busy}>
        Take {amount} {amount === 1 ? "card" : "cards"}
      </Button>
    </Dialog>
  );
}

/** No Mercy: the player who played a 7 must pick who to swap hands with. */
export function SwapTargetDialog({
  open,
  view,
  seats,
  meId,
  onPick,
  busy,
}: {
  open: boolean;
  view: PublicView;
  seats: Record<string, SeatMeta>;
  meId: string | null;
  onPick: (id: string) => void;
  busy: boolean;
}) {
  const others = view.players.filter((p) => p.id !== meId && p.status === "active");
  return (
    <Dialog open={open} dismissable={false} title="Swap hands" description="You played a 7. Pick the player whose hand you take.">
      <div className="grid gap-2">
        {others.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p.id)}
            disabled={busy}
            className="flex items-center gap-3 rounded-[14px] bg-raised px-3 py-2.5 text-left transition-colors hover:bg-raised-2"
          >
            <Avatar avatar={seats[p.id]?.avatar ?? "red-oval"} name={p.name} size={30} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{p.name}</span>
            <span className="num text-[13px] text-muted">
              {p.cardCount} {p.cardCount === 1 ? "card" : "cards"}
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
