-- Runs after insights_and_days.sql: who can write, who can read, and that the report adds up.
\set ON_ERROR_STOP on
create or replace function pg_temp.expect_error(sql text, what text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FAIL (was allowed): %', what; end $$;
create or replace function pg_temp.ev(v int, s int, x jsonb) returns void language sql as $$ select public.track(jsonb_build_object('vid', '00000000-0000-4000-8000-00000000000' || v, 'sid', '10000000-0000-4000-8000-00000000000' || s, 'page', 'home', 'lang', 'hy', 'phone', true, 'signed', false) || x) $$;
insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999991', 'owner@x'), ('99999999-9999-9999-9999-999999999992', 'other@x') on conflict do nothing;
delete from public.site_events; delete from public.site_owners; insert into public.site_owners values ('99999999-9999-9999-9999-999999999991');
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error('select * from public.site_events', 'anon reads events');
select pg_temp.expect_error('insert into public.site_events (vid, sid, name) values (gen_random_uuid(), gen_random_uuid(), ''page'')', 'anon writes events directly');
select pg_temp.expect_error('select public.owner_report(14)', 'anon reads the report');
select pg_temp.expect_error('select public.sync_days(array[current_date])', 'anon syncs days');
-- junk is dropped quietly
select public.track('[]'::jsonb), public.track(null), public.track('{"name":"page"}'::jsonb), public.track('{"name":"page","vid":"x","sid":"y"}'::jsonb), public.track('{"name":"evil","vid":"00000000-0000-4000-8000-000000000001","sid":"00000000-0000-4000-8000-000000000001"}'::jsonb);
-- visitor 1 finishes two games; 2 leaves after 5 turns; 3 only looks at the board; 4 only opens Home
select pg_temp.ev(1, 1, '{"name":"page"}'), pg_temp.ev(2, 2, '{"name":"page"}'), pg_temp.ev(3, 3, '{"name":"page"}'), pg_temp.ev(4, 4, '{"name":"page"}');
select pg_temp.ev(1, 1, jsonb_build_object('name', 'game', 'game', 'narde', 'level', 'easy', 'gid', g, 'n', n, 'detail', d)) from (values ('20000000-0000-4000-8000-000000000001', 0, 'open'), ('20000000-0000-4000-8000-000000000001', 30, 'win'), ('20000000-0000-4000-8000-000000000002', 0, 'open'), ('20000000-0000-4000-8000-000000000002', 28, 'loss')) x(g, n, d);
select pg_temp.ev(2, 2, jsonb_build_object('name', 'game', 'game', 'backgammon', 'level', 'hard', 'gid', '20000000-0000-4000-8000-000000000003', 'n', n, 'detail', d)) from (values (0, 'open'), (1, 'play'), (5, 'leave')) x(n, d);
select pg_temp.ev(3, 3, '{"name":"game","game":"narde","level":"medium","gid":"20000000-0000-4000-8000-000000000004","n":0,"detail":"open"}');
reset role;
do $$ begin if (select count(*) from public.site_events) <> 12 then raise exception 'FAIL: % events kept', (select count(*) from public.site_events); end if; end $$;
update public.site_events set at = at - interval '1 hour';
insert into public.site_events (at, vid, sid, name) select now() - interval '3 days', vid, gen_random_uuid(), 'page' from public.site_events where vid = '00000000-0000-4000-8000-000000000001' limit 1;
set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999992', false);
select pg_temp.expect_error('select public.owner_report(14)', 'another player reads the report');
select pg_temp.expect_error('select * from public.site_owners', 'a player reads the owners');
select pg_temp.expect_error('insert into public.site_owners values (auth.uid())', 'a player makes himself owner');
select pg_temp.expect_error('select * from public.play_days', 'a player reads days directly');
do $$ declare j json; begin
  j := public.sync_days(array[current_date, current_date - 1, current_date - 500, current_date + 30]);
  if json_array_length(j) <> 2 then raise exception 'FAIL: days %', j; end if;
  if json_array_length(public.sync_days('{}'::date[])) <> 2 then raise exception 'FAIL: days not kept'; end if; end $$;
select pg_temp.expect_error('select public.sync_days(array(select current_date - i from generate_series(1, 61) i))', '61 days at once');
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999991', false);
do $$ declare r jsonb := public.owner_report(14); begin
  if json_array_length(public.sync_days('{}'::date[])) <> 0 then raise exception 'FAIL: saw another player''s days'; end if;
  if r->'steps' <> '[4, 3, 2, 1, 1, 1]' then raise exception 'FAIL: steps %', r->'steps'; end if;
  if r->'left_at' <> '[1, 0, 1, 0, 0]' then raise exception 'FAIL: left_at %', r->'left_at'; end if;
  if (r->>'cohort')::int < 1 or (r->>'came_back')::int <> 1 then raise exception 'FAIL: return % of %', r->'came_back', r->'cohort'; end if;
  if jsonb_array_length(r->'by_day') <> 14 or jsonb_array_length(r->'games') <> 2 then raise exception 'FAIL: %', r; end if; end $$;
reset role;
-- one browser can't flood it
set role anon; select count(pg_temp.ev(5, 5, '{"name":"page"}')) from generate_series(1, 700); reset role;
do $$ begin if (select count(*) from public.site_events where vid = '00000000-0000-4000-8000-000000000005') > 500 then raise exception 'FAIL: no cap'; end if; end $$;
select 'insights checks passed';
