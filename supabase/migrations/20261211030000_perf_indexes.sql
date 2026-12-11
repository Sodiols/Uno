-- Indexes for the columns the app filters and sorts by.
-- Every index is IF NOT EXISTS, so this file is safe to run more than once.

-- Lobby load, heartbeat, prune: one room's members, ordered by when they were last seen.
create index if not exists room_players_room_seen_idx on public.room_players (room_id, last_seen_at);

-- Live home counts: who has a recent heartbeat.
create index if not exists room_players_seen_idx on public.room_players (last_seen_at) where user_id is not null;

-- Live match counts and seat presence, limited to humans.
create index if not exists game_players_seen_idx on public.game_players (last_seen_at) where not is_bot and user_id is not null;
create index if not exists game_players_game_bot_idx on public.game_players (game_id, is_bot);

-- Quick Play pairs on table size and rule set, oldest search first.
create index if not exists matchmaking_queue_mode_idx
  on public.matchmaking_queue (preferred_count, mode, created_at) where status = 'searching';

-- Stale search cleanup by heartbeat.
create index if not exists matchmaking_queue_heartbeat_idx
  on public.matchmaking_queue (heartbeat_at) where status = 'searching';

-- Active games for live counts (games_due_idx already covers the scheduler's deadline order).
create index if not exists games_active_idx on public.games (status, updated_at) where status = 'active';

-- Leaderboard order: wins, then games played for the win-rate ratio, then points.
create index if not exists player_stats_board_rate_idx
  on public.player_stats (mode, matches_won desc, matches_played, points desc);

-- Contact/abuse counters clean up by age.
create index if not exists rate_limits_window_idx on public.rate_limits (window_start);
