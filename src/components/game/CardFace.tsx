import { assetPath, cardName } from "@/lib/game/deck";
import type { Card } from "@/lib/game/types";

/**
 * Renders supplied artwork as <img>: the sanitized SVG is never injected into the DOM, ids cannot
 * collide, and the browser caches each face once. Width drives size; the 68:100 ratio is fixed.
 */
export function CardFace({ card, width, className = "", decorative = false }: { card: Pick<Card, "color" | "value">; width: number | string; className?: string; decorative?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static vector art; next/image would rasterise nothing and add a loader
    <img
      src={assetPath(card)}
      alt={decorative ? "" : cardName(card)}
      width={68}
      height={100}
      draggable={false}
      style={{ width, height: "auto" }}
      className={`block aspect-[68/100] select-none drop-shadow-[0_2px_4px_rgb(0_0_0/0.45)] ${className}`}
    />
  );
}

export function CardBack({ width, className = "" }: { width: number | string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- see CardFace
    <img
      src="/assets/cards/back.svg"
      alt=""
      aria-hidden
      width={68}
      height={100}
      draggable={false}
      style={{ width, height: "auto" }}
      className={`block aspect-[68/100] select-none drop-shadow-[0_2px_4px_rgb(0_0_0/0.45)] ${className}`}
    />
  );
}
