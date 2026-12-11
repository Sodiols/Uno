"use client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Bot, Check, Copy, Crown, Link2, UserMinus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuestGate } from "@/components/auth/GuestGate";
import { Page, Panel } from "@/components/layout/Page";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Segmented, Switch } from "@/components/ui/Choice";
import { toast } from "@/components/ui/Toast";
import { publicEnv } from "@/config/env";
import { useAuth } from "@/features/authentication/useAuth";
import { api, ApiError } from "@/features/multiplayer/api";
import type { BotLevel } from "@/lib/game/bots";
import type { GameMode } from "@/lib/game/types";
import { getBrowserClient } from "@/lib/supabase/client";

interface Room {
  id: string;
  code: string;
  host_id: string | null;
  status: "waiting" | "playing" | "closed";
  capacity: number;
  allow_spectators: boolean;
  is_public: boolean;
  mode: GameMode | null;
  game_id: string | null;
}
interface Member {
  id: string;
  user_id: string | null;
  role: "player" | "spectator";
  seat: number | null;
  display_name: string;
  avatar: string;
  is_bot: boolean;
  bot_level: BotLevel | null;
  ready: boolean;
  last_seen_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Room and members in one request: an embedded select, not a second round trip for the list.
const ROOM_COLUMNS =
  "id, code, host_id, status, capacity, allow_spectators, is_public, mode, game_id, room_players(id, user_id, role, seat, display_name, avatar, is_bot, bot_level, ready, last_seen_at)";

export function Lobby({ codeOrId }: { codeOrId: string }) {
  return (
    <Page title="Room" width="max-w-[880px]">
      <GuestGate purpose="join this room">
        <LobbyInner codeOrId={codeOrId} />
      </GuestGate>
    </Page>
  );
}

function LobbyInner({ codeOrId }: { codeOrId: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [botLevel, setBotLevel] = useState<BotLevel>("normal");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  const load = useCallback(async () => {
    const supabase = getBrowserClient()!;
    const byId = UUID.test(codeOrId);
    const q = supabase.from("rooms").select(ROOM_COLUMNS);
    let { data } = await (byId ? q.eq("id", codeOrId) : q.eq("code", codeOrId.toUpperCase())).maybeSingle();
    if (!data && !byId) {
      // Not a member yet: join through the server (rate-limited, codes are not enumerable).
      try {
        const res = await api<{ roomId: string }>("/api/rooms/join", { body: { code: codeOrId } });
        ({ data } = await supabase.from("rooms").select(ROOM_COLUMNS).eq("id", res.roomId).maybeSingle());
      } catch (e) {
        if (e instanceof ApiError && e.code === "IN_ACTIVE_GAME" && e.extra.gameId) {
          setFailure("You are still in another match.");
          return;
        }
        setFailure(e instanceof Error ? e.message : "Could not join that room.");
        return;
      }
    }
    if (!data) return setFailure("No open room has that code, or you are not in it.");
    const { room_players, ...row } = data as Room & { room_players: Member[] };
    setRoom(row as Room);
    setMembers(room_players ?? []);
    setFailure(null);
  }, [codeOrId]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // Live lobby: broadcast nudges on the private room channel, a heartbeat, and polling as a fallback.
  useEffect(() => {
    if (!room) return;
    const supabase = getBrowserClient()!;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase.channel(`room:${room.id}`, { config: { private: true } });
      channel.on("broadcast", { event: "room" }, () => void load()).subscribe();
    })();
    // The heartbeat says we are here; the prune drops whoever closed their tab and moves the
    // host off a seat that has gone quiet.
    const beat = () => {
      void api(`/api/rooms/${room.id}`, { body: { op: "heartbeat" } }).catch(() => undefined);
      void api(`/api/rooms/${room.id}`, { body: { op: "prune" } }).catch(() => undefined);
    };
    void beat();
    const t = setInterval(() => {
      void beat();
      void load();
      setNow(Date.now());
    }, 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [room?.id, load]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (room?.status === "playing" && room.game_id) router.push(`/game/${room.game_id}`);
  }, [room?.status, room?.game_id, router]);

  // Hosting can move to us while we watch (the old host went quiet), so say so once.
  const knownHost = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!room) return;
    const prev = knownHost.current;
    knownHost.current = room.host_id;
    if (prev !== undefined && prev !== room.host_id && room.host_id === user?.id) toast("The host left, so you are hosting now.");
  }, [room, user?.id]);

  // Optimistic lobby: show the change at once, then let the server confirm. A failure restores.
  const preview = (prevRoom: Room, body: Record<string, unknown>) => {
    const id = String(body.op);
    if (id === "ready") setMembers((ms) => ms.map((m) => (m.user_id === user?.id ? { ...m, ready: Boolean(body.ready) } : m)));
    else if (id === "options")
      setRoom((r) =>
        r
          ? {
              ...r,
              capacity: Number(body.capacity ?? r.capacity),
              allow_spectators: Boolean(body.allowSpectators ?? r.allow_spectators),
              mode: (body.mode as GameMode) ?? r.mode,
            }
          : r,
      );
    else if (id === "bot_level") setMembers((ms) => ms.map((m) => (m.id === body.memberId ? { ...m, bot_level: body.level as BotLevel } : m)));
    else if (id === "remove") setMembers((ms) => ms.filter((m) => m.id !== body.memberId));
    else if (id === "transfer_host") setRoom((r) => (r ? { ...r, host_id: String(body.userId) } : r));
    else if (id === "add_bot") {
      setMembers((ms) => {
        const taken = new Set(ms.filter((m) => m.role === "player").map((m) => m.seat));
        const seat = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((s) => !taken.has(s));
        if (seat === undefined || prevRoom.status !== "waiting") return ms;
        return [
          ...ms,
          {
            id: `pending-bot-${seat}`,
            user_id: null,
            role: "player",
            seat,
            display_name: `Bot ${seat + 1}`,
            avatar: "blue-ring",
            is_bot: true,
            bot_level: (body.level as BotLevel) ?? "normal",
            ready: true,
            last_seen_at: new Date().toISOString(),
          },
        ];
      });
    }
  };

  const op = async (body: Record<string, unknown>, label: string) => {
    if (!room) return;
    const before = { room, members };
    setPending(label);
    preview(room, body);
    try {
      const res = await api<{ gameId?: string }>(`/api/rooms/${room.id}`, { body });
      if (res.gameId) router.push(`/game/${res.gameId}`);
      else await load();
    } catch (e) {
      setRoom(before.room);
      setMembers(before.members);
      toast(e instanceof Error ? e.message : "That did not work.", "error");
    } finally {
      setPending(null);
    }
  };

  if (failure)
    return (
      <Panel className="max-w-[560px]">
        <h2 className="text-[18px] font-semibold">Can&apos;t open this room</h2>
        <p className="mt-1 text-muted" role="alert">
          {failure}
        </p>
        <div className="mt-5 flex gap-2.5">
          <ButtonLink href="/rooms/join" variant="primary">
            Try another code
          </ButtonLink>
          <ButtonLink href="/rooms/create">Create a room</ButtonLink>
        </div>
      </Panel>
    );
  if (!room) return <p className="text-muted" role="status">Opening the room…</p>;

  const players = members.filter((m) => m.role === "player").sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
  const spectators = members.filter((m) => m.role === "spectator");
  const me = members.find((m) => m.user_id === user?.id);
  const isHost = room.host_id === user?.id;
  const others = players.filter((p) => !p.is_bot && p.user_id !== room.host_id);
  const canStart = isHost && players.length >= 2 && others.every((p) => p.ready);
  const invite = `${publicEnv.appUrl || window.location.origin}/room/${room.code}`;
  const copy = async (text: string, which: "code" | "link") => {
    await navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 1600);
  };
  const fresh = (m: Member) => now - Date.parse(m.last_seen_at) < 45_000;
  const host = players.find((p) => p.user_id === room.host_id);
  const hostAway = Boolean(host && !host.is_bot && !fresh(host));

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex flex-wrap items-baseline gap-2 text-[16px] font-semibold">
            <span>
              Players <span className="num text-muted">{players.length} of {room.capacity}</span>
            </span>
            <span className="rounded-full bg-raised px-2 py-0.5 text-[12px] font-medium text-muted">
              {room.mode === "no-mercy" ? "No Mercy" : "Classic"}
            </span>
          </h2>
          {room.status === "closed" ? <span className="text-[13px] text-negative">This room is closed.</span> : null}
        </div>
        {hostAway ? (
          <p className="mt-3 rounded-[12px] bg-raised px-3 py-2 text-[13px] text-[#F5D523]" role="status">
            The host is away. Hosting moves to the next player who is here, and absent players are dropped after a minute.
          </p>
        ) : null}
        <ul className="mt-4 flex flex-col gap-1.5">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-[14px] bg-raised px-3 py-2.5">
              <Avatar avatar={p.avatar} name={p.display_name} size={36} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[15px] font-medium">
                  {p.display_name}
                  {p.user_id === user?.id ? <span className="text-muted">(you)</span> : null}
                  {p.user_id === room.host_id ? <Crown size={14} className="text-[#F5D523]" aria-label="Host" /> : null}
                  {p.is_bot ? <Bot size={14} className="text-faint" aria-label="Bot" /> : null}
                </p>
                <p className="text-[13px] text-muted">
                  {p.is_bot ? `${p.bot_level} bot` : p.user_id === room.host_id ? "Host" : p.ready ? "Ready" : "Not ready"}
                  {!p.is_bot && !fresh(p) ? " · away" : ""}
                </p>
              </div>
              {isHost && p.is_bot ? (
                <select
                  aria-label={`Difficulty for ${p.display_name}`}
                  value={p.bot_level ?? "normal"}
                  onChange={(e) => op({ op: "bot_level", memberId: p.id, level: e.target.value }, "level")}
                  className="h-8 rounded-full bg-raised-2 px-3 text-[13px]"
                >
                  <option value="easy">Easy</option>
                  <option value="normal">Normal</option>
                  <option value="hard">Hard</option>
                </select>
              ) : null}
              {isHost && !p.is_bot && p.user_id !== user?.id && p.user_id ? (
                <Button size="sm" variant="ghost" onClick={() => op({ op: "transfer_host", userId: p.user_id }, "host")} aria-label={`Make ${p.display_name} host`}>
                  <Crown size={14} />
                </Button>
              ) : null}
              {isHost && p.user_id !== user?.id ? (
                <Button size="sm" variant="ghost" onClick={() => op({ op: "remove", memberId: p.id }, "remove")} aria-label={`Remove ${p.display_name}`}>
                  {p.is_bot ? <X size={14} /> : <UserMinus size={14} />}
                </Button>
              ) : null}
              {!p.is_bot && p.ready ? <Check size={16} className="text-positive" aria-hidden /> : null}
            </li>
          ))}
          {Array.from({ length: Math.max(0, room.capacity - players.length) }, (_, i) => (
            <li key={`empty-${i}`} className="flex h-[56px] items-center rounded-[14px] border border-dashed border-line px-4 text-[14px] text-faint">
              Open seat
            </li>
          ))}
        </ul>
        {spectators.length ? <p className="mt-4 text-[13px] text-muted">Watching: {spectators.map((s) => s.display_name).join(", ")}</p> : null}

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {isHost ? (
            <Button variant="primary" size="lg" disabled={!canStart || room.status !== "waiting"} busy={pending === "start"} onClick={() => op({ op: "start" }, "start")}>
              Start match
            </Button>
          ) : me?.role === "player" ? (
            <Button variant={me.ready ? "secondary" : "primary"} size="lg" busy={pending === "ready"} onClick={() => op({ op: "ready", ready: !me.ready }, "ready")}>
              {me.ready ? "Not ready" : "I'm ready"}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            onClick={async () => {
              await op({ op: "leave" }, "leave");
              router.push("/");
            }}
          >
            Leave room
          </Button>
          {isHost && !canStart ? <span className="text-[13px] text-muted">{players.length < 2 ? "Add a player or a bot to start." : "Waiting for everyone to be ready."}</span> : null}
          {!isHost && me?.role === "player" ? <span className="text-[13px] text-muted">The host starts the match.</span> : null}
        </div>
      </Panel>

      <div className="flex flex-col gap-4">
        <Panel>
          <h2 className="text-[13px] text-muted">Room code</h2>
          <p className="num mt-1 font-display text-[34px] font-extrabold tracking-[0.08em]">{room.code}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => copy(room.code, "code")}>
              <Copy size={14} /> {copied === "code" ? "Copied" : "Copy code"}
            </Button>
            <Button size="sm" onClick={() => copy(invite, "link")}>
              <Link2 size={14} /> {copied === "link" ? "Copied" : "Copy invite link"}
            </Button>
          </div>
        </Panel>
        {isHost && room.status === "waiting" ? (
          <Panel>
            <h2 className="text-[16px] font-semibold">Host settings</h2>
            <div className="mt-4 flex flex-col gap-4">
              <Segmented
                label="Rules"
                value={room.mode ?? "classic"}
                onChange={(m) => op({ op: "options", capacity: room.capacity, allowSpectators: room.allow_spectators, mode: m }, "options")}
                options={[
                  { value: "classic", label: "Classic" },
                  { value: "no-mercy", label: "No Mercy" },
                ]}
              />
              <Segmented label="Seats" value={room.capacity} onChange={(c) => op({ op: "options", capacity: c, allowSpectators: room.allow_spectators }, "options")} options={[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: String(n) }))} />
              <Switch label="Allow spectators" description="Spectators see the table, never a hand." checked={room.allow_spectators} onChange={(v) => op({ op: "options", capacity: room.capacity, allowSpectators: v }, "options")} />
              <div>
                <Segmented label="Add a bot" value={botLevel} onChange={setBotLevel} options={[{ value: "easy", label: "Easy" }, { value: "normal", label: "Normal" }, { value: "hard", label: "Hard" }]} />
                <Button className="mt-3" disabled={players.length >= room.capacity} busy={pending === "bot"} onClick={() => op({ op: "add_bot", level: botLevel }, "bot")}>
                  <Bot size={15} /> Add {botLevel} bot
                </Button>
              </div>
            </div>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
