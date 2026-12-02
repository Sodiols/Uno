"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { cardName } from "@/lib/game/deck";
import { ACTION_VALUES, COLORS, COLOR_LABEL, NUMBER_VALUES } from "@/lib/game/constants";
import type { OwnerFace } from "@/lib/game/owner";
import { canPlayOn } from "@/lib/game/rules";
import type { Card, CardColor, CardValue } from "@/lib/game/types";
import { CardFace } from "./CardFace";

const SWATCH: Record<CardColor, string> = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };

const GROUPS: { color: CardColor | null; label: string; values: CardValue[] }[] = [
  ...COLORS.map((color) => ({ color, label: COLOR_LABEL[color], values: [...NUMBER_VALUES, ...ACTION_VALUES] as CardValue[] })),
  { color: null, label: "Wild", values: ["wild", "wild-draw-four"] },
];

/** Owner-only card picker for offline games: tap a face to hold it, then play it. */
export function OwnerCards({
  open,
  onOpenChange,
  top,
  activeColor,
  handCount,
  onGive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  top: Card;
  activeColor: CardColor | null;
  handCount: number;
  onGive: (face: OwnerFace, replace: boolean) => void;
}) {
  const [replace, setReplace] = useState(true);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title="For fun: pick your cards"
      description={`Your offline game only. You hold ${handCount} ${handCount === 1 ? "card" : "cards"} right now.`}
    >
      <div className="flex gap-2" role="group" aria-label="What tapping a card does">
        {[
          { value: true, label: "Replace my hand" },
          { value: false, label: "Add to my hand" },
        ].map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={replace === option.value}
            onClick={() => setReplace(option.value)}
            className={`h-10 flex-1 rounded-full text-[13px] font-semibold transition-colors ${
              replace === option.value ? "bg-[#c6f24e] text-black" : "bg-raised text-white/75 hover:bg-raised-2"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        {replace ? "Tap a card to hold only that card, then play it to win the round." : "Tap any card to add it to your hand."} Cards the pile accepts are ringed.
      </p>
      <div className="mt-4 space-y-4">
        {GROUPS.map((group) => (
          <div key={group.label}>
            <p className="mb-2 flex items-center gap-2 text-[12px] uppercase tracking-wide text-faint">
              <span className="size-2.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: group.color ? SWATCH[group.color] : "#8a8a8a" }} aria-hidden />
              {group.label}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.values.map((value) => {
                const face = { color: group.color, value };
                const plays = canPlayOn({ id: "picker", ...face } as Card, top, activeColor);
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => onGive(face, replace)}
                    title={cardName(face)}
                    aria-label={`${replace ? "Hold only" : "Add"} ${cardName(face)}`}
                    className={`rounded-[10px] transition-transform hover:-translate-y-0.5 active:scale-95 ${plays ? "ring-2 ring-[#c6f24e]" : ""}`}
                  >
                    <CardFace card={face} width={52} decorative />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Button className="mt-5 w-full" onClick={() => onOpenChange(false)}>
        Close
      </Button>
    </Dialog>
  );
}
