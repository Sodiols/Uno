-- Lobby hygiene: a player who closed the tab never sends `leave`, so their seat and (if they were
-- host) the crown would sit on nothing until every other client gave up. Lobby clients call this
-- with their heartbeat: members silent for a minute are dropped, and the host moves to someone
-- who is still there. It only acts while enough present humans remain, so a room never empties
-- itself because one person's connection blipped.
create or replace function public.prune_lobby(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'waiting' then return; end if;
  if not exists (
    select 1 from public.room_players
    where room_id = p_room and not is_bot and last_seen_at > now() - interval '60 seconds'
  ) then return; end if;
  delete from public.room_players
  where room_id = p_room and not is_bot and last_seen_at <= now() - interval '60 seconds';
  if r.host_id is not null and not exists (
    select 1 from public.room_players where room_id = p_room and user_id = r.host_id
  ) then
    perform public.reassign_host(p_room);
  end if;
  perform public.notify_room(p_room, 'pruned');
end $$;
