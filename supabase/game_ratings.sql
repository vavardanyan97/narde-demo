-- Separate ratings per game type (Long Narde and backgammon never mix).
-- Run once in the Supabase SQL editor (project seisnfpeyptawraxagvb). Safe to run again.
--
-- What it does:
--   1. game_ratings: one row per player per game type (rating, peak, games, wins).
--      Backgammon ratings live here. The Long Narde rating stays where it is
--      today (profiles.rating, written by submit_game_result), so nothing about
--      Narde changes; its row here is a read-only copy seeded once, for later.
--   2. games.game_type and game_logs.game_type ('narde' by default), so each
--      game's history and logs say which game they were.
--   3. submit_bg_result(): the server-side rating update for a finished
--      backgammon game against the engine. The client only reports the outcome.

create table if not exists public.game_ratings (
  user_id     uuid not null references auth.users(id) on delete cascade,
  game_type   text not null check (game_type in ('narde', 'backgammon')),
  rating      integer not null default 1500,
  peak_rating integer not null default 1500,
  games       integer not null default 0,
  wins        integer not null default 0,
  gammons     integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (user_id, game_type)
);
alter table public.game_ratings enable row level security;
drop policy if exists "game ratings are public" on public.game_ratings;
drop policy if exists "signed-in players read game ratings" on public.game_ratings;
create policy "signed-in players read game ratings" on public.game_ratings for select to authenticated using (true);
-- no insert/update/delete policy: only submit_bg_result (security definer) writes
revoke insert, update, delete, truncate on public.game_ratings from anon, authenticated;
revoke select on public.game_ratings from anon;

alter table public.games     add column if not exists game_type text not null default 'narde';
alter table public.game_logs add column if not exists game_type text not null default 'narde';
create index if not exists games_user_type_created on public.games (user_id, game_type, created_at desc);

-- Narde copy (informational only; profiles.rating stays the Narde source of truth)
do $$ begin
  insert into public.game_ratings (user_id, game_type, rating, peak_rating)
    select id, 'narde', coalesce(rating, 1500), greatest(coalesce(rating, 1500), coalesce(peak_rating, rating, 1500))
    from public.profiles
  on conflict (user_id, game_type) do nothing;
exception when undefined_column then
  insert into public.game_ratings (user_id, game_type, rating, peak_rating)
    select id, 'narde', coalesce(rating, 1500), coalesce(rating, 1500) from public.profiles
  on conflict (user_id, game_type) do nothing;
end $$;

-- Elo against the engine (chess-style, 400 points = 10:1 odds per game).
-- Engine ratings per level, spaced from test matches: Hard beats Medium 65.8%
-- of games (~120 points), Medium beats Easy 89.4% (~380 points). Hard plays
-- about as well as GNU Backgammon's 0-ply level, anchored at 1900.
-- K = 40 for a player's first 20 backgammon games, then 24. Only win or loss
-- moves the rating; gammons and backgammons count in the match score, not here.
create or replace function public.submit_bg_result(
  p_won boolean, p_points integer, p_level text, p_engine_version integer, p_resigned boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  eng integer := case p_level when 'easy' then 1400 when 'hard' then 1900 else 1780 end;
  cur public.game_ratings%rowtype;
  k numeric; expected numeric; delta integer; pts integer := greatest(1, least(3, coalesce(p_points, 1)));
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into public.game_ratings (user_id, game_type) values (uid, 'backgammon') on conflict do nothing;
  select * into cur from public.game_ratings where user_id = uid and game_type = 'backgammon' for update;
  -- light anti-spam: at most one rated backgammon game every 20 seconds
  if cur.games > 0 and cur.updated_at > now() - interval '20 seconds' then
    return json_build_object('new_rating', cur.rating, 'delta', 0, 'rated', false);
  end if;
  k := case when cur.games < 20 then 40 else 24 end;
  expected := 1 / (1 + power(10, (eng - cur.rating) / 400.0));
  delta := round(k * ((case when p_won then 1 else 0 end) - expected));
  update public.game_ratings set
    rating = cur.rating + delta,
    peak_rating = greatest(cur.peak_rating, cur.rating + delta),
    games = cur.games + 1,
    wins = cur.wins + (case when p_won then 1 else 0 end),
    gammons = cur.gammons + (case when p_won and pts >= 2 then 1 else 0 end),
    updated_at = now()
  where user_id = uid and game_type = 'backgammon';
  -- history row; skipped quietly if the games table needs columns this doesn't fill
  begin
    insert into public.games (user_id, game_type, result, is_mars, rating_delta, opponent)
    values (uid, 'backgammon', case when p_won then 'win' else 'loss' end, pts >= 2, delta,
            'Backgammon Engine · ' || initcap(coalesce(p_level, 'medium')));
  exception when others then null;
  end;
  return json_build_object('new_rating', cur.rating + delta, 'delta', delta, 'rated', true);
end $$;
revoke all on function public.submit_bg_result(boolean, integer, text, integer, boolean) from public, anon;
grant execute on function public.submit_bg_result(boolean, integer, text, integer, boolean) to authenticated;
