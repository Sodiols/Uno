-- UNO Show 'em No Mercy online: a room (or a Quick Play search) now carries its rule set.
-- Rooms and queue entries made before this migration stay on Classic.

-- The draw pile can hold up to 168 cards in No Mercy.
alter table public.games drop constraint if exists games_draw_count_check;
alter table public.games add constraint games_draw_count_check check (draw_count between 0 and 168);

alter table public.rooms add column if not exists mode text not null default 'classic';
alter table public.rooms drop constraint if exists rooms_mode_check;
alter table public.rooms add constraint rooms_mode_check check (mode in ('classic', 'no-mercy'));

alter table public.matchmaking_queue add column if not exists mode text not null default 'classic';
alter table public.matchmaking_queue drop constraint if exists matchmaking_queue_mode_check;
alter table public.matchmaking_queue add constraint matchmaking_queue_mode_check check (mode in ('classic', 'no-mercy'));

-- create_room now stores the mode. The old signature is dropped so PostgREST offers one function only.
drop function if exists public.create_room(uuid, text, int, boolean, text, text, text[]);

create function public.create_room(
  p_user uuid, p_code text, p_capacity int, p_allow_spectators boolean, p_name text, p_avatar text, p_bots text[],
  p_mode text default 'classic'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_room uuid;
  v_level text;
  v_i int := 1;
  v_mode text := case when p_mode = 'no-mercy' then 'no-mercy' else 'classic' end;
  v_game uuid := public.in_active_game(p_user);
begin
  if v_game is not null then return jsonb_build_object('error', 'IN_ACTIVE_GAME', 'game_id', v_game); end if;
  if coalesce(array_length(p_bots, 1), 0) + 1 > p_capacity then return jsonb_build_object('error', 'TOO_MANY_BOTS'); end if;
  delete from public.room_players rp using public.rooms r
    where rp.room_id = r.id and rp.user_id = p_user and r.status = 'waiting';
  insert into public.rooms (code, host_id, capacity, allow_spectators, mode)
  values (p_code, p_user, p_capacity, p_allow_spectators, v_mode)
  returning id into v_room;
  insert into public.room_players (room_id, user_id, seat, display_name, avatar, ready)
  values (v_room, p_user, 0, p_name, p_avatar, true);
  foreach v_level in array coalesce(p_bots, '{}') loop
    insert into public.room_players (room_id, seat, display_name, avatar, is_bot, bot_level, ready)
    values (v_room, v_i, 'Bot ' || v_i, (array['blue-ring', 'green-split', 'yellow-oval', 'red-ring', 'blue-split', 'green-oval', 'yellow-ring', 'red-split', 'blue-oval'])[v_i],
      true, v_level, true);
    v_i := v_i + 1;
  end loop;
  return jsonb_build_object('room_id', v_room, 'code', p_code, 'mode', v_mode);
end $$;

-- Quick Play pairs only players who chose the same rule set and table size.
drop function if exists public.matchmake(uuid, int, text, text, text);

create function public.matchmake(
  p_user uuid, p_count int, p_name text, p_avatar text, p_code text, p_mode text default 'classic'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.matchmaking_queue;
  v_ids uuid[];
  v_room uuid;
  v_game uuid;
  v_mode text := case when p_mode = 'no-mercy' then 'no-mercy' else 'classic' end;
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

  insert into public.matchmaking_queue (user_id, preferred_count, display_name, avatar, mode)
  values (p_user, p_count, p_name, p_avatar, v_mode)
  on conflict (user_id) do update set heartbeat_at = now(), display_name = excluded.display_name, avatar = excluded.avatar,
    preferred_count = excluded.preferred_count, mode = excluded.mode,
    created_at = case
      when public.matchmaking_queue.preferred_count = excluded.preferred_count
       and public.matchmaking_queue.mode = excluded.mode then public.matchmaking_queue.created_at
      else now() end;

  select array_agg(user_id order by created_at) into v_ids from (
    select user_id, created_at from public.matchmaking_queue
    where status = 'searching' and preferred_count = p_count and mode = v_mode
    order by created_at limit p_count
  ) s;
  if coalesce(array_length(v_ids, 1), 0) < p_count then
    select * into q from public.matchmaking_queue where user_id = p_user;
    return jsonb_build_object('status', 'searching', 'waiting', coalesce(array_length(v_ids, 1), 0), 'since', q.created_at);
  end if;

  insert into public.rooms (code, host_id, capacity, is_public, mode)
  values (p_code, v_ids[1], p_count, true, v_mode) returning id into v_room;
  insert into public.room_players (room_id, user_id, seat, display_name, avatar, ready)
  select v_room, m.user_id, array_position(v_ids, m.user_id) - 1, m.display_name, m.avatar, true
  from public.matchmaking_queue m where m.user_id = any (v_ids);
  delete from public.room_players rp using public.rooms o
    where rp.room_id = o.id and o.id <> v_room and o.status = 'waiting' and rp.user_id = any (v_ids);
  update public.matchmaking_queue set status = 'matched', room_id = v_room where user_id = any (v_ids);
  return jsonb_build_object('status', 'matched', 'room_id', v_room);
end $$;

-- The host may still change the rule set while the room is waiting.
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
        allow_spectators = coalesce((p_args ->> 'allow_spectators')::boolean, allow_spectators),
        mode = coalesce(nullif(p_args ->> 'mode', ''), mode)
      where id = p_room;
    else
      return jsonb_build_object('error', 'UNKNOWN_OP');
  end case;
  perform public.notify_room(p_room, p_op);
  return jsonb_build_object('ok', true);
end $$;

-- The app calls these with the service key only; the old init migration revoked direct access.
revoke execute on function public.create_room(uuid, text, int, boolean, text, text, text[], text) from public, anon, authenticated;
revoke execute on function public.matchmake(uuid, int, text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_room(uuid, text, int, boolean, text, text, text[], text) to service_role;
grant execute on function public.matchmake(uuid, int, text, text, text, text) to service_role;

-- Ask PostgREST to pick up the new function signatures at once.
notify pgrst, 'reload schema';
