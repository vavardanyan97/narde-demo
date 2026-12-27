-- Runs after online_v2.sql: guests get a guest profile and are forgotten later; errors can be reported but not read.
\set ON_ERROR_STOP on
create or replace function pg_temp.expect_error(sql text, what text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FAIL (was allowed): %', what; end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into auth.users (id, email, is_anonymous, raw_user_meta_data, created_at) values
  ('a0000000-0000-4000-8000-000000000001', null, true, '{"username":"  Aram the very long name of a guest player "}', now() - interval '40 days'),
  ('a0000000-0000-4000-8000-000000000002', null, true, '{}', now()),
  ('a0000000-0000-4000-8000-000000000003', 'vahe@x.am', false, '{}', now() - interval '400 days');
do $$ begin
  if (select username from public.profiles where id = 'a0000000-0000-4000-8000-000000000001') <> 'Aram the very long name ' and (select length(username) from public.profiles where id = 'a0000000-0000-4000-8000-000000000001') > 24 then raise exception 'FAIL: long name'; end if;
  if not (select is_guest from public.profiles where id = 'a0000000-0000-4000-8000-000000000002') or (select username from public.profiles where id = 'a0000000-0000-4000-8000-000000000002') is not null then raise exception 'FAIL: guest profile'; end if;
  if (select is_guest or username <> 'vahe' from public.profiles where id = 'a0000000-0000-4000-8000-000000000003') then raise exception 'FAIL: account profile'; end if; end $$;
insert into public.matches (status, creator_id, white_id, black_id, updated_at) values ('finished', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', now() - interval '39 days');
do $$ begin
  if public.cleanup_guests() <> 1 then raise exception 'FAIL: cleanup'; end if;
  if (select count(*) from auth.users where id::text like 'a0000000%') <> 2 then raise exception 'FAIL: wrong people removed'; end if; end $$;
set role anon; select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error('select * from public.site_errors', 'anon reads errors');
select pg_temp.expect_error('select public.cleanup_guests()', 'anon removes guests');
select pg_temp.expect_error('select public.owner_errors()', 'anon lists errors');
select pg_temp.expect_error('insert into public.matchmaking_queue (user_id) values (''a0000000-0000-4000-8000-000000000003'')', 'anon writes the search queue');
select public.report_error(null), public.report_error('{}'::jsonb), public.report_error('"x"'::jsonb);
select public.report_error('{"message":"x is not a function","place":"game.html:10","page":"game"}'), public.report_error('{"message":"x is not a function","place":"game.html:10","page":"game"}');
do $$ begin if public.new_errors(6) <> 1 then raise exception 'FAIL: count %', public.new_errors(6); end if; end $$;
select count(public.report_error(jsonb_build_object('message', 'e' || i))) from generate_series(1, 80) i;
reset role;
do $$ begin if (select count(*) from public.site_errors) > 50 then raise exception 'FAIL: no cap on errors'; end if;
  if (select times from public.site_errors where message like 'x is%') <> 2 then raise exception 'FAIL: not grouped'; end if; end $$;
set role authenticated; select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999992', false);
select pg_temp.expect_error('select public.owner_errors()', 'a player lists errors');
select pg_temp.expect_error('select public.owner_fixed(''x'')', 'a player closes errors');
select pg_temp.expect_error('update public.matchmaking_queue set rating = 1', 'a player edits the queue');
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999991', false);
do $$ declare j jsonb := public.owner_errors(); begin
  if jsonb_array_length(j) < 1 then raise exception 'FAIL: owner sees nothing'; end if; perform public.owner_fixed(j->0->>'key');
  if jsonb_array_length(public.owner_errors()) >= jsonb_array_length(j) and jsonb_array_length(j) < 30 then raise exception 'FAIL: not closed'; end if; end $$;
reset role;
select 'online v2 checks passed';
