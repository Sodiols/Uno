-- The takeover bot went away with the disconnect rework: a seat whose owner drops now forfeits
-- instead of being covered, so no row is ever a takeover and no client can clear one.

update public.game_players set controller = 'human' where controller = 'takeover';

alter table public.game_players drop constraint if exists game_players_controller_check;
alter table public.game_players add constraint game_players_controller_check check (controller in ('human', 'bot'));

drop function if exists public.set_controller(uuid, text, text);

-- Heartbeat now only records presence; the returned boolean just says whether the seat exists.
create or replace function public.game_heartbeat(p_user uuid, p_game uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.game_players set last_seen_at = now() where game_id = p_game and user_id = p_user;
  return found;
end $$;
