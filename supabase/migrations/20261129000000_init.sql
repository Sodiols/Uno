-- Classic UNO: schema, row level security, transactional functions and Realtime authorization.
--
-- Trust model: browsers use the publishable key and can only READ what RLS allows. Every write
-- goes through Next.js route handlers, which authenticate the user and then call the
-- SECURITY DEFINER functions below with the service role. Those functions are not executable by
-- anon or authenticated. Game rules live only in the TypeScript engine; SQL stores its output
-- atomically with a compare-and-swap on games.version.

-- ---------------------------------------------------------------------------------------------
-- Profiles and settings
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  avatar text not null default 'red-oval' check (avatar ~ '^(red|yellow|green|blue)-(oval|ring|split)$'),
  is_guest boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 4096),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, is_guest)
  values (new.id, 'Guest ' || upper(substr(replace(new.id::text, '-', ''), 1, 4)), coalesce(new.is_anonymous, false))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.handle_user_updated() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymous is distinct from old.is_anonymous then
    update public.profiles set is_guest = coalesce(new.is_anonymous, false) where id = new.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create trigger on_auth_user_updated after update on auth.users for each row execute function public.handle_user_updated();

-- ---------------------------------------------------------------------------------------------
-- Rooms and lobby
-- ---------------------------------------------------------------------------------------------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id uuid references auth.users (id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'closed')),
  capacity int not null default 4 check (capacity between 2 and 10),
  allow_spectators boolean not null default false,
  is_public boolean not null default false,
  game_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_status_idx on public.rooms (status, updated_at);

create table public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  role text not null default 'player' check (role in ('player', 'spectator')),
  seat int check (seat between 0 and 9),
  display_name text not null check (char_length(display_name) between 1 and 24),
  avatar text not null default 'red-oval',
  is_bot boolean not null default false,
  bot_level text check (bot_level in ('easy', 'normal', 'hard')),
  ready boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (room_id, user_id),
  check ((is_bot and user_id is null and bot_level is not null and role = 'player') or (not is_bot and user_id is not null))
);
create unique index room_players_seat_idx on public.room_players (room_id, seat) where role = 'player';
create index room_players_user_idx on public.room_players (user_id);

create table public.matchmaking_queue (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_count int not null check (preferred_count between 2 and 6),
  display_name text not null,
  avatar text not null,
  status text not null default 'searching' check (status in ('searching', 'matched')),
  room_id uuid references public.rooms (id) on delete cascade,
  created_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now()
);
create index matchmaking_queue_search_idx on public.matchmaking_queue (preferred_count, created_at) where status = 'searching';

-- ---------------------------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished', 'abandoned')),
  phase text not null,
  round int not null default 1 check (round >= 1),
  version int not null check (version >= 1),
  current_player_key text,
  dealer_key text,
  direction int not null default 1 check (direction in (1, -1)),
  active_color text check (active_color in ('red', 'yellow', 'green', 'blue')),
  top_card jsonb,
  draw_count int not null default 0 check (draw_count between 0 and 108),
  public_state jsonb not null,
  turn_deadline timestamptz,
  bot_due_at timestamptz,
  winner_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index games_due_idx on public.games (least(turn_deadline, bot_due_at)) where status = 'active';
create index games_room_idx on public.games (room_id, created_at desc);
alter table public.rooms add constraint rooms_game_fk foreign key (game_id) references public.games (id) on delete set null;

create table public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  player_key text not null,
  user_id uuid references auth.users (id) on delete set null,
  seat int not null check (seat between 0 and 9),
  display_name text not null,
  avatar text not null,
  is_bot boolean not null default false,
  bot_level text check (bot_level in ('easy', 'normal', 'hard')),
  controller text not null default 'human' check (controller in ('human', 'bot', 'takeover')),
  last_seen_at timestamptz not null default now(),
  primary key (game_id, player_key),
  unique (game_id, seat)
);
create index game_players_user_idx on public.game_players (user_id);

