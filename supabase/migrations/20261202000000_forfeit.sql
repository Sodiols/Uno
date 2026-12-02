/*
 * A player who forfeits (or whose connection is gone) is out of the room for this match: their
 * seat row is removed, so they cannot be re-seated or re-readied in the lobby when it ends. The
 * game itself keeps their seat in game_players for history and to keep the scoreboard honest.
 *
 * Replaces commit_game_action unchanged except for the room cleanup after a successful commit.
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

  -- A committing player is present, so this is also their heartbeat.
  if p_user is not null then
    update public.game_players set last_seen_at = now() where game_id = p_game and user_id = p_user;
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

  -- Forfeited players leave the room for this match, so they cannot rejoin it or hold a seat
  -- in the rematch lobby the room reopens to.
  delete from public.room_players rp
  using public.game_players gp, public.games g
  where g.id = p_game and gp.game_id = p_game and rp.room_id = g.room_id
    and rp.user_id = gp.user_id
    and coalesce((p_state -> 'players' -> gp.seat ->> 'status') = 'forfeited', false);
  -- If the host forfeited, hand the room to a remaining human.
  update public.rooms r set host_id = (
    select rp.user_id from public.room_players rp
    where rp.room_id = r.id and rp.user_id is not null
    order by rp.joined_at limit 1
  )
  where r.id = v_room and r.host_id is not null
    and not exists (select 1 from public.room_players rp where rp.room_id = r.id and rp.user_id = r.host_id);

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
