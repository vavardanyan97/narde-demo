-- Runs after 00_mock_supabase.sql, game_ratings.sql, security_hardening.sql
-- and security_matches.sql. Every check raises an exception on failure.
\set ON_ERROR_STOP on
create or replace function pg_temp.expect_denied(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when insufficient_privilege or check_violation then return; end;
  raise exception 'FAIL (was allowed): %', what;
end $$;
create or replace function pg_temp.expect_error(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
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
select pg_temp.expect_denied('select * from public.match_turns', 'anon reads online turns');
select pg_temp.expect_denied('select * from public.engine_losses', 'anon reads the engine study view');
-- a guest's game is logged (game_logs_v2.sql), with no user attached, and the shared guest cap holds
do $$ declare r json; i int; n int := 0; begin
  for i in 1..25 loop
    r := public.log_engine_game('narde', 20, 'hard', true, 1, false, '[{"p":"you","d":[6,5],"m":[]}]'::jsonb);
    if (r->>'logged')::boolean then n := n + 1; end if;
  end loop;
  if n <> 20 then raise exception 'FAIL: guest cap let % logs in, expected 20', n; end if;
end $$;
select pg_temp.expect_error($$select public.log_engine_game('narde', 20, 'hard', true, 1, false, to_jsonb(array_fill('{"p":"you"}'::jsonb, array[900])))$$, 'guest logs 900 turns');
select pg_temp.expect_error($$select public.log_engine_game('narde', 20, 'hard', true, 3, false, '[{"p":"you"}]')$$, 'guest logs 3 points in Narde');
select pg_temp.expect_error($$select public.log_engine_game('chess', 20, 'hard', true, 1, false, '[{"p":"you"}]')$$, 'guest logs another game type');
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
select pg_temp.expect_denied($$insert into public.game_logs (user_id, engine_version, result, turns) values (auth.uid(), 19, 'win', '[{"p":"you"}]')$$, 'player inserts a log directly (could fake server_checked)');
select pg_temp.expect_denied($$insert into public.match_turns (match_id, n, player, dice) values (gen_random_uuid(), 1, 1, '[1,2]')$$, 'player writes an online turn');
select pg_temp.expect_denied('select * from public.match_turns', 'player reads online turns');
select pg_temp.expect_denied('select * from public.engine_losses', 'player reads the engine study view');
select pg_temp.expect_error($$select public.log_engine_game('narde', 20, 'hard', true, 1, false, to_jsonb(repeat('x', 40000)))$$, 'player logs a non-list');
select pg_temp.expect_error($$select public.log_engine_game('narde', 20, 'god', true, 1, false, '[{"p":"you"}]')$$, 'player logs a made-up level');
do $$ declare r json; begin
  r := public.log_engine_game('narde', 19, 'hard', true, 1, false, '[{"p":"you","d":[6,5],"m":[{"f":24,"t":18,"die":6,"k":"move"}]}]'::jsonb, '[]'::jsonb, '{"you":"white"}'::jsonb);
  if (r->>'logged')::boolean is not true then raise exception 'FAIL: alice''s log was not saved %', r; end if;
  r := public.log_engine_game('backgammon', 2, 'hard', false, 2, true, '[{"p":"engine","d":[3,1],"m":[]}]'::jsonb);
  if (r->>'logged')::boolean is not false then raise exception 'FAIL: two logs within 5 seconds %', r; end if;
end $$;
do $$ begin
  if (select count(*) from public.game_logs where server_checked or source <> 'computer') <> 0 then raise exception 'FAIL: a browser log claims to be server-checked'; end if;
  if (select level from public.game_logs) <> 'hard' then raise exception 'FAIL: level not stored'; end if;
end $$;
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
-- an online game as the server writes it: both players can read it, nobody else
insert into public.game_logs (user_id, opponent_id, match_id, source, server_checked, game_type, result, points, turns)
  values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', gen_random_uuid(), 'online', true, 'narde', 'loss', 1, '[{"p":"w","d":[1,2],"m":[]}]');
insert into auth.users values ('33333333-3333-3333-3333-333333333333', 'c@example.com') on conflict do nothing;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
do $$ begin
  if (select count(*) from public.game_logs where source = 'online') <> 1 then raise exception 'FAIL: the opponent can''t read the online log'; end if;
  if (select count(*) from public.game_logs where user_id is null) <> 0 then raise exception 'FAIL: alice reads guest logs'; end if;
end $$;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
do $$ begin
  if (select count(*) from public.game_logs) <> 0 then raise exception 'FAIL: a third player reads someone''s logs'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.engine_losses) <> 21 then raise exception 'FAIL: study view should list 20 guest + 1 alice engine losses, got %', (select count(*) from public.engine_losses); end if;
end $$;
select 'all SQL security checks passed' as result;
