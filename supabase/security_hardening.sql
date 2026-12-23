-- Security hardening for the Narde database. Run once in the Supabase SQL
-- editor, AFTER game_ratings.sql. Safe to run again. Tested on a local copy
-- (tests/sql) with the same tables the live site uses.
--
-- What it closes:
--   1. Players can't change their own rating, wins, streak or history through
--      the public API. Only the server functions (submit_game_result,
--      submit_bg_result) write those. Players can still change their own
--      username and country.
--   2. People who aren't signed in can't list every player, read game history
--      or game logs, or see open matches with their invite codes.
--   3. Game logs: a player can add only their own, can't edit or delete them,
--      can read only their own, and a single log is capped at 256 KB.
--   4. The rating functions can only be called by signed-in players.
--
-- It changes nothing about online play's server function, which writes with
-- its own server key. See security_matches.sql for the online-match fixes.

-- 0. Stop if a rating function would lose its write access: both must run as
--    SECURITY DEFINER (with the table owner's rights), as game_ratings.sql does.
do $$ declare f record; begin
  for f in select p.proname, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('submit_game_result', 'submit_bg_result') loop
    if not f.prosecdef then
      raise exception 'Stopped before changing anything: public.% is not SECURITY DEFINER, so it writes with the player''s own rights and this script would break it. Send the output of supabase/security_audit.sql to Claude.', f.proname;
    end if;
  end loop;
end $$;

-- 1. profiles: ratings and stats are server-only; username/country stay editable
alter table public.profiles enable row level security;
revoke insert, update, delete, truncate, references, trigger on public.profiles from anon, authenticated;
do $$ declare c text; begin
  foreach c in array array['username', 'country', 'avatar_url'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = c) then
      execute format('grant update (%I) on public.profiles to authenticated', c);
    end if;
  end loop;
end $$;
revoke select on public.profiles from anon;
grant select on public.profiles to authenticated;

-- 2. games (history): written only by the rating functions
alter table public.games enable row level security;
revoke insert, update, delete, truncate, references, trigger on public.games from anon, authenticated;
revoke select on public.games from anon;
grant select on public.games to authenticated;

-- 3. game_logs: insert and read your own only, no edits, size cap.
--    Once game_logs_v2.sql has run, it owns these rules (logs are written only
--    through log_engine_game and the "game" server function), so this part
--    leaves them alone.
do $$ begin
  if to_regprocedure('public.log_engine_game(text,integer,text,boolean,integer,boolean,jsonb,jsonb,jsonb)') is not null then
    raise notice 'game_logs: rules come from game_logs_v2.sql, left as they are';
    return;
  end if;
  alter table public.game_logs enable row level security;
  revoke all on public.game_logs from anon;
  revoke update, delete, truncate, references, trigger on public.game_logs from authenticated;
  grant select, insert on public.game_logs to authenticated;
  declare p record; begin
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'game_logs' loop
      execute format('drop policy %I on public.game_logs', p.policyname);
    end loop;
  end;
  create policy "players add their own game logs" on public.game_logs for insert to authenticated
    with check (user_id = auth.uid());
  create policy "players read their own game logs" on public.game_logs for select to authenticated
    using (user_id = auth.uid());
end $$;
do $$ begin
  alter table public.game_logs add constraint game_logs_size_cap
    check (pg_column_size(turns) + coalesce(pg_column_size(flags), 0) < 262144) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  if exists (select 1 from information_schema.sequences where sequence_schema = 'public' and sequence_name = 'game_logs_id_seq') then
    revoke all on sequence public.game_logs_id_seq from anon;
  end if;
end $$;

-- game_ratings (from game_ratings.sql): server-only writes, signed-in reads
do $$ begin
  if to_regclass('public.game_ratings') is not null then
    execute 'revoke insert, update, delete, truncate, references, trigger on public.game_ratings from anon, authenticated';
    execute 'revoke select on public.game_ratings from anon';
    execute 'grant select on public.game_ratings to authenticated';
  end if;
end $$;

-- 4. matches: nobody who isn't signed in needs to read them
revoke all on public.matches from anon;

-- 5. rating functions: signed-in players only
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('submit_game_result', 'submit_bg_result') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

select 'security_hardening.sql finished' as result;
