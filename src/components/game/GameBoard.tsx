"use client";
import { ArrowLeft, RotateCcw, RotateCw, Trophy, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { COLOR_LABEL, TURN_SECONDS } from "@/lib/game/constants";
import { assetKey, cardName, createDeck } from "@/lib/game/deck";
import { playableIds } from "@/lib/game/projections";
import { isDrawFourLegal } from "@/lib/game/rules";
import type { Card, CardColor, GameEvent } from "@/lib/game/types";
import { playSound } from "@/lib/sound";
import { toast } from "@/components/ui/Toast";
import { useSettings } from "@/stores/settings";
import { CardBack, CardFace } from "./CardFace";
import { ChallengeDialog, ColorPicker, MatchDialog, RevealDialog, RoundDialog, ScoreTable } from "./Dialogs";
import { Hand, sortHand } from "./Hand";
import { Seat, type Burst } from "./Seat";
import type { BoardProps } from "./types";

/** A stable, slightly untidy angle per physical card, so the discard pile looks hand-dropped. */
function tilt(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 25) - 12;
}

const RIM: Record<CardColor, string> = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function describe(e: GameEvent, name: (id: string) => string, meId: string | null): string | null {
  const who = (id: string) => (id === meId ? "You" : name(id));
  switch (e.type) {
    case "CARD_PLAYED":
      return `${who(e.playerId)} played ${cardName(e.card)}.`;
    case "CARDS_DRAWN":
      return e.reason === "turn" ? `${who(e.playerId)} drew a card.` : `${who(e.playerId)} drew ${e.count}.`;
    case "COLOR_CHOSEN":
      return `${who(e.playerId)} chose ${COLOR_LABEL[e.color]}.`;
    case "UNO_DECLARED":
      return `${who(e.playerId)} called UNO.`;
    case "UNO_CAUGHT":
      return `${who(e.byId)} caught ${e.playerId === meId ? "you" : name(e.playerId)} without UNO: 2 cards.`;
    case "DRAW_FOUR_CHALLENGED":
      return `${who(e.challengerId)} challenged ${name(e.offenderId)}: ${e.success ? "it was a bluff" : "it was legal"}.`;
    case "DIRECTION_CHANGED":
      return `Play now goes ${e.direction === 1 ? "clockwise" : "counter-clockwise"}.`;
    case "TURN_TIMED_OUT":
      return `${who(e.playerId)} ran out of time.`;
    case "PLAYER_LEFT":
      return `${name(e.playerId)} left the match.`;
    case "ROUND_STARTED":
      return `Round ${e.round}. ${name(e.dealerId)} dealt; ${cardName(e.topCard)} starts the pile.`;
    case "ROUND_FINISHED":
      return `${who(e.result.winnerId)} won the round for ${e.result.points} points.`;
    case "MATCH_FINISHED":
      return `${who(e.winnerId)} won the match.`;
    default:
      return null;
  }
}

