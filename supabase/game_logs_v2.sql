-- Move-by-move game logs for studying the engines (Vahe, Dec 23, 2026: "I want
-- it to be logged if it didn't hurt us so we can understand from losses how to
-- make engine stronger").
--
-- What gets logged
--   * Games against the computer, Long Narde and backgammon, signed in or guest:
--     every turn's dice and moves, the engine version and level, the result,
--     the final score (1, 2 for mars/gammon, 3 for backgammon) and resignations.
--     The browser sends the log once, when the game ends, through
--     log_engine_game(). These logs are study data written by the browser, so
--     they are marked server_checked = false and nothing else reads them.
--   * Online games: the "game" server function writes each turn into
--     match_turns as it referees it, and copies the whole game into game_logs
--     when the match ends (source 'online', server_checked = true).
--
-- What it can't do
--   * Logs never feed ratings, history or stats. submit_game_result and
--     submit_bg_result don't read them.
--   * Players read only their own logs (online: both players of that match).
--     Nobody can edit or delete a log, or write one in someone else's name, or
--     write one that claims to be server-checked or online.
--   * Size: a log is at most 32 KB (a real game is about 2 KB) and 800 turns.
--     Signed-in players can log one game every 5 seconds. Guests share a cap
--     of 20 logs every 10 minutes, so the table can't be flooded.
--
-- Turn format (same as the pages already keep for the Review page)
--   Narde:      {p:'you'|'engine' (online: 'w'|'b'), d:[d1,d2], m:[{f,t,die,k}]}
--               f/t are points 1..24 counted from that player's own start,
--               k is 'move' or 'off'. The human plays White against the computer.
--   Backgammon: {p:'you'|'engine', d:[d1,d2], m:[{f,t,d,h}]} in bg_engine.js
--               coordinates, h = 1 when the move hits.
--   An empty m means the player had no legal move with those dice.
--
-- Safe to run again.

alter table public.game_logs add column if not exists source text not null default 'computer';
alter table public.game_logs add column if not exists server_checked boolean not null default false;
alter table public.game_logs add column if not exists level text;
alter table public.game_logs add column if not exists points int;
alter table public.game_logs add column if not exists resigned boolean not null default false;
alter table public.game_logs add column if not exists opponent_id uuid;
alter table public.game_logs add column if not exists match_id uuid;
alter table public.game_logs add column if not exists meta jsonb not null default '{}'::jsonb;
-- logs from before this file: the score is known from the mars flag
update public.game_logs set points = case when is_mars then 2 else 1 end where points is null;
do $$ begin
  alter table public.game_logs add constraint game_logs_source_ok check (source in ('computer', 'online'));
exception when duplicate_object then null; end $$;
create unique index if not exists game_logs_match_once on public.game_logs (match_id) where match_id is not null;
create index if not exists game_logs_study on public.game_logs (source, game_type, result, created_at);
create index if not exists game_logs_owner on public.game_logs (user_id, created_at);

-- Only the two functions below write logs now. The browser's old direct insert
-- is closed, so a page can't set server_checked or source itself.
revoke insert, update, delete, truncate, references, trigger on public.game_logs from anon, authenticated;
revoke all on public.game_logs from anon;
grant select on public.game_logs to authenticated;
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'game_logs' loop
    execute format('drop policy %I on public.game_logs', p.policyname);
  end loop;
end $$;
create policy "players read their own game logs" on public.game_logs for select to authenticated
  using (user_id = auth.uid() or opponent_id = auth.uid());

create or replace function public.log_engine_game(
  p_game_type text, p_engine_version int, p_level text, p_won boolean, p_points int,
  p_resigned boolean, p_turns jsonb, p_flags jsonb default '[]'::jsonb, p_meta jsonb default '{}'::jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if p_game_type is null or p_game_type not in ('narde', 'backgammon') then raise exception 'bad game type'; end if;
  if p_level is not null and p_level not in ('easy', 'medium', 'hard') then raise exception 'bad level'; end if;
  if p_points is null or p_points < 1 or p_points > (case when p_game_type = 'narde' then 2 else 3 end) then raise exception 'bad points'; end if;
  if p_won is null then raise exception 'bad result'; end if;
  if p_turns is null or jsonb_typeof(p_turns) <> 'array' or jsonb_array_length(p_turns) < 1
     or jsonb_array_length(p_turns) > 800 or pg_column_size(p_turns) > 32768 then raise exception 'bad turns'; end if;
  if p_flags is null then p_flags := '[]'::jsonb; end if;
  if jsonb_typeof(p_flags) <> 'array' or jsonb_array_length(p_flags) > 200 then raise exception 'bad flags'; end if;
  if p_meta is null then p_meta := '{}'::jsonb; end if;
  if jsonb_typeof(p_meta) <> 'object' or pg_column_size(p_meta) > 2048 then raise exception 'bad meta'; end if;
  if uid is not null then
    if exists (select 1 from public.game_logs where user_id = uid and source = 'computer' and created_at > now() - interval '5 seconds') then
      return json_build_object('logged', false, 'reason', 'too soon');
    end if;
  else
    -- one lock for all guest logs, so the shared cap below holds under load
    perform pg_advisory_xact_lock(hashtext('narde_guest_game_logs'));
    if (select count(*) from public.game_logs where user_id is null and created_at > now() - interval '10 minutes') >= 20 then
      return json_build_object('logged', false, 'reason', 'busy');
    end if;
  end if;
  insert into public.game_logs (user_id, game_type, engine_version, level, result, is_mars, points, resigned,
                                turns, flags, meta, source, server_checked)
  values (uid, p_game_type, p_engine_version, p_level, case when p_won then 'win' else 'loss' end, p_points >= 2, p_points,
          coalesce(p_resigned, false), p_turns, p_flags, p_meta, 'computer', false);
  return json_build_object('logged', true);
end $$;
revoke all on function public.log_engine_game(text, int, text, boolean, int, boolean, jsonb, jsonb, jsonb) from public;
grant execute on function public.log_engine_game(text, int, text, boolean, int, boolean, jsonb, jsonb, jsonb) to anon, authenticated;

-- Online turns as the server referees them. Only the "game" server function
-- (service role) reads or writes this table; players see the copy in game_logs.
create table if not exists public.match_turns (
  match_id uuid not null,
  n int not null,
  player int not null,
  dice jsonb not null,
  moves jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (match_id, n)
);
alter table public.match_turns enable row level security;
revoke all on public.match_turns from anon, authenticated;

-- For the engine study: games against the computer that the engine lost.
-- Not reachable from the site (no grants to anon or signed-in players).
create or replace view public.engine_losses with (security_invoker = true) as
  select id, created_at, game_type, engine_version, level, points, resigned, user_id is null as guest,
         jsonb_array_length(turns) as n_turns, turns, flags, meta
  from public.game_logs
  where source = 'computer' and result = 'win';
revoke all on public.engine_losses from anon, authenticated;
