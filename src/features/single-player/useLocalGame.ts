"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/Toast";
import type { SeatMeta } from "@/components/game/types";
import { AVATARS } from "@/components/ui/Avatar";
import { BOT_NAMES, botAction, botDelay, emptyMemory, observe, type BotLevel, type BotMemory } from "@/lib/game/bots";
import { actorIndex, applyAction, createMatch } from "@/lib/game/engine";
import { ownerSwap, type OwnerFace, type OwnerGiveMode } from "@/lib/game/owner";
import { projectEvents, projectPrivate, projectPublic } from "@/lib/game/projections";
import { parseState } from "@/lib/game/serialization";
import { secureRng } from "@/lib/game/shuffle";
import { ROUND_BREAK_SECONDS, TURN_SECONDS } from "@/lib/game/constants";
import type { Actor, GameAction, GameEvent, GameMode, GameState } from "@/lib/game/types";
import { getBrowserClient } from "@/lib/supabase/client";

export const LOCAL_KEY = "uno.local.v1";
export const YOU = "you";

export interface LocalConfig {
  opponents: number;
  level: BotLevel;
  name: string;
  avatar: string;
  /** Missing on saves made before No Mercy existed. */
  mode?: GameMode;
}
export interface LocalSave {
  v: 1;
  matchId: string;
  config: LocalConfig;
  seats: Record<string, SeatMeta>;
  state: GameState;
  memory: Record<string, BotMemory>;
  recorded: boolean;
  /** Epoch ms at which your current decision expires; null on bot turns and between rounds. */
  turnDeadline?: number | null;
  /** Epoch ms at which the round break ends and the next round is dealt. */
  roundDeadline?: number | null;
}

/** Local games are timed only while the decision is yours. */
function humanDeadline(s: GameState, now = Date.now()): number | null {
  if (s.phase === "MATCH_FINISHED" || s.phase === "ROUND_FINISHED") return null;
  const idx = actorIndex(s);
  return idx !== null && s.players[idx].id === YOU ? now + TURN_SECONDS * 1000 : null;
}

/** The break between rounds runs on the same real clock as an online table. */
function humanBreak(s: GameState, now = Date.now()): number | null {
  return s.phase === "ROUND_FINISHED" ? now + ROUND_BREAK_SECONDS * 1000 : null;
}

export function newLocalGame(config: LocalConfig): LocalSave {
  const bots = Array.from({ length: config.opponents }, (_, i) => ({ id: `bot-${i + 1}`, name: BOT_NAMES[i] }));
  const { state } = createMatch([{ id: YOU, name: config.name }, ...bots], secureRng, { mode: config.mode ?? "classic" });
  const pool = AVATARS.filter((a) => a !== config.avatar);
  const seats: Record<string, SeatMeta> = { [YOU]: { avatar: config.avatar, isBot: false, connected: null } };
  bots.forEach((b, i) => (seats[b.id] = { avatar: pool[(i * 5 + 2) % pool.length], isBot: true, botLevel: config.level, connected: null }));
  return {
    v: 1,
    matchId: crypto.randomUUID(),
    config,
    seats,
    state,
    memory: Object.fromEntries(bots.map((b) => [b.id, emptyMemory()])),
    recorded: false,
    turnDeadline: humanDeadline(state),
    roundDeadline: humanBreak(state),
  };
}

export function loadLocal(): LocalSave | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null");
    if (!raw || raw.v !== 1) return null;
    const state = parseState(raw.state);
    if (!state) return null;
    // A save from before timers, or one that was closed mid-turn, starts its clock again on open.
    return {
      ...raw,
      state,
      turnDeadline: typeof raw.turnDeadline === "number" ? raw.turnDeadline : humanDeadline(state),
      roundDeadline: typeof raw.roundDeadline === "number" ? raw.roundDeadline : humanBreak(state),
    };
  } catch {
    return null;
  }
}
export const saveLocal = (s: LocalSave) => localStorage.setItem(LOCAL_KEY, JSON.stringify(s));

const STATS_KEY = "uno.offline-stats.v1";
export interface OfflineStats {
  played: number;
  won: number;
  lost: number;
  roundsWon: number;
  points: number;
  currentStreak: number;
  longestStreak: number;
}
export function readOfflineStats(): OfflineStats {
  try {
    return { played: 0, won: 0, lost: 0, roundsWon: 0, points: 0, currentStreak: 0, longestStreak: 0, ...JSON.parse(localStorage.getItem(STATS_KEY) ?? "{}") };
  } catch {
    return { played: 0, won: 0, lost: 0, roundsWon: 0, points: 0, currentStreak: 0, longestStreak: 0 };
  }
}

/** Offline results stay apart from online stats; registered users also get them on their profile. */
async function recordOffline(save: LocalSave) {
  const me = save.state.players.find((p) => p.id === YOU)!;
  const won = save.state.winnerId === YOU;
  const s = readOfflineStats();
  const streak = won ? s.currentStreak + 1 : 0;
  localStorage.setItem(
    STATS_KEY,
    JSON.stringify({ played: s.played + 1, won: s.won + (won ? 1 : 0), lost: s.lost + (won ? 0 : 1), roundsWon: s.roundsWon + me.roundsWon, points: s.points + me.score, currentStreak: streak, longestStreak: Math.max(s.longestStreak, streak) }),
  );
  const supabase = getBrowserClient();
  const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
  if (data.user && !data.user.is_anonymous) {
    await fetch("/api/stats/offline", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ matchId: save.matchId, result: won ? "win" : "loss", points: me.score, roundsWon: me.roundsWon }),
    }).catch(() => undefined);
  }
}

