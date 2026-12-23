-- Unfinished online games: the clock, how a game ended, and closing what was left behind.
-- Safe to run more than once. Run it BEFORE deploying the new "game" edge function,
-- which writes these columns.
--
-- Rules (the code is supabase/functions/game/clock.ts):
--  * each move has an allowance (45 s ranked, 2 min with a friend); time over it
--    comes out of a time bank for the whole game (3 min ranked, 10 min with a friend)
--  * out of time after your first move: a loss, scored like a resignation
--  * out of time, or leaving, before your first move: the game is called off (status 'aborted')
--  * invites nobody joined expire after a day (status 'expired')

alter table public.matches add column if not exists turn_started_at timestamptz;
alter table public.matches add column if not exists move_ms integer;
alter table public.matches add column if not exists bank jsonb;
-- bear_off | resign | timeout | no_first_move | abandoned | expired | cancelled
alter table public.matches add column if not exists end_reason text;
alter table public.games add column if not exists end_reason text;

create index if not exists matches_active_turn_started on public.matches (turn_started_at) where status = 'active';
create index if not exists matches_waiting_created on public.matches (created_at) where status = 'waiting';

-- Games left open before the clock existed (the July tests): called off, no rating change.
update public.matches set status = 'aborted', end_reason = 'abandoned', dice = null, updated_at = now()
 where status = 'active' and turn_started_at is null and updated_at < now() - interval '1 day';
-- Invites nobody joined within a day.
update public.matches set status = 'expired', end_reason = 'expired', updated_at = now()
 where status = 'waiting' and created_at < now() - interval '1 day';
-- Searches whose page was closed long ago.
delete from public.matchmaking_queue where enqueued_at < now() - interval '1 hour';
