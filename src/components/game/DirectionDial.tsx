"use client";
import { motion } from "motion/react";

const C = 16;
const R = 10.5;
const rad = (d: number) => (d * Math.PI) / 180;
const polar = (deg: number, r = R): [number, number] => [C + r * Math.cos(rad(deg)), C + r * Math.sin(rad(deg))];

// A 280° arc with a gap at the bottom, swept clockwise: at rest the dial reads as "play goes
// clockwise". Flipping the direction rotates the whole dial half a turn, so the gap and the
// arrowhead move to the top and the flow reads the other way round.
const START = 130;
const END = 410;
const [sx, sy] = polar(START);
const [ex, ey] = polar(END);
const ARC = `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${R} ${R} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;

const tx = -Math.sin(rad(END));
const ty = Math.cos(rad(END));
const nx = -ty;
const ny = tx;
const tip: [number, number] = [ex + tx * 4.4, ey + ty * 4.4];
const base: [number, number] = [ex - tx * 0.4, ey - ty * 0.4];
const left: [number, number] = [base[0] + nx * 3.3, base[1] + ny * 3.3];
const right: [number, number] = [base[0] - nx * 3.3, base[1] - ny * 3.3];
const HEAD = `M ${tip[0].toFixed(2)} ${tip[1].toFixed(2)} L ${left[0].toFixed(2)} ${left[1].toFixed(2)} L ${right[0].toFixed(2)} ${right[1].toFixed(2)} Z`;

/** Table direction: a ring arrow that swings round when a Reverse is played. */
export function DirectionDial({ direction, animate }: { direction: 1 | -1; animate: boolean }) {
  return (
    <motion.span
      className="inline-flex shrink-0 text-white"
      initial={false}
      animate={{ rotate: direction === 1 ? 0 : 180 }}
      transition={animate ? { type: "spring", stiffness: 240, damping: 17, mass: 0.8 } : { duration: 0 }}
      aria-hidden
    >
      <svg viewBox="0 0 32 32" className="size-[26px] overflow-visible">
        <circle cx={C} cy={C} r={R} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth={1.6} />
        <path d={ARC} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
        <path d={HEAD} fill="currentColor" />
        <circle cx={sx} cy={sy} r={1.9} fill="currentColor" />
      </svg>
    </motion.span>
  );
}
