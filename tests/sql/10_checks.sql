-- Runs after 00_mock_supabase.sql, game_ratings.sql, security_hardening.sql
-- and security_matches.sql. Every check raises an exception on failure.
\set ON_ERROR_STOP on
create or replace function pg_temp.expect_denied(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when insufficient_privilege or check_violation then return; end;
  raise exception 'FAIL (was allowed): %', what;
end $$;
create or replace function pg_temp.as_user(uid text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', uid, false) $$;

-- ---------- someone who isn't signed in ----------
set role anon;
select pg_temp.as_user('');
select pg_temp.expect_denied('select * from public.profiles', 'anon lists players');
select pg_temp.expect_denied('select * from public.matches', 'anon reads matches and invite codes');
select pg_temp.expect_denied('select * from public.games', 'anon reads game history');
select pg_temp.expect_denied('select * from public.game_logs', 'anon reads game logs');
select pg_temp.expect_denied('select * from public.game_ratings', 'anon reads ratings');
select pg_temp.expect_denied($$insert into public.game_logs (user_id, turns) values ('11111111-1111-1111-1111-111111111111', '[]')$$, 'anon writes game logs');
select pg_temp.expect_denied('select public.submit_game_result(true, true, ''hard'', 19)', 'anon calls submit_game_result');
select pg_temp.expect_denied('select public.submit_bg_result(true, 3, ''hard'', 1, false)', 'anon calls submit_bg_result');
reset role;

-- ---------- alice, signed in ----------
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.expect_denied('update public.profiles set rating = 3000 where id = auth.uid()', 'player sets own rating');
select pg_temp.expect_denied('update public.profiles set wins = 999, streak = 99 where id = auth.uid()', 'player sets own wins');
select pg_temp.expect_denied($$insert into public.games (user_id, result, rating_delta) values (auth.uid(), 'win', 500)$$, 'player adds fake history');
select pg_temp.expect_denied('delete from public.games where user_id = auth.uid()', 'player deletes own losses');
select pg_temp.expect_denied($$insert into public.game_ratings (user_id, game_type, rating) values (auth.uid(), 'backgammon', 2500)$$, 'player writes a backgammon rating');
select pg_temp.expect_denied('update public.game_ratings set rating = 2500', 'player edits a backgammon rating');
select pg_temp.expect_denied($$insert into public.game_logs (user_id, turns) values ('22222222-2222-2222-2222-222222222222', '[]')$$, 'player writes a log as someone else');
select pg_temp.expect_denied($$insert into public.game_logs (user_id, turns) values (auth.uid(), to_jsonb(repeat('x', 400000)))$$, 'player stores a huge log');
select pg_temp.expect_denied('update public.game_logs set result = ''win''', 'player edits logs');
select pg_temp.expect_denied('update public.matches set winner = 1', 'player edits a match');
-- allowed
update public.profiles set username = 'alice2', country = 'AM' where id = auth.uid();
insert into public.game_logs (user_id, engine_version, result, turns) values (auth.uid(), 19, 'win', '[{"p":"you"}]');
do $$ begin
  if (select count(*) from public.game_logs) <> 1 then raise exception 'FAIL: alice should see only her own log'; end if;
  if (select count(*) from public.matches where invite_code = 'SECRET') <> 0 then raise exception 'FAIL: alice sees bob''s invite code'; end if;
  if (select count(*) from public.matches) <> 1 then raise exception 'FAIL: alice should see her own active match'; end if;
  if (select count(*) from public.profiles) <> 2 then raise exception 'FAIL: signed-in players should see player names'; end if;
end $$;
-- the server functions still work, and engine games are practice: no rating change (unrated_engine_games.sql)
do $$ declare r json; begin
  r := public.submit_game_result(true, true, 'hard', 19);
  if (r->>'delta')::int <> 0 or (r->>'rated')::boolean is not false then raise exception 'FAIL: engine Narde game moved the rating %', r; end if;
  r := public.submit_game_result(true, true, 'hard', 19);          -- within 20 seconds: not recorded twice
  if (r->>'recorded')::boolean is not false then raise exception 'FAIL: Narde anti-spam %', r; end if;
  r := public.submit_bg_result(true, 2, 'hard', 1, false);
  if (r->>'rated')::boolean is not false or (r->>'delta')::int <> 0 then raise exception 'FAIL: engine backgammon game moved the rating %', r; end if;
  r := public.submit_bg_result(true, 2, 'hard', 1, false);
  if (r->>'recorded')::boolean is not false then raise exception 'FAIL: backgammon anti-spam %', r; end if;
end $$;
do $$ begin
  if (select rating from public.profiles where id = auth.uid()) <> 1500 then raise exception 'FAIL: Narde rating changed'; end if;
  if (select wins from public.profiles where id = auth.uid()) <> 1 then raise exception 'FAIL: practice stats not counted'; end if;
  if (select rating from public.game_ratings where user_id = auth.uid() and game_type = 'backgammon') <> 1500 then raise exception 'FAIL: backgammon rating changed'; end if;
  if (select count(*) from public.games where user_id = auth.uid() and rating_delta = 0) <> 2 then raise exception 'FAIL: history rows'; end if;
end $$;
-- bob: a backgammon game that just ended must not swallow his Narde result
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
do $$ declare r json; begin
  r := public.submit_bg_result(false, 1, 'easy', 1, false);
  r := public.submit_game_result(true, false, 'easy', 19);
  if (r->>'recorded')::boolean is not true then raise exception 'FAIL: a backgammon game blocked the next Narde result %', r; end if;
end $$;
reset role;
select 'all SQL security checks passed' as result;
