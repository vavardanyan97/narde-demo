-- Checks for supabase/unfinished_games.sql: old games left open before the clock
-- are called off with no rating change, old invites expire, fresh games are left
-- alone, and players still can't touch a match row (the clock lives there).
\set ON_ERROR_STOP on
insert into auth.users (id) values ('33333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into public.matches (id, status, is_rated, white_id, black_id, updated_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'active', true, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', now() - interval '160 days'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'active', true, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', now() - interval '2 hours');
insert into public.matches (id, status, invite_code, creator_id, created_at) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'waiting', 'OLDONE', '33333333-3333-3333-3333-333333333333', now() - interval '150 days'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'waiting', 'NEWONE', '33333333-3333-3333-3333-333333333333', now() - interval '1 hour');
insert into public.matches (id, status, is_rated, white_id, black_id, turn, turn_started_at, move_ms, bank, updated_at) values
  ('aaaaaaaa-0000-0000-0000-000000000005', 'active', true, '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', 1, now() - interval '3 days', 45000, '{"1":180000,"-1":180000}', now() - interval '3 days');
create temp table rating_before as select id, rating, games from public.profiles;
\i supabase/unfinished_games.sql
do $$
declare s text; r text;
begin
  select status, end_reason into s, r from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  if s <> 'aborted' or r <> 'abandoned' then raise exception 'FAIL: old open game not called off (%/%)', s, r; end if;
  select status into s from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000002';
  if s <> 'active' then raise exception 'FAIL: a game from two hours ago was closed'; end if;
  select status into s from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000003';
  if s <> 'expired' then raise exception 'FAIL: old invite not expired'; end if;
  select status into s from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000004';
  if s <> 'waiting' then raise exception 'FAIL: fresh invite expired'; end if;
  -- a game with a clock is the edge function's to score (a loss on time can move ratings), never the migration's
  select status into s from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000005';
  if s <> 'active' then raise exception 'FAIL: migration scored a clocked game'; end if;
  if exists (select 1 from public.profiles p join rating_before b using (id) where p.rating <> b.rating or p.games <> b.games) then
    raise exception 'FAIL: closing old games changed a rating or stats'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  begin update public.matches set bank = '{"1":999999999,"-1":0}' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
  exception when insufficient_privilege then return; end;
  if exists (select 1 from public.matches where id = 'aaaaaaaa-0000-0000-0000-000000000002' and bank is not null) then
    raise exception 'FAIL: a player gave themselves more time'; end if;
end $$;
reset role;
select 'unfinished games checks passed' as result;
