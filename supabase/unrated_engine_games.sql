-- Games against the engine are practice (Vahe, Dec 23, 2026): they no longer
-- change anyone's rating. Ratings move only in ranked online games, which the
-- "game" server function referees. Before this, the browser simply reported
-- "I won", so anyone could raise their rating with a few calls.
--
-- Engine games still go into the player's history and practice stats
-- (games, wins, mars, streak), with a rating change of 0. Same function
-- names and arguments, so pages that call them keep working. Safe to run again.

create or replace function public.submit_game_result(p_won boolean, p_mars boolean, p_level text, p_engine_version integer)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); prof public.profiles;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into prof from public.profiles where id = uid for update;
  if not found then raise exception 'no profile for user'; end if;
  -- light anti-spam: one recorded Narde engine game every 20 seconds. Only Narde
  -- engine rows count: a backgammon or casual online game that just ended (also
  -- rating change 0) must not swallow this result.
  if exists (select 1 from public.games where user_id = uid and rating_delta = 0 and opponent like 'Narde Engine%'
             and created_at > now() - interval '20 seconds') then
    return json_build_object('delta', 0, 'new_rating', prof.rating, 'rated', false, 'recorded', false);
  end if;
  update public.profiles set
    games  = coalesce(games, 0) + 1,
    wins   = coalesce(wins, 0) + (case when p_won then 1 else 0 end),
    losses = coalesce(losses, 0) + (case when p_won then 0 else 1 end),
    mars   = coalesce(mars, 0) + (case when p_mars and p_won then 1 else 0 end),
    streak = case when p_won then coalesce(streak, 0) + 1 else 0 end
  where id = uid;
  begin
    execute 'insert into public.games (user_id, opponent, result, is_mars, rating_delta, new_rating) values ($1, $2, $3, $4, 0, $5)'
      using uid, 'Narde Engine v' || coalesce(p_engine_version, 0) || ' (' || coalesce(p_level, '?') || ')',
            case when p_won then 'win' else 'loss' end, coalesce(p_mars, false), prof.rating;
  exception when undefined_column then
    insert into public.games (user_id, opponent, result, is_mars, rating_delta)
    values (uid, 'Narde Engine v' || coalesce(p_engine_version, 0) || ' (' || coalesce(p_level, '?') || ')',
            case when p_won then 'win' else 'loss' end, coalesce(p_mars, false), 0);
  end;
  return json_build_object('delta', 0, 'new_rating', prof.rating, 'rated', false, 'recorded', true);
end $$;

create or replace function public.submit_bg_result(
  p_won boolean, p_points integer, p_level text, p_engine_version integer, p_resigned boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cur public.game_ratings%rowtype; pts integer := greatest(1, least(3, coalesce(p_points, 1)));
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into public.game_ratings (user_id, game_type) values (uid, 'backgammon') on conflict do nothing;
  select * into cur from public.game_ratings where user_id = uid and game_type = 'backgammon' for update;
  if cur.games > 0 and cur.updated_at > now() - interval '20 seconds' then
    return json_build_object('new_rating', cur.rating, 'delta', 0, 'rated', false, 'recorded', false);
  end if;
  update public.game_ratings set
    games = cur.games + 1,
    wins = cur.wins + (case when p_won then 1 else 0 end),
    gammons = cur.gammons + (case when p_won and pts >= 2 then 1 else 0 end),
    updated_at = now()
  where user_id = uid and game_type = 'backgammon';
  begin
    insert into public.games (user_id, game_type, result, is_mars, rating_delta, opponent)
    values (uid, 'backgammon', case when p_won then 'win' else 'loss' end, pts >= 2, 0,
            'Backgammon Engine · ' || initcap(coalesce(p_level, 'medium')));
  exception when others then null;
  end;
  return json_build_object('new_rating', cur.rating, 'delta', 0, 'rated', false, 'recorded', true);
end $$;

revoke all on function public.submit_game_result(boolean, boolean, text, integer) from public, anon;
grant execute on function public.submit_game_result(boolean, boolean, text, integer) to authenticated;
revoke all on function public.submit_bg_result(boolean, integer, text, integer, boolean) from public, anon;
grant execute on function public.submit_bg_result(boolean, integer, text, integer, boolean) to authenticated;

select 'unrated_engine_games.sql finished' as result;