export function GameBoard({ mode, view, me, seats, onAction, busy, deadline, feed, connection, onLeave, onPlayAgain, playAgainLabel }: BoardProps) {
  const settings = useSettings();
  const meId = me?.playerId ?? null;
  const myTurn = view.actorId !== null && view.actorId === meId;
  const playable = useMemo(() => (me ? playableIds(view, me) : new Set<string>()), [view, me]);
  const hand = useMemo(() => (me ? (settings.autoSort ? sortHand(me.hand) : me.hand) : []), [me, settings.autoSort]);
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? "Someone";
  const animate = settings.cardAnimations;

  const [selected, setSelected] = useState<string | null>(null);
  const [colorFor, setColorFor] = useState<Card | null>(null);
  const [bluff, setBluff] = useState<Card | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [scores, setScores] = useState(false);
  const [revealSeen, setRevealSeen] = useState<number | null>(null);
  const [unoArmed, setUnoArmed] = useState(false);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300));
    const id = idle(() => {
      for (const c of createDeck()) if (c.id.endsWith("-1")) new Image().src = `/assets/cards/webp/${assetKey(c)}.webp`;
    });
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id as number);
  }, []);

  // Per-version UI state resets during render (React's "adjust state on prop change" pattern).
  const [drag, setDrag] = useState<{ kind: "hand" | "draw"; card: Card | null; w: number; over: boolean; parked: boolean } | null>(null);
  // The ghost follows the pointer through motion values: no React render per pointer move.
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);
  const ghostTilt = useSpring(useTransform(useVelocity(gx), [-1800, 0, 1800], [-14, 0, 14], { clamp: true }), { stiffness: 260, damping: 22 });
  const [seenVersion, setSeenVersion] = useState(view.version);
  if (seenVersion !== view.version) {
    setSeenVersion(view.version);
    setSelected(null);
    setDrag(null);
    if (hand.length !== 2) setUnoArmed(false);
  }
  const [dealtRound, setDealtRound] = useState<number | null>(null);
  const dealing = dealtRound !== view.round;
  useEffect(() => {
    const t = setTimeout(() => setDealtRound(view.round), 900);
    return () => clearTimeout(t);
  }, [view.round]);

  // Accepted events drive the live region, bursts and sound. Game state never waits on them.
  const announce = useMemo(() => (feed ? feed.events.map((e) => describe(e, nameOf, meId)).filter(Boolean).slice(-3).join(" ") : ""), [feed]); // eslint-disable-line react-hooks/exhaustive-deps -- names are stable within a feed
  const bursts = useMemo(() => {
    const out: Record<string, Burst[]> = {};
    const add = (id: string, text: string) => (out[id] ??= []).push({ id: (feed?.version ?? 0) * 100 + (out[id]?.length ?? 0), text });
    for (const e of feed?.events ?? []) {
      if (e.type === "CARDS_DRAWN" && e.reason !== "turn" && e.count > 0) add(e.playerId, `+${e.count}`);
      else if (e.type === "UNO_DECLARED") add(e.playerId, "UNO!");
      else if (e.type === "UNO_CAUGHT") add(e.playerId, "Caught");
      else if (e.type === "TURN_SKIPPED") add(e.playerId, "Skipped");
    }
    return out;
  }, [feed]);
  const lastFeed = useRef(0);
  useEffect(() => {
    if (!feed || feed.version <= lastFeed.current) return;
    lastFeed.current = feed.version;
    for (const e of feed.events) {
      if (e.type === "CARD_PLAYED") playSound("play");
      else if (e.type === "CARDS_DRAWN") playSound(e.reason === "turn" || e.reason === "deal" ? "draw" : "penalty");
      else if (e.type === "UNO_DECLARED" && e.playerId !== meId) playSound("uno"); // our own call sounded on the press
      else if (e.type === "DRAW_FOUR_CHALLENGED") playSound("challenge");
      else if (e.type === "ROUND_FINISHED") playSound("round");
      else if (e.type === "MATCH_FINISHED") playSound("match");
    }
    if (myTurn) playSound("turn");
  }, [feed, myTurn, meId]);

  const now = useNow(Boolean(deadline));
  const remaining = deadline ? Math.max(0, deadline - now) : null;
  const progress = remaining !== null && view.phase !== "ROUND_FINISHED" ? Math.min(1, remaining / (TURN_SECONDS * 1000)) : null;

  const counts = useMemo(() => {
    const c: Record<CardColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const h of me?.hand ?? []) if (h.color) c[h.color]++;
    return c;
  }, [me]);

  const sendPlay = (card: Card, chosenColor?: CardColor) => {
    onAction({ type: "PLAY_CARD", cardId: card.id, chosenColor, declareUno: unoArmed && hand.length === 2 ? true : undefined });
    setUnoArmed(false);
  };
  const play = (card: Card) => {
    if (card.color !== null) return sendPlay(card);
    if (card.value === "wild-draw-four" && settings.confirmWildDrawFour && view.activeColor && !isDrawFourLegal(me!.hand, view.activeColor)) return setBluff(card);
    setColorFor(card);
  };
  /** Keyboard (and the "Play selected" button): play the card directly. */
  const activate = (card: Card) => {
    if (busy) return;
    if (!myTurn || !playable.has(card.id)) {
      toast(myTurn ? "That card does not match the pile." : "Wait for your turn.");
      return;
    }
    play(card);
  };

  // Drag to play: a ghost follows the pointer; dropping it on the discard pile plays the card.
  const pileRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  const handAreaRef = useRef<HTMLElement>(null);
  const inside = (el: Element | null, x: number, y: number, pad = 0) => {
    const r = el?.getBoundingClientRect();
    return Boolean(r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad);
  };
  const startDrag = (kind: "hand" | "draw", card: Card | null, e: React.PointerEvent<HTMLElement>) => {
    if (busy || e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const dx = sx - rect.left;
    const dy = sy - rect.top;
    let moved = false;
    let wasOver = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      gx.set(ev.clientX - dx);
      gy.set(ev.clientY - dy);
      const over = kind === "hand" ? inside(pileRef.current, ev.clientX, ev.clientY, 36) : inside(handAreaRef.current, ev.clientX, ev.clientY);
      if (!moved) {
        moved = true;
        wasOver = over;
        setDrag({ kind, card, w: rect.width, over, parked: false });
      } else if (over !== wasOver) {
        wasOver = over;
        setDrag((d) => (d ? { ...d, over } : d));
      }
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      if (!moved) {
        // Tap selects, double-tap plays (drag also plays); a tap on the pile draws.
        if (kind === "hand" && card) {
          const now = performance.now();
          const double = lastTap.current?.id === card.id && now - lastTap.current.at < 320;
          lastTap.current = double ? null : { id: card.id, at: now };
          if (double) {
            setSelected(null);
            activate(card);
          } else setSelected((cur) => (cur === card.id ? null : card.id));
        } else if (kind === "draw" && canDraw) onAction({ type: "DRAW_CARD" });
        return;
      }
      if (kind === "draw") {
        setDrag(null);
        if (canDraw && (inside(handAreaRef.current, ev.clientX, ev.clientY) || ev.clientY - sy > 80)) onAction({ type: "DRAW_CARD" });
        return;
      }
      const onPile = inside(pileRef.current, ev.clientX, ev.clientY, 36);
      if (!onPile || !card) return setDrag(null);
      if (!myTurn || !playable.has(card.id)) {
        setDrag(null);
        toast(myTurn ? "That card does not match the pile." : "Wait for your turn.");
        return;
      }
      if (card.color === null) {
        setDrag(null);
        return play(card);
      }
      // Leave the card where it was dropped until the new state arrives, then it settles onto the pile.
      setDrag((d) => (d ? { ...d, parked: true } : d));
      setTimeout(() => setDrag((d) => (d?.parked ? null : d)), 2500);
      sendPlay(card);
    };
    const cancel = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
  };

  const opponents = useMemo(() => {
    const seat = view.players.findIndex((p) => p.id === meId);
    const n = view.players.length;
    const start = seat < 0 ? 0 : seat + 1;
    return Array.from({ length: seat < 0 ? n : n - 1 }, (_, i) => view.players[(start + i) % n]);
  }, [view.players, meId]);
  const mePlayer = view.players.find((p) => p.id === meId) ?? null;
  const top = view.topCard;
  const under = view.recentDiscards.slice(-3, -1);
  const unoWindowMine = view.unoWindow?.playerId === meId && !view.unoWindow.declared && hand.length === 1;
  const canArmUno = myTurn && hand.length === 2 && (view.phase === "AWAITING_ACTION" || view.phase === "AWAITING_DRAWN_CARD_DECISION");
  const catchable = view.unoWindow && !view.unoWindow.declared && view.unoWindow.playerId !== meId && meId && mePlayer?.status === "active" ? view.unoWindow.playerId : null;
  const drawn = me?.drawnCardId ? me.hand.find((c) => c.id === me.drawnCardId) : null;
  const canDraw = myTurn && view.phase === "AWAITING_ACTION" && !busy;
  const live = view.phase !== "ROUND_FINISHED" && view.phase !== "MATCH_FINISHED" && view.phase !== "ABANDONED";
  const actorName = view.actorId ? (view.actorId === meId ? "You" : nameOf(view.actorId)) : null;
  const status = !live
    ? view.phase === "ROUND_FINISHED"
      ? "Round over"
      : "Match over"
    : myTurn
      ? view.phase === "AWAITING_DRAWN_CARD_DECISION"
        ? "Play the card you drew, or keep it"
        : view.phase === "AWAITING_DRAW_FOUR_RESPONSE"
          ? "Accept or challenge"
          : view.phase === "CHOOSING_INITIAL_COLOR" || view.phase === "AWAITING_WILD_COLOR"
            ? "Choose a colour"
            : "Your turn"
      : view.phase === "AWAITING_DRAW_FOUR_RESPONSE"
        ? `${actorName} is deciding on the Wild Draw Four`
        : view.phase === "CHOOSING_INITIAL_COLOR" || view.phase === "AWAITING_WILD_COLOR"
          ? `${actorName} is choosing a colour`
          : `${actorName}'s turn`;

  const offender = view.drawFour ? nameOf(view.drawFour.offenderId) : "";
  const reveal = me?.challengeReveal && revealSeen !== view.version ? me.challengeReveal : null;

  return (
    <LayoutGroup>
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-ground">
        {/* Header */}
        <header className="safe-x flex h-12 shrink-0 items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => (settings.confirmLeave && live ? setConfirmLeave(true) : onLeave())}>
            <ArrowLeft size={16} /> Leave
          </Button>
          <p className="truncate text-center text-[14px] font-medium" aria-hidden>
            <span className="text-muted">Round {view.round} · </span>
            {status}
          </p>
          <div className="flex items-center">
            <button type="button" onClick={() => settings.set({ muted: !settings.muted })} aria-label={settings.muted ? "Unmute sound" : "Mute sound"} className="grid size-9 place-items-center rounded-full text-[#bbb] hover:bg-raised hover:text-white">
              {settings.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" onClick={() => setScores(true)} aria-label="Scores" className="grid size-9 place-items-center rounded-full text-[#bbb] hover:bg-raised hover:text-white">
              <Trophy size={17} />
            </button>
          </div>
        </header>

        {/* Phone: opponents in one scrollable strip */}
        <div className="no-scrollbar safe-x flex shrink-0 gap-2 overflow-x-auto pb-2 pt-1 md:hidden" aria-label="Opponents">
          {opponents.map((p) => (
            <Seat key={p.id} player={p} meta={seats[p.id] ?? { avatar: "red-oval", isBot: false, connected: null }} active={view.currentPlayerId === p.id && live} isDealer={false} compact bursts={bursts[p.id] ?? []} progress={view.currentPlayerId === p.id ? progress : null} />
          ))}
        </div>

        {/* Table: a wooden rail around green felt; opponents sit on the rail */}
        <section aria-label="Table" className="relative min-h-[200px] flex-1">
          <div
            className="absolute inset-x-[2%] inset-y-[3%] rounded-[44px] p-[clamp(8px,1.4vw,16px)] shadow-[0_24px_60px_rgb(0_0_0/0.65)] md:inset-x-[5%] md:inset-y-[5%] md:rounded-[50%]"
            style={{ background: "linear-gradient(160deg, #7a4a24 0%, #5a3418 45%, #3b200d 100%)" }}
            aria-hidden
          >
            <div className="absolute inset-[2px] rounded-[inherit] shadow-[inset_0_2px_0_rgb(255_255_255/0.18),inset_0_-3px_6px_rgb(0_0_0/0.45)]" />
            <div
              className="relative h-full w-full overflow-hidden rounded-[36px] md:rounded-[50%]"
              style={{ background: "radial-gradient(ellipse at 50% 42%, #23864f 0%, #17683c 42%, #0d4527 100%)", boxShadow: "inset 0 0 0 2px rgb(0 0 0 / 0.4), inset 0 10px 40px rgb(0 0 0 / 0.55)" }}
            >
              {/* Felt fibre: a small pre-rendered tile (scripts/build-images.mjs), not a live SVG filter. */}
              <div className="absolute inset-0 opacity-[0.16]" style={{ backgroundImage: "url(/assets/felt.webp)", backgroundSize: "160px 160px" }} />
              <div className="absolute inset-[7%] rounded-[inherit] border-2 border-white/10" />
            </div>
          </div>

          <div className="absolute inset-0 hidden md:block" aria-label="Opponents">
            {opponents.map((p, i) => {
              const n = opponents.length;
              const theta = Math.PI + ((i + 1) * Math.PI) / (n + 1);
              const x = 50 + 44 * Math.cos(theta);
              const y = 50 + 46 * Math.sin(theta);
              return (
                <div key={p.id} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${Math.max(7, y)}%` }}>
                  <Seat player={p} meta={seats[p.id] ?? { avatar: "red-oval", isBot: false, connected: null }} active={view.currentPlayerId === p.id && live} isDealer={view.dealerId === p.id} compact={n > 6} bursts={bursts[p.id] ?? []} progress={view.currentPlayerId === p.id ? progress : null} />
                </div>
              );
            })}
          </div>

          <div className="absolute inset-0 grid place-items-center [--pile-w:clamp(66px,min(21vw,14dvh),124px)] md:[--pile-w:clamp(80px,min(10vw,18dvh),144px)]">
            <div className="relative flex flex-col items-center">
              <div className="flex items-center gap-[clamp(20px,5vw,56px)]">
                <button
                  type="button"
                  onPointerDown={(e) => canDraw && startDrag("draw", null, e)}
                  onClick={(e) => e.detail === 0 && canDraw && onAction({ type: "DRAW_CARD" })}
                  disabled={!canDraw}
                  aria-label={`Draw pile, ${view.drawCount} cards${canDraw ? ". Draw a card, or drag it to your hand" : ""}`}
                  className={`relative touch-none rounded-[13%] transition-transform ${canDraw ? "cursor-grab hover:-translate-y-1 active:cursor-grabbing" : "cursor-default"}`}
                >
                  {[6, 4, 2].map((o) => (
                    <span key={o} className="absolute" style={{ left: o / 2, top: o }} aria-hidden>
                      <CardBack width="var(--pile-w)" />
                    </span>
                  ))}
                  <span className={`relative block ${drag?.kind === "draw" ? "opacity-0" : ""}`} aria-hidden>
                    <CardBack width="var(--pile-w)" />
                  </span>
                  {canDraw ? <span className="absolute inset-0 rounded-[13%] ring-[3px] ring-white/90" aria-hidden /> : null}
                  <span className="num absolute -bottom-7 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-2 text-[12px] text-white/85" aria-hidden>
                    {view.drawCount}
                  </span>
                </button>
                <div
                  ref={pileRef}
                  className="relative"
                  aria-label={`Discard pile: ${cardName(top)}${view.activeColor && top.color === null ? `, colour ${COLOR_LABEL[view.activeColor]}` : ""}${myTurn ? ". Drag a card here to play it" : ""}`}
                  role="img"
                >
                  {/* The active colour glows on the felt under the pile. */}
                  <span
                    className="absolute -inset-[22%] rounded-full transition-[box-shadow] duration-500"
                    style={{ boxShadow: view.activeColor ? `0 0 0 3px ${RIM[view.activeColor]}, 0 0 38px 6px ${RIM[view.activeColor]}99` : "none" }}
                    aria-hidden
                  />
                  {under.map((c) => (
                    <span key={c.id} className="absolute left-0 top-0" style={{ transform: `rotate(${tilt(c.id)}deg) translate(${tilt(c.id) / 3}px, 0)` }} aria-hidden>
                      <CardFace card={c} width="var(--pile-w)" decorative />
                    </span>
                  ))}
                  <motion.div
                    key={top.id}
                    layoutId={animate ? `card-${top.id}` : undefined}
                    initial={animate ? { opacity: 0, scale: 1.25, rotate: -12 } : false}
                    animate={{ opacity: 1, scale: 1, rotate: tilt(top.id) / 3 }}
                    transition={animate ? { type: "spring", stiffness: 380, damping: 32, mass: 0.9 } : { duration: 0 }}
                    className="relative"
                  >
                    <CardFace card={top} width="var(--pile-w)" decorative />
                  </motion.div>
                  {drag?.kind === "hand" && drag.over ? (
                    <span className={`absolute -inset-2 rounded-[16%] border-[3px] border-dashed ${drag.card && myTurn && playable.has(drag.card.id) ? "border-white" : "border-[#ff6b6b]"}`} aria-hidden />
                  ) : null}
                </div>
              </div>
              <AnimatePresence mode="wait">
                {live && view.currentPlayerId ? (
                  <motion.div
                    key={view.currentPlayerId + view.phase}
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className={`mt-9 flex items-center gap-2 rounded-full py-1 pl-1 pr-4 text-[14px] font-semibold shadow-[0_8px_24px_rgb(0_0_0/0.4)] ${myTurn ? "bg-white text-black" : "bg-black/55 text-white"}`}
                    role="status"
                  >
                    <Avatar avatar={seats[view.actorId ?? view.currentPlayerId]?.avatar ?? "red-oval"} name={nameOf(view.actorId ?? view.currentPlayerId)} size={26} />
                    {status}
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <div className="mt-2 flex items-center gap-3 rounded-full bg-black/40 px-3.5 py-1.5 text-[13px]">
                <span className="flex items-center gap-1.5">
                  <span className="size-3 rounded-full ring-1 ring-white/50 transition-colors duration-500" style={{ background: view.activeColor ? RIM[view.activeColor] : "#444" }} aria-hidden />
                  <span>{view.activeColor ? COLOR_LABEL[view.activeColor] : "Colour to be chosen"}</span>
                </span>
                <span className="flex items-center gap-1.5 text-white/75">
                  <motion.span key={view.direction} initial={animate ? { rotate: -180, opacity: 0 } : false} animate={{ rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18 }} className="inline-flex" aria-hidden>
                    {view.direction === 1 ? <RotateCw size={14} /> : <RotateCcw size={14} />}
                  </motion.span>
                  {view.direction === 1 ? "Clockwise" : "Counter-clockwise"}
                </span>
              </div>
            </div>
          </div>
          {connection !== "live" ? (
            <div role="status" className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-[#3a1418] px-4 py-1.5 text-[13px]">
              {connection === "reconnecting" ? "Reconnecting… your seat is safe" : "Offline. Retrying…"}
            </div>
          ) : null}
        </section>

        {/* Local player */}
        <section
          ref={handAreaRef}
          aria-label="Your area"
          className={`safe-b relative shrink-0 transition-[background-color,box-shadow] duration-500 ${myTurn && live ? "bg-white/[0.04] shadow-[inset_0_3px_0_rgb(255_255_255/0.85),0_-18px_40px_-20px_rgb(255_255_255/0.35)]" : ""}`}
        >
          <div className="safe-x flex min-h-12 flex-wrap items-center justify-center gap-2">
            <AnimatePresence mode="popLayout">
              {myTurn && view.phase === "AWAITING_ACTION" && !drawn ? (
                <motion.p
                  key="hint"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="rounded-full bg-white/10 px-4 py-2 text-[13px] text-white"
                >
                  {playable.size > 0 ? "Your turn: drag a lit card to the pile, or double-tap it" : "No match: tap the deck to draw"}
                </motion.p>
              ) : null}
              {drawn && myTurn ? (
                <motion.div key="drawn" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2">
                  <span className="text-[13px] text-muted">You drew {cardName(drawn)}.</span>
                  <Button variant="primary" onClick={() => play(drawn)} disabled={busy}>
                    Play it
                  </Button>
                  <Button onClick={() => onAction({ type: "PASS_DRAWN_CARD" })} disabled={busy}>
                    Keep, end turn
                  </Button>
                </motion.div>
              ) : null}
              {canArmUno || unoWindowMine ? (
                <motion.div key="uno" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                  <button
                    type="button"
                    aria-pressed={canArmUno ? unoArmed : undefined}
                    onClick={() => {
                      if (unoWindowMine || !unoArmed) playSound("uno");
                      if (unoWindowMine) onAction({ type: "DECLARE_UNO" });
                      else setUnoArmed(!unoArmed);
                    }}
                    disabled={busy}
                    className={`h-11 rounded-full px-6 font-display text-[18px] font-extrabold italic tracking-tight transition-[transform,background-color] active:scale-95 ${unoArmed || unoWindowMine ? "bg-[#D6222D] text-white" : "bg-raised-2 text-white"} ${unoWindowMine ? "animate-pulse" : ""}`}
                  >
                    UNO{unoArmed ? " ✓" : "!"}
                    <span className="sr-only">{unoWindowMine ? ", declare now before the next player starts" : unoArmed ? ", will be called with your next card" : ", call it with your next card"}</span>
                  </button>
                </motion.div>
              ) : null}
              {catchable ? (
                <motion.div key="catch" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                  <Button variant="primary" onClick={() => onAction({ type: "CATCH_UNO", targetId: catchable })} disabled={busy}>
                    Catch {nameOf(catchable)}: no UNO
                  </Button>
                </motion.div>
              ) : null}
            </AnimatePresence>
            {myTurn && selected && playable.has(selected) && !drawn ? (
              <Button variant="primary" onClick={() => play(hand.find((c) => c.id === selected)!)} disabled={busy}>
                Play selected
              </Button>
            ) : null}
          </div>

          {me ? (
            <Hand
              cards={hand}
              playable={playable}
              myTurn={myTurn}
              selectedId={selected}
              draggingId={drag?.kind === "hand" ? (drag.card?.id ?? null) : null}
              onPointerDownCard={(card, e) => startDrag("hand", card, e)}
              onActivate={activate}
              animate={animate}
              dealing={dealing}
            />
          ) : (
            <p className="py-8 text-center text-muted">You are spectating. Hands stay hidden.</p>
          )}

          {mePlayer ? (
            <div className="safe-x mt-1 flex items-center justify-center gap-2.5 text-[13px]">
              <Avatar avatar={seats[mePlayer.id]?.avatar ?? "red-oval"} name={mePlayer.name} size={24} />
              <span className="font-medium">{mePlayer.name}</span>
              <span className="num text-muted">{mePlayer.score} points</span>
              {myTurn && remaining !== null && mode === "online" && live ? <span className={`num ${remaining < 8000 ? "text-negative" : "text-muted"}`}>· {Math.ceil(remaining / 1000)}s</span> : null}
              {view.dealerId === mePlayer.id ? <span className="rounded-full bg-raised px-1.5 text-[11px] text-muted">Dealer</span> : null}
            </div>
          ) : null}
        </section>

        {drag ? (
          <motion.div
            layoutId={drag.card && animate ? `card-${drag.card.id}` : undefined}
            className="pointer-events-none fixed left-0 top-0 z-[60] will-change-transform"
            style={{ x: gx, y: gy, rotate: drag.parked ? 0 : ghostTilt, width: drag.w }}
            initial={{ scale: 1 }}
            animate={{ scale: drag.parked ? 1 : drag.over ? 1.12 : 1.07 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            aria-hidden
          >
            <div className="drop-shadow-[0_18px_24px_rgb(0_0_0/0.55)]">{drag.card ? <CardFace card={drag.card} width="100%" decorative /> : <CardBack width="100%" />}</div>
          </motion.div>
        ) : null}

        <div aria-live="polite" className="sr-only">
          {myTurn && live ? "Your turn. " : ""}
          {announce}
        </div>
      </div>

      {/* Decisions */}
      <ColorPicker open={Boolean(colorFor)} counts={counts} onCancel={() => setColorFor(null)} onPick={(c) => { sendPlay(colorFor!, c); setColorFor(null); }} />
      <ColorPicker open={myTurn && (view.phase === "CHOOSING_INITIAL_COLOR" || view.phase === "AWAITING_WILD_COLOR") && !colorFor} counts={counts} onPick={(c) => onAction({ type: "CHOOSE_COLOR", color: c })} />
      <ChallengeDialog open={myTurn && view.phase === "AWAITING_DRAW_FOUR_RESPONSE"} offender={offender} busy={busy} onAccept={() => onAction({ type: "ACCEPT_DRAW_FOUR" })} onChallenge={() => onAction({ type: "CHALLENGE_DRAW_FOUR" })} />
      <RevealDialog reveal={reveal} offender={reveal ? nameOf(reveal.offenderId) : ""} onClose={() => setRevealSeen(view.version)} />
      <Dialog open={Boolean(bluff)} onOpenChange={(o) => !o && setBluff(null)} title="Play it as a bluff?" description={`You hold a ${view.activeColor ? COLOR_LABEL[view.activeColor] : "matching"} card, so this Wild Draw Four is a bluff. If the next player challenges, you draw 4.`}>
        <div className="flex gap-2.5">
          <Button className="flex-1" onClick={() => setBluff(null)}>
            Cancel
          </Button>
          <Button variant="primary" className="flex-1" onClick={() => { setColorFor(bluff); setBluff(null); }}>
            Bluff
          </Button>
        </div>
      </Dialog>
      <RoundDialog view={view} seats={seats} meId={meId} deadline={deadline} busy={busy} onNext={mePlayer && mePlayer.status === "active" ? () => onAction({ type: "START_NEXT_ROUND" }) : null} />
      <MatchDialog view={view} seats={seats} meId={meId} onPlayAgain={onPlayAgain} playAgainLabel={playAgainLabel} onLeave={onLeave} />
      <Dialog open={scores} onOpenChange={setScores} title={`Scores · first to ${view.targetScore}`}>
        <ScoreTable view={view} seats={seats} rows={view.players.slice().sort((a, b) => b.score - a.score)} />
        {view.roundResults.length ? (
          <p className="mt-4 text-[13px] text-muted">
            {view.roundResults.map((r) => `Round ${r.round}: ${nameOf(r.winnerId)} +${r.points}`).join(" · ")}
          </p>
        ) : null}
      </Dialog>
      <Dialog open={confirmLeave} onOpenChange={setConfirmLeave} title={mode === "online" ? "Forfeit the match?" : "Leave this game?"} description={mode === "online" ? "Your seat is given up and the match counts as a loss. Other players carry on." : "Your game is saved on this device. You can resume it from Play vs bots."}>
        <div className="flex gap-2.5">
          <Button className="flex-1" onClick={() => setConfirmLeave(false)}>
            Stay
          </Button>
          <Button variant="danger" className="flex-1" onClick={() => { setConfirmLeave(false); onLeave(); }}>
            {mode === "online" ? "Forfeit" : "Leave"}
          </Button>
        </div>
      </Dialog>
    </LayoutGroup>
  );
}
