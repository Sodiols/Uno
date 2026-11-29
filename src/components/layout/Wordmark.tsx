/** "weplayuno" in the display face, followed by the deck's tilted red oval with "UNO". */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5" style={{ fontSize: size }}>
      <span className="font-display font-bold leading-none tracking-[-0.02em] text-white">weplayuno</span>
      <span className="relative inline-grid place-items-center" style={{ width: size * 2.3, height: size * 1.45 }} aria-hidden>
        <svg viewBox="0 0 46 29" className="absolute inset-0 size-full">
          <ellipse cx="23" cy="14.5" rx="22" ry="11" transform="rotate(-12 23 14.5)" fill="#D6222D" />
        </svg>
        <span className="relative font-display font-extrabold italic leading-none tracking-[-0.03em] text-white" style={{ fontStretch: "75%" }}>
          UNO
        </span>
      </span>
    </span>
  );
}
