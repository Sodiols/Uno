"use client";
import { ArrowLeft, Sparkles, Trophy, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { COLOR_LABEL, DISCONNECT_GRACE_SECONDS, TURN_SECONDS } from "@/lib/game/constants";
import { assetKey, cardName, createDeck } from "@/lib/game/deck";
import { playableIds, stackableIds } from "@/lib/game/projections";
import { isDrawFourLegal } from "@/lib/game/rules";
import type { Card, CardColor, GameEvent } from "@/lib/game/types";
import { playSound } from "@/lib/sound";
import { toast } from "@/components/ui/Toast";
import { useSettings } from "@/stores/settings";
import { useOwnerMode } from "@/hooks/useOwnerMode";
import { CardBack, CardFace } from "./CardFace";
import { DirectionDial } from "./DirectionDial";
import { ChallengeDialog, ColorPicker, MatchDialog, RevealDialog, RoundDialog, ScoreTable } from "./Dialogs";
import { Hand, sortHand } from "./Hand";
import { DrawStackDialog, SwapTargetDialog } from "./NoMercyDialogs";
import { OwnerCards } from "./OwnerCards";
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

/** The shared turn clock: a depleting ring and seconds, visible to everyone at the table. */
function TurnClock({ remaining, myTurn, name, waiting }: { remaining: number; myTurn: boolean; name: string | null; waiting: boolean }) {
  const secs = Math.max(0, Math.ceil(remaining / 1000));
  // This is the only clock on the board, so it carries the warning in shape as well as colour.
  const urgent = !waiting && remaining > 0 && remaining <= 5_000;
  const frac = Math.max(0, Math.min(1, remaining / (TURN_SECONDS * 1000)));
  return (
    <span
      role="timer"
      aria-label={waiting ? "Waiting for the server" : myTurn ? `Your turn: ${secs} seconds left` : `${name ?? "The current player"}: ${secs} seconds left`}
      className={`flex shrink-0 items-center gap-1 rounded-full py-1 pl-1.5 pr-2 text-[12px] font-bold tabular-nums transition-colors duration-300 md:text-[13px] ${
        urgent ? "bg-[#D6222D] text-white ring-2 ring-[#ff8a8a]" : myTurn ? "bg-white text-black" : "bg-raised text-white"
      }`}
    >
      <svg viewBox="0 0 32 32" className="size-4 -rotate-90" aria-hidden>
        <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${frac * 81.68} 81.68`}
        />
      </svg>
      {urgent ? (
        <span aria-hidden className="grid size-3.5 shrink-0 place-items-center rounded-full bg-white/30 text-[9px] leading-none">
          !
        </span>
      ) : null}
      <span className="num">{waiting ? "…" : `${secs}s`}</span>
    </span>
  );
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
    case "DRAW_STACK_PLAYED":
      return `${who(e.playerId)} stacked ${cardName(e.card)}: +${e.amount}.`;
    case "DRAW_STACK_TAKEN":
      return `${who(e.playerId)} took ${e.amount} cards.`;
    case "HANDS_SWAPPED":
      return `${who(e.playerId)} swapped hands with ${name(e.withId)}.`;
    case "HANDS_PASSED":
      return "Everyone passed their hand on.";
    case "DISCARDS_MADE":
      return `${who(e.playerId)} discarded ${e.count} more ${e.count === 1 ? "card" : "cards"}.`;
    case "PLAYER_ELIMINATED":
      return `${name(e.playerId)} is out: 25 cards in hand.`;
    case "ROULETTE_SPUN":
      return `${who(e.playerId)} chose ${COLOR_LABEL[e.color]} and drew ${e.count}.`;
    case "DIRECTION_CHANGED":
      return `Play now goes ${e.direction === 1 ? "clockwise" : "counter-clockwise"}.`;
    case "TURN_TIMED_OUT":
      return e.playerId === meId ? "Your time ran out, so no card was played." : `${who(e.playerId)} ran out of time.`;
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

export function GameBoard({ mode, view, me, seats, onAction, busy, deadline, breakDeadline, feed, connection, forfeitAt, onLeave, onPlayAgain, playAgainLabel, onOwnerGive, onTurnHold }: BoardProps) {
  const settings = useSettings();
  // For-fun tools belong to the owner's own seat. Online, the server re-checks the account and
  // only ever swaps cards in the seat that account holds.
  const owner = useOwnerMode();
  const ownerTools = owner && Boolean(onOwnerGive);
  const meId = me?.playerId ?? null;
  const myTurn = view.actorId !== null && view.actorId === meId;
  const playable = useMemo(() => (me ? playableIds(view, me) : new Set<string>()), [view, me]);
  const hand = useMemo(() => (me ? (settings.autoSort ? sortHand(me.hand) : me.hand) : []), [me, settings.autoSort]);
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? "Someone";
  const animate = settings.cardAnimations;

  const [selected, setSelected] = useState<string | null>(null);
  const [colorFor, setColorFor] = useState<Card | null>(null);
  const [stackFor, setStackFor] = useState<Card | null>(null);
  const [bluff, setBluff] = useState<Card | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [scores, setScores] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [revealSeen, setRevealSeen] = useState<number | null>(null);
  const [unoArmed, setUnoArmed] = useState(false);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300));
    const id = idle(() => {
      for (const c of createDeck(view.mode)) if (c.id.endsWith("-1")) new Image().src = `/assets/cards/webp/${assetKey(c)}.webp`;
    });
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id as number);
  }, [view.mode]);

  // Per-version UI state resets during render (React's "adjust state on prop change" pattern).
  const [drag, setDrag] = useState<{ kind: "hand" | "draw"; card: Card | null; w: number; over: boolean; parked: boolean; live: boolean } | null>(null);
  // The ghost follows the pointer through motion values: no React render per pointer move.
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);
  const ghostTilt = useSpring(useTransform(useVelocity(gx), [-1800, 0, 1800], [-14, 0, 14], { clamp: true }), { stiffness: 260, damping: 22 });
  const [seenVersion, setSeenVersion] = useState(view.version);
  if (seenVersion !== view.version) {
    setSeenVersion(view.version);
    setSelected(null);
    setDrag(null);
    // A decision the table moved past (a timed-out turn, a catch) must not leave its dialog open.
    setColorFor(null);
    setStackFor(null);
    setBluff(null);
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
      else if (e.type === "PLAYER_ELIMINATED") add(e.playerId, "Out");
      else if (e.type === "HANDS_SWAPPED") add(e.playerId, "Swapped");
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
    // A lapsed turn says what did not happen, so nobody hunts for the card they meant to play.
    if (feed.events.some((e) => e.type === "TURN_TIMED_OUT" && e.playerId === meId) && !feed.events.some((e) => e.type === "PLAYER_LEFT" && e.playerId === meId))
      toast("Your time ran out, so no card was played.");
    if (myTurn) playSound("turn");
  }, [feed, myTurn, meId]);

  const live = view.phase !== "ROUND_FINISHED" && view.phase !== "MATCH_FINISHED" && view.phase !== "ABANDONED";
  const anyAway = Object.values(seats).some((s) => s.connected === false);
  const now = useNow(Boolean(deadline) || Boolean(breakDeadline) || connection !== "live" || anyAway);
  const forfeitIn = forfeitAt ? Math.max(0, Math.ceil((forfeitAt - now) / 1000)) : null;
  const remaining = deadline ? Math.max(0, deadline - now) : null;
  const secs = remaining === null ? null : Math.max(0, Math.ceil(remaining / 1000));
  const progress = remaining !== null && view.phase !== "ROUND_FINISHED" ? Math.min(1, remaining / (TURN_SECONDS * 1000)) : null;
  // Local play pauses the clock (and its real deadline) while you pick a colour or confirm a
  // bluff. Online the server clock is authoritative, so that choice stays a timed decision and
  // the clock stays visible.
  const choiceOpen = Boolean(colorFor) || Boolean(bluff);
  const clockPaused = choiceOpen && Boolean(onTurnHold);
  const actorAway = !myTurn && Boolean(view.actorId && seats[view.actorId]?.connected === false);
  const waitingForServer = remaining === 0 && connection === "live";
  /** Seconds until a disconnected opponent is removed from this match. */
  const seatForfeitIn = (id: string) => {
    const m = seats[id];
    if (!m || m.connected !== false || m.lastSeenAt == null) return null;
    return Math.max(0, Math.ceil((m.lastSeenAt + DISCONNECT_GRACE_SECONDS * 1000 - now) / 1000));
  };

  useEffect(() => {
    if (choiceOpen) onTurnHold?.();
  }, [choiceOpen, onTurnHold]);

  // Whose turn it will be after this one: the seat after the actor in the play direction.
  const nextUpId = useMemo(() => {
    if (!view.actorId || !live) return null;
    const n = view.players.length;
    const at = view.players.findIndex((p) => p.id === view.actorId);
    if (at < 0 || n < 2) return null;
    for (let step = 1; step <= n; step++) {
      const idx = ((at + view.direction * step) % n + n) % n;
      if (view.players[idx].status === "active") return view.players[idx].id;
    }
    return null;
  }, [view, live]);
  const youAreNext = Boolean(meId && nextUpId === meId && !myTurn && live && view.phase === "AWAITING_ACTION" && !view.drawFour);

  // Your own clock, in the tab, so a game left in the background still calls you back.
  const baseTitle = useRef("");
  useEffect(() => {
    baseTitle.current = document.title;
  }, []);
  useEffect(() => {
    if (!live) return;
    if (myTurn && secs !== null) document.title = `${secs}s \u00b7 Your turn \u2014 UNO`;
    else if (youAreNext) document.title = "You're next \u2014 UNO";
    return () => {
      document.title = baseTitle.current;
    };
  }, [live, myTurn, secs, youAreNext]);

  // A last-five-seconds warning that is spoken, not just red: the live region changes only at
  // 5, 3 and 1, so a screen reader gets a handful of clear announcements rather than a second-by-
  // second count.
  const warning =
    !myTurn || !live || secs === null || secs > 5
      ? null
      : secs === 0
        ? "Time is up. Waiting for the table\u2026"
        : secs === 5 || secs === 3 || secs === 1
          ? `${secs} second${secs === 1 ? "" : "s"} left to play your turn.`
          : null;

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
    const w = rect.width;
    let moved = false;
    let wasOver = false;
    let done = false;

    // The ghost is mounted on the press, invisible, exactly over the card it came from. The first
    // pointer move then paints a card already under the finger, with no mount render in the way.
    gx.set(rect.left);
    gy.set(rect.top);
    setDrag({ kind, card, w, over: false, parked: false, live: false });

    const atTarget = (x: number, y: number) => (kind === "hand" ? inside(pileRef.current, x, y, 44) : inside(handAreaRef.current, x, y));

    const move = (ev: PointerEvent) => {
      if (done) return;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      gx.set(ev.clientX - dx);
      gy.set(ev.clientY - dy);
      const over = atTarget(ev.clientX, ev.clientY);
      if (!moved) {
        moved = true;
        wasOver = over;
        setDrag((d) => (d ? { ...d, live: true, over } : d));
      } else if (over !== wasOver) {
        wasOver = over;
        setDrag((d) => (d ? { ...d, over } : d));
      }
    };
    const stop = () => {
      done = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
    };
    const end = (ev: PointerEvent) => {
      if (done) return;
      stop();
      if (!moved) {
        setDrag(null);
        // Tap selects, double-tap plays (drag also plays); a tap on the pile draws.
        if (kind === "hand" && card) {
          const now = performance.now();
          const double = lastTap.current?.id === card.id && now - lastTap.current.at < 300;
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
      if (!card) return setDrag(null);
      if (!inside(pileRef.current, ev.clientX, ev.clientY, 44)) return setDrag(null);
      if (!myTurn || !playable.has(card.id)) {
        setDrag(null);
        toast(myTurn ? "That card does not match the pile." : "Wait for your turn.");
        return;
      }
      if (card.color === null) {
        setDrag(null);
        return play(card);
      }
      // The play is committed now; the ghost hands off to the pile card through its shared
      // layoutId, so the card flies from the finger to the pile instead of hanging there.
      setDrag((d) => (d ? { ...d, parked: true } : d));
      setTimeout(() => setDrag((d) => (d?.parked ? null : d)), 1800);
      sendPlay(card);
    };
    const cancel = () => {
      if (done) return;
      stop();
      setDrag(null);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
  };

  const opponents = useMemo(() => {
    const seat = view.players.findIndex((p) => p.id === meId);
    const n = view.players.length;
    const start = seat < 0 ? 0 : seat + 1;
    return Array.from({ length: seat < 0 ? n : n - 1 }, (_, i) => view.players[(start + i) % n]);
  }, [view.players, meId]);

  // Seats sit on the far rail. Up to six follow one shallow arc; a bigger table splits into two
  // arcs so seven to ten seats never pile up on a single line on a narrow laptop or tablet.
  const seatSpots = useMemo(() => {
    const n = opponents.length;
    // Keep every seat's centre inside the rail so a wide seat never hangs off the edge.
    const clampX = (x: number) => Math.min(90, Math.max(10, x));
    if (n <= 6) {
      return opponents.map((_, i) => {
        const theta = Math.PI + ((i + 1) * Math.PI) / (n + 1);
        return { left: clampX(50 + 44 * Math.cos(theta)), top: Math.max(8, 50 + 46 * Math.sin(theta)) };
      });
    }
    const split = Math.ceil(n / 2);
    const spots: { left: number; top: number }[] = [];
    [opponents.slice(0, split), opponents.slice(split)].forEach((row, r) => {
      row.forEach((_, i) => {
        const spread = row.length > 1 ? 80 / (row.length - 1) : 0;
        spots.push({ left: clampX(50 + (i - (row.length - 1) / 2) * spread), top: r === 0 ? 8 : 23 });
      });
    });
    return spots;
  }, [opponents]);
  const mePlayer = view.players.find((p) => p.id === meId) ?? null;
  const top = view.topCard;
  const under = view.recentDiscards.slice(-3, -1);
  const unoWindowMine = view.unoWindow?.playerId === meId && !view.unoWindow.declared && hand.length === 1;
  const canArmUno = myTurn && hand.length === 2 && (view.phase === "AWAITING_ACTION" || view.phase === "AWAITING_DRAWN_CARD_DECISION");
  const catchable = view.unoWindow && !view.unoWindow.declared && view.unoWindow.playerId !== meId && meId && mePlayer?.status === "active" ? view.unoWindow.playerId : null;
  const drawn = me?.drawnCardId ? me.hand.find((c) => c.id === me.drawnCardId) : null;
  const stackable = me ? [...stackableIds(view, me)] : [];
  const stackCards = me ? me.hand.filter((c) => stackable.includes(c.id)) : [];
  // No Mercy: drawing is only allowed when no card matches.
  const canDraw = myTurn && view.phase === "AWAITING_ACTION" && !busy && (view.mode !== "no-mercy" || playable.size === 0);
  const actorName = view.actorId ? (view.actorId === meId ? "You" : nameOf(view.actorId)) : null;
  const myStatus = colorFor
    ? "Choose a colour"
    : bluff
      ? "Confirm the wild card"
      : view.phase === "AWAITING_DRAW_STACK"
        ? `Stack a +${view.drawStack?.value ?? 4} or take ${view.drawStack?.amount ?? 4}`
        : view.phase === "AWAITING_SWAP_TARGET"
          ? "Pick a hand to swap with"
          : view.phase === "AWAITING_ROULETTE_COLOR"
            ? "Choose the roulette colour"
            : view.phase === "AWAITING_DRAWN_CARD_DECISION"
              ? view.mode === "no-mercy"
                ? "Play the card you drew"
                : "Play the card you drew, or keep it"
              : view.phase === "AWAITING_DRAW_FOUR_RESPONSE"
                ? "Accept or challenge"
                : view.phase === "CHOOSING_INITIAL_COLOR" || view.phase === "AWAITING_WILD_COLOR"
                  ? "Choose a colour"
                  : "Your turn";
  const status = !live
    ? view.phase === "ROUND_FINISHED"
      ? "Round over"
      : "Match over"
    : myTurn
      ? myStatus
      : view.phase === "AWAITING_DRAW_FOUR_RESPONSE"
        ? `${actorName} is deciding on the Wild Draw Four`
        : view.phase === "AWAITING_DRAW_STACK"
          ? `${actorName} faces a +${view.drawStack?.amount ?? 0}`
          : view.phase === "AWAITING_SWAP_TARGET"
            ? `${actorName} is picking a hand to swap`
            : view.phase === "AWAITING_ROULETTE_COLOR"
              ? `${actorName} is choosing the roulette colour`
              : view.phase === "CHOOSING_INITIAL_COLOR" || view.phase === "AWAITING_WILD_COLOR"
                ? `${actorName} is choosing a colour`
                : `${actorName}'s turn`;

  const offender = view.drawFour ? nameOf(view.drawFour.offenderId) : "";
  const reveal = me?.challengeReveal && revealSeen !== view.version ? me.challengeReveal : null;

  return (
    <LayoutGroup>
      {/* One column, capped on wide displays so the table stays a table and the hand stays a fan. */}
      <div className="safe-t mx-auto flex h-[100dvh] w-full max-w-[1600px] flex-col overflow-hidden bg-ground">
        {/* Header */}
        <header className="safe-x flex h-12 shrink-0 items-center justify-between gap-2 md:h-14">
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => (settings.confirmLeave && live ? setConfirmLeave(true) : onLeave())}>
            <ArrowLeft size={16} /> Leave
          </Button>
          <div className="flex min-w-0 items-center justify-center gap-2">
            <p className="min-w-0 truncate text-center text-[13px] font-medium md:text-[14px]" aria-hidden>
              <span className="hidden text-muted sm:inline">Round {view.round} · </span>
              {status}
            </p>
            {youAreNext ? (
              <span className="shrink-0 rounded-full bg-[#F5D523] px-2 py-1 text-[11px] font-bold text-black md:text-[12px]">You&apos;re next</span>
            ) : null}
            {live && remaining !== null && !clockPaused ? (
              actorAway ? (
                <span className="shrink-0 rounded-full bg-[#3a1418] px-2 py-1 text-[11px] font-semibold text-white md:text-[12px]" title="This player is not connected">
                  Away
                </span>
              ) : (
                <TurnClock remaining={remaining} myTurn={myTurn} name={actorName} waiting={waitingForServer} />
              )
            ) : null}
            {clockPaused ? <span className="shrink-0 rounded-full bg-raised px-2 py-1 text-[11px] font-semibold text-white md:text-[12px]">Choosing…</span> : null}
          </div>
          <div className="flex shrink-0 items-center">
            {ownerTools ? (
              <button type="button" onClick={() => setOwnerOpen(true)} aria-label="For fun: choose your cards" className="grid size-9 place-items-center rounded-full text-[#c6f24e] hover:bg-raised md:size-10">
                <Sparkles size={17} />
              </button>
            ) : null}
            <button type="button" onClick={() => settings.set({ muted: !settings.muted })} aria-label={settings.muted ? "Unmute sound" : "Mute sound"} className="grid size-9 place-items-center rounded-full text-[#bbb] hover:bg-raised hover:text-white md:size-10">
              {settings.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" onClick={() => setScores(true)} aria-label="Scores" className="grid size-9 place-items-center rounded-full text-[#bbb] hover:bg-raised hover:text-white md:size-10">
              <Trophy size={17} />
            </button>
          </div>
        </header>

        {/* Phone: opponents in one scrollable strip */}
        <div className="no-scrollbar safe-x flex shrink-0 gap-2 overflow-x-auto pb-1.5 pt-0.5 md:hidden [@media(max-height:560px)]:pb-1 [@media(max-height:560px)]:pt-0" aria-label="Opponents">
          {opponents.map((p) => (
            <Seat
              key={p.id}
              player={p}
              meta={seats[p.id] ?? { avatar: "red-oval", isBot: false, connected: null }}
              active={view.currentPlayerId === p.id && live}
              isDealer={false}
              compact
              bursts={bursts[p.id] ?? []}
              progress={view.currentPlayerId === p.id ? progress : null}
              forfeitIn={seatForfeitIn(p.id)}
            />
          ))}
        </div>

        {/* Table: a wooden rail around green felt; opponents sit on the rail */}
        <section aria-label="Table" className="relative min-h-[170px] flex-1 [@media(max-height:560px)]:min-h-[120px]">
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
            {opponents.map((p, i) => (
              <div
                key={p.id}
                className="absolute z-10 -translate-x-1/2 -translate-y-1/2 lg:scale-110 xl:scale-[1.16]"
                style={{ left: `${seatSpots[i]?.left ?? 50}%`, top: `${seatSpots[i]?.top ?? 8}%` }}
              >
                <Seat
                  player={p}
                  meta={seats[p.id] ?? { avatar: "red-oval", isBot: false, connected: null }}
                  active={view.currentPlayerId === p.id && live}
                  isDealer={view.dealerId === p.id}
                  compact={opponents.length > 5}
                  bursts={bursts[p.id] ?? []}
                  progress={view.currentPlayerId === p.id ? progress : null}
                  forfeitIn={seatForfeitIn(p.id)}
                />
              </div>
            ))}
          </div>

          <div className="absolute inset-0 grid place-items-center [--pile-w:clamp(64px,min(20vw,13dvh),118px)] sm:[--pile-w:clamp(70px,min(17vw,14dvh),132px)] md:[--pile-w:clamp(84px,min(9.5vw,17dvh),150px)] lg:[--pile-w:clamp(94px,min(8.5vw,17dvh),168px)] 2xl:[--pile-w:clamp(104px,min(7.5vw,17dvh),188px)]">
            <div className="relative flex flex-col items-center">
              <div className="flex items-center gap-[clamp(18px,4.5vw,64px)]">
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
                    initial={animate ? { opacity: 0, scale: 1.1, rotate: -10 } : false}
                    animate={{ opacity: 1, scale: 1, rotate: tilt(top.id) / 3 }}
                    transition={animate ? { type: "spring", stiffness: 660, damping: 38, mass: 0.6, opacity: { duration: 0.1 } } : { duration: 0 }}
                    className="relative"
                  >
                    <CardFace card={top} width="var(--pile-w)" decorative />
                  </motion.div>
                  {drag?.kind === "hand" && drag.over ? (
                    <span className={`absolute -inset-2 rounded-[16%] border-[3px] border-dashed ${drag.card && myTurn && playable.has(drag.card.id) ? "border-white" : "border-[#ff6b6b]"}`} aria-hidden />
                  ) : null}
                </div>
              </div>
              <AnimatePresence mode="popLayout">
                {live && view.currentPlayerId ? (
                  <motion.div
                    key={view.currentPlayerId + view.phase}
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 520, damping: 34 }}
                    className={`mt-5 flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full py-1 pl-1 pr-2 text-[13px] font-semibold shadow-[0_8px_24px_rgb(0_0_0/0.4)] md:mt-8 md:text-[14px] [@media(max-height:560px)]:mt-3 ${myTurn ? "bg-white text-black" : "bg-black/55 text-white"}`}
                    role="status"
                  >
                    <Avatar avatar={seats[view.actorId ?? view.currentPlayerId]?.avatar ?? "red-oval"} name={nameOf(view.actorId ?? view.currentPlayerId)} size={26} />
                    <span className="truncate">{status}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <div
                className="mt-2 flex items-stretch overflow-hidden rounded-full bg-black/45 text-[12px] ring-1 ring-white/10 md:text-[13px]"
                role="group"
                aria-label={`Play goes ${view.direction === 1 ? "clockwise" : "counter-clockwise"} around the table`}
              >
                <span className="flex items-center gap-1.5 py-1.5 pl-3 pr-2.5">
                  <span className="size-3 shrink-0 rounded-full ring-1 ring-white/40 transition-colors duration-500" style={{ background: view.activeColor ? RIM[view.activeColor] : "#444" }} aria-hidden />
                  <span className="whitespace-nowrap">{view.activeColor ? COLOR_LABEL[view.activeColor] : "Colour to be chosen"}</span>
                </span>
                <span className="my-1.5 w-px shrink-0 bg-white/15" aria-hidden />
                <span className="flex items-center gap-1.5 py-1 pl-2 pr-2.5 text-white/80">
                  <DirectionDial direction={view.direction} animate={animate} />
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={view.direction}
                      initial={animate ? { opacity: 0, y: 3 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.16 }}
                      className="whitespace-nowrap"
                    >
                      {view.direction === 1 ? "Clockwise" : "Counter-clockwise"}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </div>
            </div>
          </div>
          {connection !== "live" ? (
            <div role="status" aria-live="off" className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-[#3a1418] px-4 py-1.5 text-[13px]">
              {connection === "reconnecting" ? "Reconnecting…" : "Offline."}
              {forfeitIn === null
                ? " Your seat is safe until the server hears from you."
                : forfeitIn > 20
                  ? ` Your seat is at risk if this lasts much longer.`
                  : forfeitIn > 0
                    ? ` You forfeit the match in ${forfeitIn}s.`
                    : " Forfeiting this match now…"}
            </div>
          ) : null}
        </section>

        {/* Local player */}
        <section
          ref={handAreaRef}
          aria-label="Your area"
          className={`safe-b relative shrink-0 transition-[background-color,box-shadow] duration-500 ${myTurn && live ? "bg-white/[0.04] shadow-[inset_0_3px_0_rgb(255_255_255/0.85),0_-18px_40px_-20px_rgb(255_255_255/0.35)]" : ""}`}
        >
          <div className="safe-x flex min-h-[42px] flex-wrap items-center justify-center gap-2 md:min-h-12">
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
                  {playable.size > 0
                    ? "Your turn: drag a lit card to the pile, or double-tap it"
                    : view.mode === "no-mercy"
                      ? "No match: tap the deck and draw until you can play"
                      : "No match: tap the deck to draw"}
                </motion.p>
              ) : null}
              {drawn && myTurn ? (
                <motion.div key="drawn" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2">
                  <span className="text-[13px] text-muted">You drew {cardName(drawn)}.</span>
                  <Button variant="primary" onClick={() => play(drawn)} disabled={busy}>
                    Play it
                  </Button>
                  {view.mode === "no-mercy" ? null : (
                    <Button onClick={() => onAction({ type: "PASS_DRAWN_CARD" })} disabled={busy}>
                      Keep, end turn
                    </Button>
                  )}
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
              draggingId={drag?.kind === "hand" && drag.live ? (drag.card?.id ?? null) : null}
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
              {view.dealerId === mePlayer.id ? <span className="rounded-full bg-raised px-1.5 text-[11px] text-muted">Dealer</span> : null}
            </div>
          ) : null}
        </section>

        {drag ? (
          <motion.div
            layoutId={drag.live && drag.card && animate ? `card-${drag.card.id}` : undefined}
            className="pointer-events-none fixed left-0 top-0 z-[60] will-change-transform"
            style={{ x: gx, y: gy, rotate: drag.parked ? 0 : ghostTilt, width: drag.w }}
            initial={false}
            animate={{ opacity: drag.live ? 1 : 0, scale: drag.parked ? 1 : drag.over ? 1.1 : drag.live ? 1.06 : 1 }}
            transition={{ type: "spring", stiffness: 560, damping: 34, mass: 0.5, opacity: { duration: 0.1 } }}
            aria-hidden
          >
            <div className="drop-shadow-[0_18px_24px_rgb(0_0_0/0.55)]">{drag.card ? <CardFace card={drag.card} width="100%" decorative /> : <CardBack width="100%" />}</div>
          </motion.div>
        ) : null}

        <div aria-live="polite" className="sr-only">
          {myTurn && live ? "Your turn. " : ""}
          {youAreNext ? "You are next. " : ""}
          {warning ?? ""}
          {announce}
        </div>
      </div>

      {/* Decisions */}
      <ColorPicker open={Boolean(colorFor)} counts={counts} onCancel={() => setColorFor(null)} onPick={(c) => { sendPlay(colorFor!, c); setColorFor(null); }} />
      <ColorPicker
        open={Boolean(stackFor)}
        counts={counts}
        onCancel={() => setStackFor(null)}
        onPick={(c) => {
          onAction({ type: "PLAY_STACK", cardId: stackFor!.id, chosenColor: c });
          setStackFor(null);
        }}
      />
      <DrawStackDialog
        open={myTurn && view.phase === "AWAITING_DRAW_STACK" && !stackFor}
        amount={view.drawStack?.amount ?? 0}
        value={view.drawStack?.value ?? 0}
        cards={stackCards}
        busy={busy}
        onStack={(card) => (card.color === null ? setStackFor(card) : onAction({ type: "PLAY_STACK", cardId: card.id }))}
        onTake={() => onAction({ type: "ACCEPT_STACK" })}
      />
      <SwapTargetDialog
        open={myTurn && view.phase === "AWAITING_SWAP_TARGET"}
        view={view}
        seats={seats}
        meId={meId}
        busy={busy}
        onPick={(id) => onAction({ type: "CHOOSE_SWAP_TARGET", targetId: id })}
      />
      <ColorPicker
        open={myTurn && view.phase === "AWAITING_ROULETTE_COLOR" && !colorFor}
        counts={counts}
        onPick={(c) => onAction({ type: "CHOOSE_ROULETTE_COLOR", color: c })}
      />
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
      <RoundDialog view={view} seats={seats} meId={meId} deadline={breakDeadline ?? deadline} busy={busy} onNext={mePlayer && mePlayer.status === "active" ? () => onAction({ type: "START_NEXT_ROUND" }) : null} />
      <MatchDialog view={view} seats={seats} meId={meId} onPlayAgain={onPlayAgain} playAgainLabel={playAgainLabel} onLeave={onLeave} />
      <Dialog open={scores} onOpenChange={setScores} title={`Scores · first to ${view.targetScore}`}>
        <ScoreTable view={view} seats={seats} rows={view.players.slice().sort((a, b) => b.score - a.score)} />
        {view.roundResults.length ? (
          <p className="mt-4 text-[13px] text-muted">
            {view.roundResults.map((r) => `Round ${r.round}: ${nameOf(r.winnerId)} +${r.points}`).join(" · ")}
          </p>
        ) : null}
      </Dialog>
      {ownerTools ? (
        <OwnerCards
          open={ownerOpen}
          onOpenChange={setOwnerOpen}
          top={view.topCard}
          activeColor={view.activeColor}
          hand={me?.hand ?? []}
          online={mode === "online"}
          onGive={(face, giveMode, cardId) => onOwnerGive?.(face, giveMode, cardId)}
        />
      ) : null}
      <Dialog open={confirmLeave} onOpenChange={setConfirmLeave} title={mode === "online" ? "Forfeit the match?" : "Leave this game?"} description={mode === "online" ? "You give up your seat and lose the match, and you leave this room — you cannot rejoin it. Everyone else carries on." : "Your game is saved on this device. You can resume it from Play vs bots."}>
        <div className="flex gap-2.5">
          <Button className="flex-1" onClick={() => setConfirmLeave(false)}>
            Stay
          </Button>
          <Button variant="danger" className="flex-1" onClick={() => { setConfirmLeave(false); onLeave(); }}>
            {mode === "online" ? "Forfeit and leave" : "Leave"}
          </Button>
        </div>
      </Dialog>
    </LayoutGroup>
  );
}