-- Server-only authoritative state: full hands, draw-pile order, challenge evidence, bot memory.
create table public.game_secrets (
  game_id uuid primary key references public.games (id) on delete cascade,
  state jsonb not null,
  bot_memory jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Each human player's private view (their hand, their drawn card, a challenge reveal addressed to them).
create table public.player_hands (
  game_id uuid not null references public.games (id) on delete cascade,
  player_key text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  private_view jsonb not null,
  version int not null,
  primary key (game_id, player_key)
);
create index player_hands_user_idx on public.player_hands (user_id);

create table public.game_rounds (
  game_id uuid not null references public.games (id) on delete cascade,
  round int not null,
  winner_key text not null,
  points int not null check (points >= 0),
  hand_points jsonb not null,
  created_at timestamptz not null default now(),
  primary key (game_id, round)
);

create table public.game_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  version int not null,
  events jsonb not null,
  created_at timestamptz not null default now(),
  unique (game_id, version)
);

-- Idempotency ledger: one row per accepted client action id.
create table public.game_actions (
  game_id uuid not null references public.games (id) on delete cascade,
  action_id uuid not null,
  user_id uuid,
  version_after int not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (game_id, action_id)
);

create table public.match_results (
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  result text not null check (result in ('win', 'loss', 'forfeit')),
  points int not null check (points >= 0),
  rounds_won int not null check (rounds_won >= 0),
  players int not null check (players between 2 and 10),
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index match_results_user_idx on public.match_results (user_id, created_at desc);

create table public.player_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('online', 'offline')),
  matches_played int not null default 0 check (matches_played >= 0),
  matches_won int not null default 0 check (matches_won >= 0),
  matches_lost int not null default 0 check (matches_lost >= 0),
  forfeits int not null default 0 check (forfeits >= 0),
  rounds_won int not null default 0 check (rounds_won >= 0),
  points int not null default 0 check (points >= 0),
  current_streak int not null default 0 check (current_streak >= 0),
  longest_streak int not null default 0 check (longest_streak >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, mode)
);
create index player_stats_board_idx on public.player_stats (mode, matches_won desc, points desc);

