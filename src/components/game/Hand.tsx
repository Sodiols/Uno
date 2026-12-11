"use client";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cardName } from "@/lib/game/deck";
import type { Card } from "@/lib/game/types";
import { CardFace } from "./CardFace";

const ORDER = { red: 0, yellow: 1, green: 2, blue: 3 } as const;
const VALUE_ORDER = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "skip",
  "reverse",
  "draw-two",
  "draw-four",
  "skip-everyone",
  "discard-all",
  "wild",
  "wild-draw-four",
  "wild-reverse-draw-four",
  "wild-color-roulette",
  "wild-draw-six",
  "wild-draw-ten",
];
export function sortHand(hand: Card[]): Card[] {
  return hand.slice().sort((a, b) => (a.color ? ORDER[a.color] : 4) - (b.color ? ORDER[b.color] : 4) || VALUE_ORDER.indexOf(a.value) - VALUE_ORDER.indexOf(b.value));
}

/**
 * The local hand: overlapping cards that spread to fill the width, then scroll sideways when a
 * hand is too large to fit. Cards keep their physical id as React key and Motion layoutId, so
 * plays, draws and re-sorting animate the same physical card.
 */
export function Hand({
  cards,
  playable,
  myTurn,
  selectedId,
  draggingId,
  onPointerDownCard,
  onActivate,
  animate,
  dealing,
}: {
  cards: Card[];
  playable: Set<string>;
  myTurn: boolean;
  selectedId: string | null;
  /** The card currently being dragged: hidden here while its ghost follows the pointer. */
  draggingId: string | null;
  /** Pointer press starts a drag (or a tap that selects). */
  onPointerDownCard: (card: Card, e: PointerEvent<HTMLButtonElement>) => void;
  /** Keyboard Enter/Space plays the focused card. */
  onActivate: (card: Card) => void;
  animate: boolean;
  dealing: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const [cardW, setCardW] = useState(84);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.clientWidth);
      // Unregistered custom properties do not resolve clamp(); measure a probe sized by the token.
      setCardW(probe.current?.offsetWidth || 84);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = cards.length;
  const minStep = cardW * 0.34;
  const fitStep = n > 1 ? (width - cardW - 8) / (n - 1) : cardW;
  const step = Math.max(minStep, Math.min(cardW * 0.78, fitStep));
  const scrolls = n > 1 && fitStep < minStep;

  // Keep the selected card in view inside a scrolling hand.
  useEffect(() => {
    if (!selectedId || !box.current) return;
    box.current.querySelector<HTMLElement>(`[data-card="${selectedId}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : Math.max(0, Math.min(n - 1, i + (e.key === "ArrowRight" ? 1 : -1)));
    box.current?.querySelectorAll<HTMLButtonElement>("button[data-card]")[next]?.focus();
  };

  return (
    <div
      ref={box}
      role="toolbar"
      aria-label={`Your hand, ${n} ${n === 1 ? "card" : "cards"}`}
      className={`no-scrollbar relative w-full pt-[34px] [--hand-w:clamp(66px,min(22vw,15dvh),124px)] sm:[--hand-w:clamp(74px,min(17vw,16dvh),136px)] md:pt-[42px] md:[--hand-w:clamp(84px,min(12vw,18dvh),152px)] lg:[--hand-w:clamp(92px,min(10vw,18dvh),168px)] 2xl:[--hand-w:clamp(104px,min(9vw,18dvh),188px)] [@media(max-height:560px)]:pt-[24px] ${scrolls ? "overflow-x-auto" : "overflow-x-visible"}`}
    >
      <div ref={probe} aria-hidden className="pointer-events-none invisible absolute h-0 w-[var(--hand-w)]" />
      <div className="mx-auto flex w-max px-1 pb-1">
        {cards.map((c, i) => {
          const ok = playable.has(c.id);
          const lifted = c.id === selectedId ? -26 : myTurn && ok ? -12 : 0;
          const dragging = c.id === draggingId;
          return (
            <motion.button
              key={c.id}
              data-card={c.id}
              type="button"
              layout={animate ? "position" : false}
              layoutId={animate && !dragging ? `card-${c.id}` : undefined}
              initial={animate ? { opacity: 0, y: -60, scale: 0.85 } : false}
              animate={{ opacity: dragging ? 0 : 1, y: lifted, scale: 1 }}
              transition={
                animate
                  ? { type: "spring", stiffness: 560, damping: 38, mass: 0.7, delay: dealing ? i * 0.05 : 0, opacity: { duration: 0.16, delay: dealing ? i * 0.05 : 0 } }
                  : { duration: 0 }
              }
              onPointerDown={(e) => onPointerDownCard(c, e)}
              // Keyboard activation arrives as a click with detail 0; pointer taps are handled by the drag code.
              onClick={(e) => e.detail === 0 && onActivate(c)}
              onKeyDown={(e) => onKey(e, i)}
              aria-label={`${cardName(c)}${myTurn ? (ok ? ", playable" : ", cannot be played now") : ""}`}
              aria-description={myTurn && ok ? "Drag to the discard pile, double-tap, or press Enter to play" : undefined}
              aria-pressed={c.id === selectedId || undefined}
              style={{ marginLeft: i === 0 ? 0 : step - cardW, zIndex: i }}
              className={`group relative shrink-0 select-none rounded-[13%] [-webkit-touch-callout:none] focus-visible:outline-offset-4 ${scrolls ? "touch-pan-x" : "touch-none"} ${myTurn && ok ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${myTurn && !ok ? "brightness-[0.8]" : ""} ${c.id === selectedId ? "outline-2 outline-offset-2 outline-white" : ""}`}
            >
              <span className="block transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform group-hover:-translate-y-3 group-active:-translate-y-3">
                <CardFace card={c} width="var(--hand-w)" decorative />
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
