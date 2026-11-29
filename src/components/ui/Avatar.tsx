const SUIT: Record<string, string> = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };
const INK: Record<string, string> = { red: "#AC1421", yellow: "#947300", green: "#08633D", blue: "#115C90" };

export const AVATARS = ["red", "yellow", "green", "blue"].flatMap((c) => ["oval", "ring", "split"].map((s) => `${c}-${s}`));

/** Avatars drawn from the deck's own shapes: the tilted centre oval, the skip ring, the split wild oval. */
export function Avatar({ avatar, name, size = 40, className = "" }: { avatar: string; name: string; size?: number; className?: string }) {
  const [color, shape] = (avatar.match(/^(red|yellow|green|blue)-(oval|ring|split)$/) ? avatar : "red-oval").split("-");
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  const fill = SUIT[color];
  const ink = INK[color];
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden>
      <rect width="40" height="40" rx="20" fill={fill} />
      {shape === "oval" ? <ellipse cx="20" cy="20" rx="20" ry="12" transform="rotate(-49 20 20)" fill="white" /> : null}
      {shape === "ring" ? <circle cx="20" cy="20" r="12.5" fill="none" stroke="white" strokeWidth="4" /> : null}
      {shape === "split" ? <path d="M0 40 L40 0 L40 40 Z" fill="rgb(0 0 0 / 0.22)" /> : null}
      <text
        x="20"
        y="21"
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="var(--font-display)"
        fontWeight="800"
        fontSize="17"
        fill={shape === "oval" ? ink : "white"}
      >
        {initial}
      </text>
    </svg>
  );
}
