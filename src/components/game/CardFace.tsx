import { assetKey, cardName } from "@/lib/game/deck";
import type { Card } from "@/lib/game/types";

// Pre-rasterised WebP faces (scripts/build-images.mjs), 320×471: crisp at 2x for any on-screen size,
// and far cheaper for the browser to draw and animate than vector art.
const W = 320;
const H = 471;
// Shadow follows the card's own corner (9 units on a 68×100 card); box-shadow is cheap to animate,
// unlike filter: drop-shadow, which re-renders every frame.
const SHAPE = "rounded-[13.2%/9%] shadow-[0_2px_6px_rgb(0_0_0/0.45)]";

/** A supplied card face as an image. Never injected as markup; the browser caches each face once. */
export function CardFace({
  card,
  width,
  className = "",
  decorative = false,
  priority = false,
  lazy = false,
}: {
  card: Pick<Card, "color" | "value">;
  width: number | string;
  className?: string;
  decorative?: boolean;
  /** Fetch first (above-the-fold art). */
  priority?: boolean;
  /** Defer until scrolled near (long pages). Game surfaces load eagerly so cards never flash in. */
  lazy?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static pre-sized WebP; next/image would add a loader and an optimiser round-trip
    <img
      src={`/assets/cards/webp/${assetKey(card)}.webp`}
      alt={decorative ? "" : cardName(card)}
      width={W}
      height={H}
      draggable={false}
      decoding="async"
      loading={lazy ? "lazy" : "eager"}
      fetchPriority={priority ? "high" : undefined}
      style={{ width, height: "auto" }}
      className={`block aspect-[68/100] select-none ${SHAPE} ${className}`}
    />
  );
}

export function CardBack({ width, className = "", lazy = false }: { width: number | string; className?: string; lazy?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- see CardFace
    <img
      src="/assets/cards/webp/back.webp"
      alt=""
      aria-hidden
      width={W}
      height={H}
      draggable={false}
      decoding="async"
      loading={lazy ? "lazy" : "eager"}
      style={{ width, height: "auto" }}
      className={`block aspect-[68/100] select-none ${SHAPE} ${className}`}
    />
  );
}