/**
 * Single-player orchestration. The shared engine is the only rule authority; bots see only
 * their projections; every accepted state is saved so a refresh resumes the same game.
 */
export function useLocalGame() {
  // Rendered client-only (see LocalGameClient), so storage can be read in the initializer.
  const [save, setSave] = useState<LocalSave | null>(() => (typeof window === "undefined" ? null : loadLocal()));
  const [feed, setFeed] = useState<{ version: number; events: GameEvent[] } | null>(null);
  const saveRef = useRef<LocalSave | null>(save);

  const commit = useCallback((actor: Actor, action: GameAction) => {
    const cur = saveRef.current;
    if (!cur) return false;
    const res = applyAction(cur.state, actor, action, secureRng);
    if (!res.ok) {
      if (actor.kind === "player" && actor.id === YOU) toast(res.message, "error");
      return false;
    }
    const memory = { ...cur.memory };
    for (const id of Object.keys(memory)) memory[id] = observe(memory[id], projectEvents(res.events, id), cur.state.activeColor);
    const next: LocalSave = {
      ...cur,
      state: res.state,
      memory,
      turnDeadline: humanDeadline(res.state),
      roundDeadline: humanBreak(res.state),
    };
    if (res.state.phase === "MATCH_FINISHED" && !cur.recorded) {
      next.recorded = true;
      void recordOffline(next);
    }
    saveRef.current = next;
    saveLocal(next);
    setSave(next);
    setFeed({ version: res.state.version, events: projectEvents(res.events, YOU) });
    return true;
  }, []);

  // Bot turns: UNO catches by any bot first, then the bot whose decision the game awaits.
  useEffect(() => {
    if (!save) return;
    const s = save.state;
    if (s.phase === "MATCH_FINISHED" || s.phase === "ROUND_FINISHED") return;
    const actor = actorIndex(s);
    const bots = s.players.filter((p) => p.id !== YOU && p.status === "active");
    let pick: { id: string; action: GameAction } | null = null;
    for (const b of bots) {
      if (actor !== null && s.players[actor].id === b.id) continue;
      const a = botAction(s, b.id, save.config.level, save.memory[b.id] ?? emptyMemory(), secureRng);
      if (a && (a.type === "CATCH_UNO" || a.type === "DECLARE_UNO")) pick = { id: b.id, action: a };
    }
    if (!pick && actor !== null && s.players[actor].id !== YOU) {
      const id = s.players[actor].id;
      const a = botAction(s, id, save.config.level, save.memory[id] ?? emptyMemory(), secureRng);
      if (a) pick = { id, action: a };
    }
    if (!pick) return;
    const chosen = pick;
    const t = setTimeout(() => commit({ kind: "player", id: chosen.id }, chosen.action), botDelay(save.config.level, secureRng));
    return () => clearTimeout(t);
  }, [save, commit]);

  // Your decision has a real deadline: when it lapses the shared engine resolves the turn
  // exactly as the server does for an online seat (draw, pass, fallback colour).
  useEffect(() => {
    if (!save?.turnDeadline) return;
    const t = setTimeout(() => commit({ kind: "system" }, { type: "HANDLE_TURN_TIMEOUT" }), Math.max(0, save.turnDeadline - Date.now()));
    return () => clearTimeout(t);
  }, [save, commit]);

  // The round break is timed too: after the countdown the next round deals itself.
  useEffect(() => {
    if (!save?.roundDeadline) return;
    const t = setTimeout(() => commit({ kind: "system" }, { type: "START_NEXT_ROUND" }), Math.max(0, save.roundDeadline - Date.now()));
    return () => clearTimeout(t);
  }, [save, commit]);

  const act = useCallback((a: GameAction) => commit({ kind: "player", id: YOU }, a), [commit]);
  /** A choice dialog is open: give the clock a full turn again so reading the dialog costs nothing. */
  const hold = useCallback(() => {
    const cur = saveRef.current;
    if (!cur?.turnDeadline) return;
    const next = { ...cur, turnDeadline: Date.now() + TURN_SECONDS * 1000 };
    saveRef.current = next;
    saveLocal(next);
    setSave(next);
  }, []);
  /** Owner-only: hold any card. Offline games live in this browser, so nothing else can check it. */
  const ownerGive = useCallback((face: OwnerFace, mode: OwnerGiveMode, cardId?: string) => {
    const cur = saveRef.current;
    if (!cur) return;
    const next = ownerSwap(cur.state, YOU, face, mode, cardId);
    if (!next) {
      toast(
        mode === "swap"
          ? "Pick a different card to swap — that one is already in that spot."
          : mode === "replace-hand"
            ? "That card is already all you hold."
            : "That card is already in your hand.",
      );
      return;
    }
    const saved: LocalSave = { ...cur, state: next };
    saveRef.current = saved;
    saveLocal(saved);
    setSave(saved);
  }, []);
  const restart = useCallback((config?: LocalConfig) => {
    const cur = saveRef.current;
    const next = newLocalGame(config ?? cur!.config);
    saveRef.current = next;
    saveLocal(next);
    setSave(next);
    setFeed(null);
  }, []);
  const abandon = useCallback(() => {
    localStorage.removeItem(LOCAL_KEY);
    saveRef.current = null;
    setSave(null);
  }, []);

  return {
    loaded: true,
    save,
    view: save ? projectPublic(save.state) : null,
    me: save ? projectPrivate(save.state, YOU) : null,
    deadline: save?.turnDeadline ?? null,
    breakDeadline: save?.roundDeadline ?? null,
    feed,
    act,
    hold,
    ownerGive,
    restart,
    abandon,
  };
}