-- Offline results are reported by the client and dedupe on a client-generated match id.
create table public.offline_results (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_match_id uuid not null,
  result text not null check (result in ('win', 'loss')),
  points int not null check (points between 0 and 100000),
  rounds_won int not null check (rounds_won between 0 and 1000),
  created_at timestamptz not null default now(),
  primary key (user_id, local_match_id)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------------------------
-- Membership helpers used by policies (SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------------------------------
create or replace function public.is_room_member(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_players where room_id = p_room and user_id = (select auth.uid()));
$$;

create or replace function public.is_game_player(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_players where game_id = p_game and user_id = (select auth.uid()));
$$;

-- Players, plus spectators of rooms that allow spectating.
create or replace function public.can_view_game(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_game_player(p_game) or exists (
    select 1 from public.games g
    join public.rooms r on r.id = g.room_id
    join public.room_players rp on rp.room_id = r.id
    where g.id = p_game and r.allow_spectators and rp.user_id = (select auth.uid()) and rp.role = 'spectator'
  );
$$;

create or replace function public.topic_uuid(p_topic text, p_prefix text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_topic ~ ('^' || p_prefix || ':[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    then substr(p_topic, char_length(p_prefix) + 2)::uuid end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Row level security: clients read only; no client write policies exist except own profile/settings.
-- ---------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matchmaking_queue enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.game_secrets enable row level security;
alter table public.player_hands enable row level security;
alter table public.game_rounds enable row level security;
alter table public.game_events enable row level security;
alter table public.game_actions enable row level security;
alter table public.match_results enable row level security;
alter table public.player_stats enable row level security;
alter table public.offline_results enable row level security;
alter table public.rate_limits enable row level security;

create policy "profiles are readable by signed-in users" on public.profiles for select to authenticated using (true);
create policy "users update their own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own settings" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A room is visible only to its members; codes cannot be enumerated (joining goes through the server).
create policy "members read rooms" on public.rooms for select to authenticated using (public.is_room_member(id));
create policy "members read room players" on public.room_players for select to authenticated using (public.is_room_member(room_id));
create policy "own queue entry" on public.matchmaking_queue for select to authenticated using (user_id = (select auth.uid()));

create policy "viewers read games" on public.games for select to authenticated using (public.can_view_game(id));
create policy "viewers read game players" on public.game_players for select to authenticated using (public.can_view_game(game_id));
create policy "viewers read rounds" on public.game_rounds for select to authenticated using (public.can_view_game(game_id));
create policy "viewers read events" on public.game_events for select to authenticated using (public.can_view_game(game_id));
create policy "owner reads own hand" on public.player_hands for select to authenticated using (user_id = (select auth.uid()));
create policy "own match results" on public.match_results for select to authenticated using (user_id = (select auth.uid()));
create policy "own stats" on public.player_stats for select to authenticated using (user_id = (select auth.uid()));
create policy "own offline results" on public.offline_results for select to authenticated using (user_id = (select auth.uid()));
-- game_secrets, game_actions and rate_limits have no policies: unreachable for clients.

-- Explicit grants (Supabase grants broadly by default; narrow them).
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.rooms, public.room_players, public.matchmaking_queue, public.games,
  public.game_players, public.game_rounds, public.game_events, public.player_hands, public.match_results,
  public.player_stats, public.offline_results to authenticated;
grant update (display_name, avatar) on public.profiles to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------------------------
-- Rate limiting (fixed window, shared by every server instance)
-- ---------------------------------------------------------------------------------------------
create or replace function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_count <= p_limit;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Lobby operations (service role only; p_user is the server-verified caller)
-- ---------------------------------------------------------------------------------------------
create or replace function public.notify_room(p_room uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.rooms set updated_at = now() where id = p_room;
  perform realtime.send(jsonb_build_object('kind', p_kind), 'room', 'room:' || p_room::text, true);
end $$;

-- True when the user holds a seat in a game that is still being played.
create or replace function public.in_active_game(p_user uuid, p_except_room uuid default null) returns uuid
language sql stable security definer set search_path = '' as $$
  select g.id from public.game_players gp join public.games g on g.id = gp.game_id
  where gp.user_id = p_user and g.status = 'active' and g.room_id is distinct from p_except_room
    and not coalesce((g.public_state -> 'players' -> gp.seat ->> 'status') = 'forfeited', false)
  limit 1;
$$;

create or replace function public.next_free_seat(p_room uuid) returns int
language sql stable security definer set search_path = '' as $$
  select min(s) from generate_series(0, 9) s
  where not exists (select 1 from public.room_players where room_id = p_room and role = 'player' and seat = s);
$$;

create or replace function public.create_room(
  p_user uuid, p_code text, p_capacity int, p_allow_spectators boolean, p_name text, p_avatar text, p_bots text[]
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_room uuid;
  v_level text;
  v_i int := 1;
  v_game uuid := public.in_active_game(p_user);
begin
  if v_game is not null then return jsonb_build_object('error', 'IN_ACTIVE_GAME', 'game_id', v_game); end if;
  if coalesce(array_length(p_bots, 1), 0) + 1 > p_capacity then return jsonb_build_object('error', 'TOO_MANY_BOTS'); end if;
  delete from public.room_players rp using public.rooms r
    where rp.room_id = r.id and rp.user_id = p_user and r.status = 'waiting';
  insert into public.rooms (code, host_id, capacity, allow_spectators) values (p_code, p_user, p_capacity, p_allow_spectators)
  returning id into v_room;
  insert into public.room_players (room_id, user_id, seat, display_name, avatar, ready)
  values (v_room, p_user, 0, p_name, p_avatar, true);
  foreach v_level in array coalesce(p_bots, '{}') loop
    insert into public.room_players (room_id, seat, display_name, avatar, is_bot, bot_level, ready)
    values (v_room, v_i, 'Bot ' || v_i, (array['blue-ring', 'green-split', 'yellow-oval', 'red-ring', 'blue-split', 'green-oval', 'yellow-ring', 'red-split', 'blue-oval'])[v_i],
      true, v_level, true);
    v_i := v_i + 1;
  end loop;
  return jsonb_build_object('room_id', v_room, 'code', p_code);
end $$;

create or replace function public.join_room(p_user uuid, p_code text, p_name text, p_avatar text, p_spectate boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms;
  v_seat int;
  v_count int;
  v_game uuid;
begin
  select * into r from public.rooms where code = upper(p_code) for update;
  if not found or r.status = 'closed' or r.is_public then return jsonb_build_object('error', 'NOT_FOUND'); end if;
  if exists (select 1 from public.room_players where room_id = r.id and user_id = p_user) then
    return jsonb_build_object('room_id', r.id, 'code', r.code, 'status', r.status, 'game_id', r.game_id);
  end if;
  if p_spectate or r.status = 'playing' then
    if not r.allow_spectators then
      return jsonb_build_object('error', case when r.status = 'playing' then 'STARTED' else 'SPECTATING_DISABLED' end);
    end if;
    insert into public.room_players (room_id, user_id, role, display_name, avatar) values (r.id, p_user, 'spectator', p_name, p_avatar);
    perform public.notify_room(r.id, 'joined');
    return jsonb_build_object('room_id', r.id, 'code', r.code, 'status', r.status, 'game_id', r.game_id, 'spectator', true);
  end if;
  v_game := public.in_active_game(p_user);
  if v_game is not null then return jsonb_build_object('error', 'IN_ACTIVE_GAME', 'game_id', v_game); end if;
  select count(*) into v_count from public.room_players where room_id = r.id and role = 'player';
  if v_count >= r.capacity then return jsonb_build_object('error', 'FULL'); end if;
  v_seat := public.next_free_seat(r.id);
  delete from public.room_players rp using public.rooms o
    where rp.room_id = o.id and rp.user_id = p_user and o.status = 'waiting';
  insert into public.room_players (room_id, user_id, seat, display_name, avatar) values (r.id, p_user, v_seat, p_name, p_avatar);
  perform public.notify_room(r.id, 'joined');
  return jsonb_build_object('room_id', r.id, 'code', r.code, 'status', r.status);
end $$;

-- Hands the host to the longest-standing human player, or closes an empty room.
create or replace function public.reassign_host(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_next uuid;
begin
  select user_id into v_next from public.room_players
  where room_id = p_room and role = 'player' and not is_bot
  order by (last_seen_at > now() - interval '60 seconds') desc, joined_at limit 1;
  if v_next is null then
    update public.rooms set status = 'closed', host_id = null where id = p_room and status = 'waiting';
  else
    update public.rooms set host_id = v_next where id = p_room;
    update public.room_players set ready = true where room_id = p_room and user_id = v_next;
  end if;
end $$;

create or replace function public.leave_room(p_user uuid, p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('error', 'NOT_FOUND'); end if;
  delete from public.room_players where room_id = p_room and user_id = p_user;
  if r.host_id = p_user then perform public.reassign_host(p_room); end if;
  if not exists (select 1 from public.room_players where room_id = p_room and not is_bot) then
    update public.rooms set status = 'closed' where id = p_room and status = 'waiting';
  end if;
  perform public.notify_room(p_room, 'left');
  return jsonb_build_object('ok', true);
end $$;

-- Lobby heartbeat; also migrates host away from a host who has been gone for a minute.
create or replace function public.room_heartbeat(p_user uuid, p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  update public.room_players set last_seen_at = now() where room_id = p_room and user_id = p_user;
  select * into r from public.rooms where id = p_room for update;
  if r.status = 'waiting' and r.host_id is distinct from p_user and not exists (
    select 1 from public.room_players where room_id = p_room and user_id = r.host_id and last_seen_at > now() - interval '60 seconds'
  ) then
    perform public.reassign_host(p_room);
    perform public.notify_room(p_room, 'host');
  end if;
end $$;

create or replace function public.room_update(p_user uuid, p_room uuid, p_op text, p_args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms;
  v_count int;
  v_seat int;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('error', 'NOT_FOUND'); end if;
  if not exists (select 1 from public.room_players where room_id = p_room and user_id = p_user) then
    return jsonb_build_object('error', 'NOT_A_MEMBER');
  end if;
  if r.status <> 'waiting' then return jsonb_build_object('error', 'STARTED'); end if;

  if p_op = 'ready' then
    update public.room_players set ready = coalesce((p_args ->> 'ready')::boolean, false)
    where room_id = p_room and user_id = p_user and role = 'player';
    perform public.notify_room(p_room, 'ready');
    return jsonb_build_object('ok', true);
  end if;

  if r.host_id is distinct from p_user then return jsonb_build_object('error', 'NOT_HOST'); end if;
  select count(*) into v_count from public.room_players where room_id = p_room and role = 'player';

  case p_op
    when 'add_bot' then
      if v_count >= r.capacity then return jsonb_build_object('error', 'FULL'); end if;
      v_seat := public.next_free_seat(p_room);
      insert into public.room_players (room_id, seat, display_name, avatar, is_bot, bot_level, ready)
      values (p_room, v_seat, 'Bot ' || (v_seat + 1), (array['red-ring', 'blue-ring', 'green-split', 'yellow-oval', 'red-split', 'blue-split', 'green-oval', 'yellow-ring', 'red-oval', 'blue-oval'])[v_seat + 1],
        true, coalesce(p_args ->> 'level', 'normal'), true);
    when 'bot_level' then
      update public.room_players set bot_level = p_args ->> 'level' where room_id = p_room and id = (p_args ->> 'member_id')::uuid and is_bot;
    when 'remove' then
      delete from public.room_players where room_id = p_room and id = (p_args ->> 'member_id')::uuid and user_id is distinct from p_user;
    when 'transfer_host' then
      if not exists (select 1 from public.room_players where room_id = p_room and user_id = (p_args ->> 'user_id')::uuid and role = 'player') then
        return jsonb_build_object('error', 'NOT_A_MEMBER');
      end if;
      update public.rooms set host_id = (p_args ->> 'user_id')::uuid where id = p_room;
      update public.room_players set ready = true where room_id = p_room and user_id = (p_args ->> 'user_id')::uuid;
    when 'options' then
      if (p_args ->> 'capacity')::int < v_count then return jsonb_build_object('error', 'CAPACITY_BELOW_PLAYERS'); end if;
      update public.rooms set capacity = coalesce((p_args ->> 'capacity')::int, capacity),
        allow_spectators = coalesce((p_args ->> 'allow_spectators')::boolean, allow_spectators)
      where id = p_room;
    else
      return jsonb_build_object('error', 'UNKNOWN_OP');
  end case;
  perform public.notify_room(p_room, p_op);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Matchmaking: one global advisory lock makes pairing race-free.
-- ---------------------------------------------------------------------------------------------
create or replace function public.matchmake(p_user uuid, p_count int, p_name text, p_avatar text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.matchmaking_queue;
  v_ids uuid[];
  v_room uuid;
  v_game uuid;
begin
  perform pg_advisory_xact_lock(hashtext('uno.matchmaking'));
  delete from public.matchmaking_queue where status = 'searching'
    and (heartbeat_at < now() - interval '30 seconds' or created_at < now() - interval '10 minutes');
  delete from public.matchmaking_queue where status = 'matched' and created_at < now() - interval '15 minutes';

  select * into q from public.matchmaking_queue where user_id = p_user;
  if found and q.status = 'matched' then
    return jsonb_build_object('status', 'matched', 'room_id', q.room_id);
  end if;
  v_game := public.in_active_game(p_user);
  if v_game is not null then return jsonb_build_object('status', 'in_game', 'game_id', v_game); end if;

  insert into public.matchmaking_queue (user_id, preferred_count, display_name, avatar)
  values (p_user, p_count, p_name, p_avatar)
  on conflict (user_id) do update set heartbeat_at = now(), display_name = excluded.display_name, avatar = excluded.avatar,
    preferred_count = excluded.preferred_count,
    created_at = case when public.matchmaking_queue.preferred_count = excluded.preferred_count then public.matchmaking_queue.created_at else now() end;

  select array_agg(user_id order by created_at) into v_ids from (
    select user_id, created_at from public.matchmaking_queue
    where status = 'searching' and preferred_count = p_count order by created_at limit p_count
  ) s;
  if coalesce(array_length(v_ids, 1), 0) < p_count then
    select * into q from public.matchmaking_queue where user_id = p_user;
    return jsonb_build_object('status', 'searching', 'waiting', coalesce(array_length(v_ids, 1), 0), 'since', q.created_at);
  end if;

  insert into public.rooms (code, host_id, capacity, is_public) values (p_code, v_ids[1], p_count, true) returning id into v_room;
  insert into public.room_players (room_id, user_id, seat, display_name, avatar, ready)
  select v_room, m.user_id, array_position(v_ids, m.user_id) - 1, m.display_name, m.avatar, true
  from public.matchmaking_queue m where m.user_id = any (v_ids);
  delete from public.room_players rp using public.rooms o
    where rp.room_id = o.id and o.id <> v_room and o.status = 'waiting' and rp.user_id = any (v_ids);
  update public.matchmaking_queue set status = 'matched', room_id = v_room where user_id = any (v_ids);
  return jsonb_build_object('status', 'matched', 'room_id', v_room);
end $$;

create or replace function public.cancel_matchmaking(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.matchmaking_queue where user_id = p_user and status = 'searching';
$$;

-- ---------------------------------------------------------------------------------------------
-- Game creation and the compare-and-swap commit
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_game(
  p_room uuid, p_user uuid, p_game uuid, p_member_ids uuid[], p_players jsonb, p_state jsonb, p_public jsonb,
  p_privates jsonb, p_events jsonb, p_deadline timestamptz, p_bot_due timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms;
  v_members uuid[];
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status = 'closed' then return jsonb_build_object('error', 'NOT_FOUND'); end if;
  if r.status = 'playing' then return jsonb_build_object('error', 'ALREADY_STARTED', 'game_id', r.game_id); end if;
  if not exists (select 1 from public.room_players where room_id = p_room and user_id = p_user and role = 'player') then
    return jsonb_build_object('error', 'NOT_A_MEMBER');
  end if;
  if not r.is_public and r.host_id is distinct from p_user then return jsonb_build_object('error', 'NOT_HOST'); end if;
  select array_agg(id order by seat) into v_members from public.room_players where room_id = p_room and role = 'player';
  if v_members is distinct from p_member_ids then return jsonb_build_object('error', 'STALE_ROOM'); end if;
  if array_length(v_members, 1) not between 2 and 10 then return jsonb_build_object('error', 'PLAYER_COUNT'); end if;
  if exists (select 1 from public.room_players where room_id = p_room and role = 'player' and not ready) then
    return jsonb_build_object('error', 'NOT_READY');
  end if;
  if exists (select 1 from public.room_players rp where rp.room_id = p_room and rp.role = 'player' and public.in_active_game(rp.user_id, p_room) is not null) then
    return jsonb_build_object('error', 'PLAYER_IN_OTHER_GAME');
  end if;

  insert into public.games (id, room_id, phase, round, version, current_player_key, dealer_key, direction, active_color,
    top_card, draw_count, public_state, turn_deadline, bot_due_at)
  values (p_game, p_room, p_public ->> 'phase', (p_public ->> 'round')::int, (p_public ->> 'version')::int,
    p_public ->> 'currentPlayerId', p_public ->> 'dealerId', (p_public ->> 'direction')::int, p_public ->> 'activeColor',
    p_public -> 'topCard', (p_public ->> 'drawCount')::int, p_public, p_deadline, p_bot_due);
  insert into public.game_secrets (game_id, state) values (p_game, p_state);
  insert into public.game_players (game_id, player_key, user_id, seat, display_name, avatar, is_bot, bot_level, controller)
  select p_game, x.player_key, x.user_id, x.seat, x.display_name, x.avatar, x.is_bot, x.bot_level,
    case when x.is_bot then 'bot' else 'human' end
  from jsonb_to_recordset(p_players) as x(player_key text, user_id uuid, seat int, display_name text, avatar text, is_bot boolean, bot_level text);
  insert into public.player_hands (game_id, player_key, user_id, private_view, version)
  select p_game, x.player_key, x.user_id, x.private, (p_public ->> 'version')::int
  from jsonb_to_recordset(p_privates) as x(player_key text, user_id uuid, private jsonb);
  insert into public.game_events (game_id, version, events) values (p_game, (p_public ->> 'version')::int, p_events);
  update public.rooms set status = 'playing', game_id = p_game, updated_at = now() where id = p_room;
  delete from public.matchmaking_queue where user_id in (select user_id from public.room_players where room_id = p_room);
  perform public.notify_room(p_room, 'started');
  return jsonb_build_object('game_id', p_game);
end $$;

create or replace function public.record_stats(p_user uuid, p_mode text, p_result text, p_points int, p_rounds int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_win boolean := p_result = 'win';
begin
  insert into public.player_stats (user_id, mode) values (p_user, p_mode) on conflict do nothing;
  update public.player_stats set
    matches_played = matches_played + 1,
    matches_won = matches_won + case when v_win then 1 else 0 end,
    matches_lost = matches_lost + case when v_win then 0 else 1 end,
    forfeits = forfeits + case when p_result = 'forfeit' then 1 else 0 end,
    rounds_won = rounds_won + p_rounds,
    points = points + p_points,
    current_streak = case when v_win then current_streak + 1 else 0 end,
    longest_streak = greatest(longest_streak, case when v_win then current_streak + 1 else 0 end),
    updated_at = now()
  where user_id = p_user and mode = p_mode;
end $$;

/*
 * Atomically stores the engine's next state if, and only if, the game is still at
 * p_expected_version. Replaying an action id returns the stored response instead of applying it
 * twice. Statistics are written once per (game, user) by the match_results primary key.
 */
create or replace function public.commit_game_action(
  p_game uuid, p_expected_version int, p_action_id uuid, p_user uuid,
  p_state jsonb, p_public jsonb, p_privates jsonb, p_events jsonb,
  p_deadline timestamptz, p_bot_due timestamptz, p_bot_memory jsonb,
  p_rounds jsonb, p_results jsonb, p_status text, p_response jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_prior jsonb;
  v_new int := p_expected_version + 1;
  v_room uuid;
  v_current int;
  x record;
begin
  select response into v_prior from public.game_actions where game_id = p_game and action_id = p_action_id;
  if found then return jsonb_build_object('ok', true, 'duplicate', true, 'response', v_prior); end if;
  if (p_public ->> 'version')::int is distinct from v_new then
    return jsonb_build_object('ok', false, 'reason', 'bad_version');
  end if;

  update public.games set
    version = v_new, status = p_status, phase = p_public ->> 'phase', round = (p_public ->> 'round')::int,
    current_player_key = p_public ->> 'currentPlayerId', dealer_key = p_public ->> 'dealerId',
    direction = (p_public ->> 'direction')::int, active_color = p_public ->> 'activeColor',
    top_card = p_public -> 'topCard', draw_count = (p_public ->> 'drawCount')::int, public_state = p_public,
    turn_deadline = p_deadline, bot_due_at = p_bot_due, winner_key = p_public ->> 'winnerId', updated_at = now(),
    finished_at = case when p_status <> 'active' then now() end
  where id = p_game and version = p_expected_version and status = 'active'
  returning room_id into v_room;
  if not found then
    select version into v_current from public.games where id = p_game;
    return jsonb_build_object('ok', false, 'reason', 'conflict', 'version', v_current);
  end if;

  update public.game_secrets set state = p_state, bot_memory = coalesce(p_bot_memory, bot_memory), updated_at = now()
  where game_id = p_game;
  update public.player_hands h set private_view = j.private, version = v_new
  from jsonb_to_recordset(p_privates) as j(player_key text, private jsonb)
  where h.game_id = p_game and h.player_key = j.player_key;
  insert into public.game_events (game_id, version, events) values (p_game, v_new, p_events);
  insert into public.game_rounds (game_id, round, winner_key, points, hand_points)
  select p_game, j.round, j.winner_key, j.points, j.hand_points
  from jsonb_to_recordset(coalesce(p_rounds, '[]')) as j(round int, winner_key text, points int, hand_points jsonb)
  on conflict do nothing;

  if p_results is not null then
    for x in select * from jsonb_to_recordset(p_results) as r(user_id uuid, result text, points int, rounds_won int, players int) loop
      insert into public.match_results (game_id, user_id, result, points, rounds_won, players)
      values (p_game, x.user_id, x.result, x.points, x.rounds_won, x.players) on conflict do nothing;
      if found then perform public.record_stats(x.user_id, 'online', x.result, x.points, x.rounds_won); end if;
    end loop;
  end if;
  if p_status <> 'active' then
    -- Back to the lobby for a rematch; humans re-ready, the host stays ready.
    update public.rooms set status = case when is_public then 'closed' else 'waiting' end, updated_at = now() where id = v_room;
    update public.room_players rp set ready = (rp.is_bot or rp.user_id = r.host_id)
    from public.rooms r where r.id = v_room and rp.room_id = v_room;
    perform public.notify_room(v_room, 'finished');
  end if;

  insert into public.game_actions (game_id, action_id, user_id, version_after, response)
  values (p_game, p_action_id, p_user, v_new, coalesce(p_response, '{}'::jsonb));
  perform realtime.send(jsonb_build_object('version', v_new), 'state', 'game:' || p_game::text, true);
  return jsonb_build_object('ok', true, 'version', v_new);
end $$;

-- Player heartbeat; a returning player takes their seat back from a takeover bot.
create or replace function public.game_heartbeat(p_user uuid, p_game uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_reclaimed boolean;
begin
  update public.game_players set last_seen_at = now(),
    controller = case when controller = 'takeover' then 'human' else controller end
  where game_id = p_game and user_id = p_user
  returning controller = 'human' into v_reclaimed;
  return coalesce(v_reclaimed, false);
end $$;

create or replace function public.record_offline_result(p_user uuid, p_match uuid, p_result text, p_points int, p_rounds int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.offline_results (user_id, local_match_id, result, points, rounds_won)
  values (p_user, p_match, p_result, p_points, p_rounds) on conflict do nothing;
  if not found then return false; end if;
  perform public.record_stats(p_user, 'offline', p_result, p_points, p_rounds);
  return true;
end $$;

-- Online leaderboard. Ranking: most online match wins, then win rate, then total points, then
-- earliest account. Only approved public fields are returned.
create or replace function public.get_leaderboard(p_limit int default 25, p_offset int default 0)
returns table (rank bigint, user_id uuid, display_name text, avatar text, matches_won int, matches_played int, win_rate numeric, points int)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by s.matches_won desc, (s.matches_won::numeric / nullif(s.matches_played, 0)) desc, s.points desc, p.created_at, p.id),
    p.id, p.display_name, p.avatar, s.matches_won, s.matches_played,
    round(s.matches_won::numeric / nullif(s.matches_played, 0), 3), s.points
  from public.player_stats s join public.profiles p on p.id = s.user_id
  where s.mode = 'online' and s.matches_played > 0
  order by 1 limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

create or replace function public.leaderboard_size() returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.player_stats where mode = 'online' and matches_played > 0;
$$;

-- ---------------------------------------------------------------------------------------------
-- Server reads (service role): everything the server needs about a game or room in one call.
-- ---------------------------------------------------------------------------------------------
create or replace function public.load_game(p_game uuid, p_action_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'prior', (select a.response from public.game_actions a where a.game_id = g.id and a.action_id = p_action_id),
    'game', to_jsonb(g) - 'public_state',
    'state', s.state,
    'bot_memory', s.bot_memory,
    'room', to_jsonb(r),
    'players', (select jsonb_agg(to_jsonb(gp) order by gp.seat) from public.game_players gp where gp.game_id = g.id)
  )
  from public.games g join public.game_secrets s on s.game_id = g.id join public.rooms r on r.id = g.room_id
  where g.id = p_game;
$$;

create or replace function public.load_room(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'room', to_jsonb(r),
    'members', coalesce((select jsonb_agg(to_jsonb(rp) order by rp.role, rp.seat, rp.joined_at) from public.room_players rp where rp.room_id = r.id), '[]')
  )
  from public.rooms r where r.id = p_room;
$$;

create or replace function public.due_games(p_limit int default 20) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.games
  where status = 'active' and least(coalesce(turn_deadline, 'infinity'), coalesce(bot_due_at, 'infinity')) <= now()
  order by least(coalesce(turn_deadline, 'infinity'), coalesce(bot_due_at, 'infinity')) limit p_limit;
$$;

-- Bots looked and chose not to act: stop polling until the next commit reschedules.
create or replace function public.clear_bot_due(p_game uuid, p_version int) returns void
language sql security definer set search_path = '' as $$
  update public.games set bot_due_at = null where id = p_game and version = p_version;
$$;

create or replace function public.set_controller(p_game uuid, p_key text, p_controller text) returns void
language sql security definer set search_path = '' as $$
  update public.game_players set controller = p_controller where game_id = p_game and player_key = p_key and not is_bot;
$$;

-- Execution rights: policy helpers and the leaderboard are callable by clients; everything that
-- writes is server-only.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_room_member(uuid), public.is_game_player(uuid), public.can_view_game(uuid),
  public.topic_uuid(text, text) to authenticated;
grant execute on function public.get_leaderboard(int, int), public.leaderboard_size() to anon, authenticated;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------------------------
-- Realtime: private channels "game:<id>" and "room:<id>" authorized by membership.
-- The database broadcasts only { version } / { kind }; clients refetch their own projection.
-- ---------------------------------------------------------------------------------------------
create policy "members receive game and room broadcasts" on realtime.messages for select to authenticated using (
  public.can_view_game(public.topic_uuid(realtime.topic(), 'game'))
  or public.is_room_member(public.topic_uuid(realtime.topic(), 'room'))
);
create policy "members share presence" on realtime.messages for insert to authenticated with check (
  realtime.messages.extension = 'presence' and (
    public.can_view_game(public.topic_uuid(realtime.topic(), 'game'))
    or public.is_room_member(public.topic_uuid(realtime.topic(), 'room'))
  )
);
