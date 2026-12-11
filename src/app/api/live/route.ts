import { isSupabaseConfigured } from "@/config/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { error, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Two minutes without a heartbeat means the player is gone. */
const WINDOW_MS = 120_000;

/** Keeps a burst of home page visitors to one set of reads every few seconds. */
let cached: { at: number; data: Counts } | null = null;
const CACHE_MS = 5000;

/** Numbers only. No names, avatars or other player data leave the server. */
export interface Counts {
  players: number;
  registered: number;
  online: number;
  playing: number;
  tables: number;
}

const ZERO: Counts = { players: 0, registered: 0, online: 0, playing: 0, tables: 0 };

async function snapshot(): Promise<Counts> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - WINDOW_MS).toISOString();

  const [total, registered, rooms, queue, games] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("is_guest", false),
    admin.from("room_players").select("user_id").gt("last_seen_at", since).not("user_id", "is", null),
    admin.from("matchmaking_queue").select("user_id").gt("heartbeat_at", since),
    admin.from("games").select("id, public_state").eq("status", "active"),
  ]);

  const failure = [total, registered, rooms, queue, games].find((r) => r.error);
  if (failure?.error) throw new Error(failure.error.message);

  const active = new Map((games.data ?? []).map((g) => [g.id as string, g.public_state as { players?: { status?: string }[] } | null]));

  // Read seats only for live games, only for recent heartbeats: the table is never scanned whole.
  const live = [...active.keys()];
  const seats = live.length
    ? await admin
        .from("game_players")
        .select("game_id, user_id, seat")
        .eq("is_bot", false)
        .not("user_id", "is", null)
        .gt("last_seen_at", since)
        .in("game_id", live)
    : { data: [] as { game_id: string; user_id: string | null; seat: number }[], error: null };
  if (seats.error) throw new Error(seats.error.message);

  // A human in an active game, unless that seat forfeited.
  const playingRows = (seats.data ?? []).filter(
    (s) => active.has(s.game_id as string) && active.get(s.game_id as string)?.players?.[s.seat as number]?.status !== "forfeited",
  );

  const seen = new Set<string>();
  for (const r of rooms.data ?? []) if (r.user_id) seen.add(r.user_id as string);
  for (const q of queue.data ?? []) if (q.user_id) seen.add(q.user_id as string);
  for (const p of playingRows) if (p.user_id) seen.add(p.user_id as string);

  return {
    players: total.count ?? 0,
    registered: registered.count ?? 0,
    online: seen.size,
    playing: new Set(playingRows.map((s) => s.user_id as string)).size,
    tables: new Set(playingRows.map((s) => s.game_id as string)).size,
  };
}

/** Public read for the home page: player total, who is online, who is playing. No sign-in needed. */
export async function GET() {
  if (!isSupabaseConfigured()) return error(503, "NOT_CONFIGURED", "Live player counts are not configured on this server.");
  if (cached && Date.now() - cached.at < CACHE_MS) return json(cached.data);
  try {
    const data = await snapshot();
    cached = { at: Date.now(), data };
    return json(data);
  } catch {
    // The section must always show numbers, so reply with the last good read or zeros.
    if (cached) return json(cached.data);
    return json(ZERO);
  }
}
