"use client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatMeta } from "@/components/game/types";
import { toast } from "@/components/ui/Toast";
import type { OwnerFace, OwnerGiveMode } from "@/lib/game/owner";
import type { PrivateView, PublicView } from "@/lib/game/projections";
import { DISCONNECT_GRACE_SECONDS, PRESENCE_SECONDS } from "@/lib/game/constants";
import type { GameAction, GameEvent } from "@/lib/game/types";
import { getBrowserClient } from "@/lib/supabase/client";
import { api, ApiError } from "./api";

interface Snapshot {
  view: PublicView;
  me: PrivateView | null;
  status: "active" | "finished" | "abandoned";
  roomId: string;
  deadline: number | null;
  botDue: number | null;
  seats: Record<string, SeatMeta>;
}

/**
 * Online game state, read through RLS: the public row, our own private view, and seat metadata.
 * Realtime only says "version N exists"; we then refetch. A version gap, a reconnect, or a
 * silent channel all fall back to refetching, so a missed message can never desync the client.
 */
export function useOnlineGame(gameId: string, userId: string | null) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<"not_found" | "forbidden" | null>(null);
  const [feed, setFeed] = useState<{ version: number; events: GameEvent[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<"live" | "reconnecting" | "offline">("live");
  const [online, setOnline] = useState<Set<string>>(new Set());
  // When the server last heard from this seat. A failed heartbeat starts the forfeit countdown.
  const [lastContact, setLastContact] = useState(() => Date.now());
  // The server's own timestamp for our last heartbeat: the countdown is anchored to it so a slow
  // or skewed local clock cannot show a forfeit that is not happening yet.
  const [serverSeen, setServerSeen] = useState<number | null>(null);
  const version = useRef(0);
  const loading = useRef(false);
  const again = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  const refresh = useCallback(async () => {
    const supabase = getBrowserClient();
    if (!supabase || !userId) return;
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      const [game, players, hand] = await Promise.all([
        supabase.from("games").select("public_state, version, status, room_id, turn_deadline, bot_due_at").eq("id", gameId).maybeSingle(),
        supabase.from("game_players").select("player_key, user_id, avatar, is_bot, bot_level, last_seen_at").eq("game_id", gameId),
        supabase.from("player_hands").select("private_view, version").eq("game_id", gameId).maybeSingle(),
      ]);
      if (game.error || players.error) throw new Error("fetch failed");
      if (!game.data) return setError("not_found");
      const v = game.data.version as number;
      if (v < version.current) return; // an older response arriving late
      const prev = version.current;
      version.current = v;
      const now = Date.now();
      const seats: Record<string, SeatMeta> = {};
      for (const p of players.data ?? []) {
        const seen = Date.parse(p.last_seen_at);
        seats[p.player_key] = {
          avatar: p.avatar,
          isBot: p.is_bot,
          botLevel: p.bot_level,
          connected: p.is_bot ? null : now - seen < PRESENCE_SECONDS * 1000,
          lastSeenAt: p.is_bot ? null : seen,
        };
      }
      const mine = (players.data ?? []).find((p) => p.user_id === userId);
      if (mine) setServerSeen(Date.parse(mine.last_seen_at));
      setSnap({
        view: game.data.public_state as PublicView,
        // A hand from an older version than the game row would be stale: refetch shortly.
        me: hand.data && hand.data.version === v ? (hand.data.private_view as PrivateView) : null,
        status: game.data.status,
        roomId: game.data.room_id,
        deadline: game.data.turn_deadline ? Date.parse(game.data.turn_deadline) : null,
        botDue: game.data.bot_due_at ? Date.parse(game.data.bot_due_at) : null,
        seats,
      });
      if (hand.data && hand.data.version !== v) again.current = true;
      if (prev && v > prev) {
        const ev = await supabase.from("game_events").select("version, events").eq("game_id", gameId).gt("version", prev).lte("version", v).order("version");
        const events = (ev.data ?? []).flatMap((r) => r.events as GameEvent[]);
        // Our own drawn cards come from the private view, so events here are the public ones.
        setFeed({ version: v, events });
      }
      setConnection("live");
    } catch {
      setConnection("reconnecting");
    } finally {
      loading.current = false;
      if (again.current) {
        again.current = false;
        setTimeout(() => void refreshRef.current(), 0);
      }
    }
  }, [gameId, userId]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  // Realtime notifications + presence on the private, RLS-authorized channel.
  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase || !userId) return;
    const first = setTimeout(refresh, 0);
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase.channel(`game:${gameId}`, { config: { private: true, presence: { key: userId } } });
      channel
        .on("broadcast", { event: "state" }, ({ payload }) => {
          const v = Number(payload?.version);
          if (!Number.isFinite(v) || v <= version.current) return; // duplicate or old
          void refresh();
        })
        .on("presence", { event: "sync" }, () => setOnline(new Set(Object.keys(channel!.presenceState()))))
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setConnection("live");
            void channel!.track({ at: Date.now() });
            void refresh(); // catch anything missed while connecting
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setConnection("reconnecting");
        });
    })();
    return () => {
      cancelled = true;
      clearTimeout(first);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [gameId, userId, refresh]);

  // Heartbeat keeps our seat; it also nudges the server to run due bot moves and deadlines.
  const nudge = useCallback(async () => {
    try {
      const r = await api<{ advanced: boolean }>(`/api/games/${gameId}/heartbeat`);
      setLastContact(Date.now());
      setConnection("live");
      if (r.advanced) void refresh();
    } catch {
      setConnection("reconnecting");
    }
  }, [gameId, refresh]);
  useEffect(() => {
    if (!userId) return;
    const first = setTimeout(nudge, 0);
    const t = setInterval(() => {
      void nudge();
      void refresh(); // fallback sync even if Realtime is silent
    }, 10_000);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    const onOnline = () => void refresh();
    const onOffline = () => setConnection("offline");
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [userId, nudge, refresh]);

  // Wake the server exactly when the next bot move or deadline is due.
  useEffect(() => {
    if (!snap || snap.status !== "active") return;
    const due = Math.min(snap.botDue ?? Infinity, snap.deadline ?? Infinity);
    if (!Number.isFinite(due)) return;
    const t = setTimeout(() => void nudge(), Math.max(200, due - Date.now() + 150));
    return () => clearTimeout(t);
  }, [snap, nudge]);

  const act = useCallback(
    async (action: GameAction) => {
      if (busy || !snap) return;
      setBusy(true);
      // Optimistic: the played card leaves the hand now. A rejected action refreshes it back.
      if (action.type === "PLAY_CARD" || action.type === "PLAY_STACK") {
        const cardId = action.cardId;
        setSnap((prev) => {
          if (!prev?.me || !prev.me.hand.some((c) => c.id === cardId)) return prev;
          const myId = prev.me.playerId;
          return {
            ...prev,
            me: { ...prev.me, hand: prev.me.hand.filter((c) => c.id !== cardId), drawnCardId: null },
            view: {
              ...prev.view,
              players: prev.view.players.map((p) => (p.id === myId ? { ...p, cardCount: Math.max(0, p.cardCount - 1) } : p)),
            },
          };
        });
      }
      try {
        await api(`/api/games/${gameId}/actions`, { body: { actionId: crypto.randomUUID(), expectedVersion: version.current, action } });
        await refresh();
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) toast("The table moved on. You're up to date now.");
        else toast(e instanceof Error ? e.message : "That did not work.", "error");
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [busy, snap, gameId, refresh],
  );

  // Owner-only hand swap in our own seat; the server verifies the account before applying it.
  const ownerGive = useCallback(
    async (face: OwnerFace, mode: OwnerGiveMode, cardId?: string) => {
      if (busy || !snap) return;
      setBusy(true);
      try {
        await api(`/api/games/${gameId}/owner`, { body: { actionId: crypto.randomUUID(), expectedVersion: version.current, face, mode, cardId } });
        await refresh();
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) toast("The table moved on. You're up to date now.");
        else toast(e instanceof Error ? e.message : "That did not work.", "error");
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [busy, snap, gameId, refresh],
  );

  const seats = snap ? Object.fromEntries(Object.entries(snap.seats).map(([k, s]) => [k, s.isBot ? s : { ...s, connected: online.size ? online.has(k) || Boolean(s.connected) : s.connected }])) : {};
  // The server forfeits a seat whose heartbeat stops, so count down from the last contact it saw.
  const forfeitAt = connection === "live" ? null : Math.max(serverSeen ?? 0, lastContact) + DISCONNECT_GRACE_SECONDS * 1000;
  return { snap: snap ? { ...snap, seats } : null, error, feed, busy, connection, forfeitAt, act, ownerGive, refresh };
}
