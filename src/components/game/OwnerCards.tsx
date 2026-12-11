"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ACTION_VALUES, COLORS, COLOR_LABEL, NUMBER_VALUES } from "@/lib/game/constants";
import { cardName } from "@/lib/game/deck";
import type { OwnerFace, OwnerGiveMode } from "@/lib/game/owner";
import { canPlayOn } from "@/lib/game/rules";
import type { Card, CardColor, CardValue } from "@/lib/game/types";
import { CardFace } from "./CardFace";

const SWATCH: Record<CardColor, string> = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };

const GROUPS: { color: CardColor | null; label: string; values: CardValue[] }[] = [
  ...COLORS.map((color) => ({
    color,
    label: COLOR_LABEL[color],
    values: [...NUMBER_VALUES, ...ACTION_VALUES, "draw-four", "skip-everyone", "discard-all"] as CardValue[],
  })),
  { color: null, label: "Wild", values: ["wild", "wild-draw-four", "wild-reverse-draw-four", "wild-color-roulette", "wild-draw-six", "wild-draw-ten"] },
];

const MODES: { value: OwnerGiveMode; label: string }[] = [
  { value: "swap", label: "Swap one card" },
  { value: "replace-hand", label: "Replace my hand" },
  { value: "add", label: "Add to my hand" },
];

/** Owner-only card picker: swap one card, replace the hand, or add a card — then play it. */
export function OwnerCards({
  open,
  onOpenChange,
  top,
  activeColor,
  hand,
  online = false,
  onGive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  top: Card;
  activeColor: CardColor | null;
  hand: Card[];
  online?: boolean;
  onGive: (face: OwnerFace, mode: OwnerGiveMode, cardId?: string) => void;
}) {
  const [mode, setMode] = useState<OwnerGiveMode>("swap");
  const [cardId, setCardId] = useState<string | null>(null);

  // A server refresh or a played card can remove the selection: derive it, never trust the id alone.
  const chosen = cardId ? hand.find((c) => c.id === cardId) : undefined;
  const close = (next: boolean) => {
    if (!next) {
      setCardId(null);
      setMode("swap");
    }
    onOpenChange(next);
  };
  const swapping = mode === "swap";
  const ready = !swapping || Boolean(chosen);

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      wide
      title="For fun: pick your cards"
      description={
        online
          ? `Your own seat only — the server checks your account before each change. You hold ${hand.length} ${hand.length === 1 ? "card" : "cards"} right now.`
          : `Your offline game only. You hold ${hand.length} ${hand.length === 1 ? "card" : "cards"} right now.`
      }
    >
      <div className="flex gap-2" role="group" aria-label="What tapping a card does">
        {MODES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={mode === option.value}
            onClick={() => setMode(option.value)}
            className={`h-10 flex-1 rounded-full px-2 text-[13px] font-semibold transition-colors ${
              mode === option.value ? "bg-[#c6f24e] text-black" : "bg-raised text-white/75 hover:bg-raised-2"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {swapping ? (
        <div className="mt-4">
          <p className="mb-2 text-[12px] uppercase tracking-wide text-faint">
            {hand.length ? "Tap the card you want to replace" : "Your hand is empty"}
          </p>
          {hand.length ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {hand.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    aria-pressed={card.id === cardId}
                    aria-label={`Replace ${cardName(card)}`}
                    onClick={() => setCardId(card.id === cardId ? null : card.id)}
                    className={`rounded-[10px] transition-transform hover:-translate-y-0.5 active:scale-95 ${
                      card.id === cardId ? "ring-2 ring-[#c6f24e]" : ""
                    }`}
                  >
                    <CardFace card={card} width={52} decorative lazy />
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[13px] text-muted">
                {chosen ? (
                  <>
                    Replacing <span className="text-white">{cardName(chosen)}</span> — tap the card below to swap it in.
                  </>
                ) : (
                  "No card selected yet."
                )}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted">Nothing to replace. Use “Replace my hand” or “Add to my hand”.</p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-muted">
          {mode === "replace-hand"
            ? "Tap a card to hold only that card, then play it to win the round."
            : "Tap any card to add it to your hand."}{" "}
          Cards the pile accepts are ringed.
        </p>
      )}

      <div className={`mt-4 space-y-4 ${ready ? "" : "pointer-events-none opacity-40"}`} aria-disabled={!ready}>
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
                    disabled={!ready}
                    onClick={() => onGive(face, mode, mode === "swap" ? (cardId ?? undefined) : undefined)}
                    title={cardName(face)}
                    aria-label={
                      mode === "swap"
                        ? chosen
                          ? `Swap ${cardName(chosen)} for ${cardName(face)}`
                          : `Swap in ${cardName(face)}`
                        : `${mode === "replace-hand" ? "Hold only" : "Add"} ${cardName(face)}`
                    }
                    className={`rounded-[10px] transition-transform hover:-translate-y-0.5 active:scale-95 ${plays ? "ring-2 ring-[#c6f24e]" : ""}`}
                  >
                    <CardFace card={face} width={52} decorative lazy />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Button className="mt-5 w-full" onClick={() => close(false)}>
        Close
      </Button>
    </Dialog>
  );
}
