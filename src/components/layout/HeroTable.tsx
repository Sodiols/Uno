import { CardFace } from "@/components/game/CardFace";
import type { Card } from "@/lib/game/types";

const FAN: Pick<Card, "color" | "value">[] = [
  { color: "blue", value: "7" },
  { color: "green", value: "reverse" },
  { color: "yellow", value: "skip" },
  { color: null, value: "wild" },
  { color: "red", value: "draw-two" },
  { color: null, value: "wild-draw-four" },
  { color: "red", value: "reverse" },
];

/**
 * The hero picture: a hand of the supplied cards fanned over the game's felt table.
 * Cards rotate about a pivot below the hand, so the fan widens upwards and never overflows.
 * The deal-in is CSS only (no script) and is skipped under reduced motion.
 */
export function HeroTable() {
  const mid = (FAN.length - 1) / 2;
  return (
    <div className="relative mx-auto aspect-[1.25] w-full max-w-[600px] [--card:clamp(92px,15vw,172px)]" aria-hidden>
      {/* Table: wooden rail and felt, matching the in-game board. */}
      <div className="absolute inset-x-0 bottom-0 h-[58%] rounded-[50%] p-[2.2%] shadow-[0_30px_60px_rgb(0_0_0/0.6)]" style={{ background: "linear-gradient(160deg,#7a4a24 0%,#5a3418 45%,#3b200d 100%)" }}>
        <div
          className="h-full w-full rounded-[50%]"
          style={{
            background: "radial-gradient(ellipse at 50% 35%, #23864f 0%, #17683c 45%, #0d4527 100%)",
            boxShadow: "inset 0 10px 40px rgb(0 0 0 / 0.55)",
          }}
        />
      </div>
      {FAN.map((c, i) => (
        <div
          key={i}
          className="hero-card absolute bottom-[24%] left-1/2 origin-[50%_165%]"
          style={{ "--r": `${(i - mid) * 9}deg`, "--d": `${i * 70}ms`, marginLeft: "calc(var(--card) / -2)" } as React.CSSProperties}
        >
          <CardFace card={c} width="var(--card)" decorative priority={i >= 5} />
        </div>
      ))}
    </div>
  );
}
