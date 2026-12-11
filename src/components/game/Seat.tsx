"use client";
import { Bot, WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { PublicPlayer } from "@/lib/game/projections";
import { Avatar } from "@/components/ui/Avatar";
import { CardBack } from "./CardFace";
import type { SeatMeta } from "./types";

export interface Burst {
  id: number;
  text: string;
}

/** One opponent: avatar, name, public card count, score, and status. Never a card face. */
export function Seat({
  player,
  meta,
  active,
  isDealer,
  compact,
  bursts,
  progress,
  forfeitIn,
}: {
  player: PublicPlayer;
  meta: SeatMeta;
  active: boolean;
  isDealer: boolean;
  compact: boolean;
  bursts: Burst[];
  progress: number | null;
  /** Seconds until this disconnected seat is removed from the match. */
  forfeitIn?: number | null;
}) {
  const out = player.status !== "active";
  const backs = Math.min(player.cardCount, compact ? 0 : 6);
  const status =
    player.status === "eliminated" ? "Knocked out by the mercy rule" : out ? "Left the match" : meta.connected === false ? "Reconnecting" : null;
  return (
    <motion.div
      animate={{ scale: active ? 1.08 : 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className={`relative flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-3.5 transition-[background-color,color,box-shadow] duration-300 ${
        active ? "bg-white text-black shadow-[0_0_0_3px_rgb(255_255_255/0.25),0_10px_30px_rgb(0_0_0/0.5)]" : "bg-surface/95 text-white"
      } ${out ? "opacity-45" : ""}`}
      aria-label={`${player.name}${meta.isBot ? ", bot" : ""}: ${player.cardCount} ${player.cardCount === 1 ? "card" : "cards"}, ${player.score} points${active ? ", their turn" : ""}${player.unoDeclared ? ", declared UNO" : ""}${status ? `, ${status}` : ""}${forfeitIn != null ? `, forfeits in ${forfeitIn} seconds` : ""}`}
      role="group"
    >
      <span className="relative">
        <Avatar avatar={meta.avatar} name={player.name} size={compact ? 34 : 46} />
        {active && progress !== null ? (
          <svg viewBox="0 0 44 44" className="absolute -inset-[3px] size-[calc(100%+6px)] -rotate-90" aria-hidden>
            <circle cx="22" cy="22" r="20.5" fill="none" stroke={progress < 0.27 ? "#D6222D" : "#111"} strokeWidth="2.5" strokeDasharray={`${progress * 128.8} 128.8`} strokeLinecap="round" />
          </svg>
        ) : active ? (
          <span className="absolute -inset-[3px] rounded-full ring-[2.5px] ring-black" aria-hidden />
        ) : null}
        {meta.connected === false ? (
          <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-[#3a1418]" aria-hidden>
            <WifiOff size={10} />
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[14px] font-semibold ${compact ? "max-w-[72px]" : "max-w-[110px]"}`}>{player.name}</span>
          {meta.isBot ? <Bot size={13} className={`shrink-0 ${active ? "text-black/55" : "text-faint"}`} aria-hidden /> : null}
          {isDealer ? <span className={`rounded-full px-1.5 text-[11px] ${active ? "bg-black/10 text-black/70" : "bg-raised text-muted"}`}>Dealer</span> : null}
        </span>
        <span className={`num whitespace-nowrap text-[12px] ${active ? "text-black/65" : "text-muted"}`}>
          {player.cardCount} {player.cardCount === 1 ? "card" : "cards"} · {player.score}
        </span>
        {player.status === "eliminated" ? (
          <span className={`whitespace-nowrap text-[11px] font-semibold ${active ? "text-black/65" : "text-[#ff9a9a]"}`}>Out · 25 cards</span>
        ) : null}
        {meta.connected === false && forfeitIn != null ? (
          <span className={`num whitespace-nowrap text-[11px] font-semibold ${active ? "text-[#9c1618]" : "text-[#ff9a9a]"}`}>
            {forfeitIn > 0 ? `${forfeitIn}s to forfeit` : "Forfeiting…"}
          </span>
        ) : null}
      </span>
      {backs > 0 ? (
        <span className="ml-1 hidden items-center md:flex" aria-hidden>
          {Array.from({ length: backs }, (_, i) => (
            <span key={i} style={{ marginLeft: i ? -14 : 0, transform: `rotate(${(i - backs / 2) * 5}deg)` }}>
              <CardBack width={24} />
            </span>
          ))}
        </span>
      ) : null}
      {active ? (
        <motion.span
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute -bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-[#111] px-2 py-0.5 text-[11px] font-semibold text-white"
          aria-hidden
        >
          <span className="size-1.5 animate-pulse rounded-full bg-[#3fc07a]" />
          Playing
        </motion.span>
      ) : null}
      {player.unoDeclared && player.cardCount === 1 ? (
        <span className="absolute -top-2 right-1 rounded-full bg-[#D6222D] px-2 py-0.5 font-display text-[11px] font-extrabold italic tracking-tight text-white">UNO</span>
      ) : null}
      <AnimatePresence>
        {bursts.map((b) => (
          <motion.span
            key={b.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: [0, 1, 1, 0], y: [6, -18, -18, -28] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, times: [0, 0.15, 0.8, 1] }}
            className="pointer-events-none absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 font-display text-[13px] font-bold text-black"
            aria-hidden
          >
            {b.text}
          </motion.span>
        ))}
      </AnimatePresence>
      {status ? <span className="sr-only">{status}</span> : null}
    </motion.div>
  );
}
