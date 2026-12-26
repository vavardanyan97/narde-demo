-- Where players stop (site_events, read only by the owner through owner_report) and the days a
-- signed-in player has played (play_days, for "Days in a row"). Safe to run again.
begin;

create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  vid uuid not null, sid uuid not null,
  name text not null, page text, game text, level text, gid uuid,
  n int, secs int, detail text, lang text, phone boolean, signed boolean
);
create index if not exists site_events_vid_at on public.site_events (vid, at);
create index if not exists site_events_at on public.site_events (at);
create index if not exists site_events_gid on public.site_events (gid) where gid is not null;
alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;

create table if not exists public.site_owners (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.site_owners enable row level security;
revoke all on public.site_owners from anon, authenticated;

create table if not exists public.play_days (
  user_id uuid not null references auth.users(id) on delete cascade, day date not null, primary key (user_id, day));
alter table public.play_days enable row level security;
revoke all on public.play_days from anon, authenticated;

-- Anyone may add an event, only of these kinds and sizes; nobody can read them back.
-- Over a cap the event is dropped quietly: counting must never get in a player's way.
create or replace function public.track(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid; s uuid; g uuid; nm text := p->>'name';
begin
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 1500 then return; end if;
  if nm is null or nm not in ('page', 'game', 'lesson', 'daily', 'search', 'invite') then return; end if;
  begin v := (p->>'vid')::uuid; s := (p->>'sid')::uuid; g := (p->>'gid')::uuid; exception when others then return; end;
  if v is null or s is null then return; end if;
  if (select count(*) from public.site_events where vid = v and at > now() - interval '1 day') >= 500 then return; end if;
  if (select count(*) from public.site_events where at > now() - interval '1 minute') >= 600 then return; end if;
  insert into public.site_events (vid, sid, name, page, game, level, gid, n, secs, detail, lang, phone, signed)
  values (v, s, nm, left(p->>'page', 20),
    case when p->>'game' in ('narde', 'backgammon', 'online') then p->>'game' end,
    case when p->>'level' in ('easy', 'medium', 'hard', 'ranked', 'friend') then p->>'level' end, g,
    case when p->>'n' ~ '^\d{1,3}$' then (p->>'n')::int end, case when p->>'secs' ~ '^\d{1,5}$' then (p->>'secs')::int end,
    left(p->>'detail', 12), left(p->>'lang', 5), (p->>'phone') = 'true', (p->>'signed') = 'true');
  if random() < 0.005 then delete from public.site_events where at < now() - interval '180 days'; end if;
end $$;
revoke all on function public.track(jsonb) from public;
grant execute on function public.track(jsonb) to anon, authenticated;

-- Adds the days this device knows (the last 60 only) and returns the account's days.
create or replace function public.sync_days(p_days date[]) returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if coalesce(array_length(p_days, 1), 0) > 60 then raise exception 'too many days'; end if;
  insert into public.play_days (user_id, day)
    select uid, d from unnest(p_days) d where d between current_date - 90 and current_date + 1 on conflict do nothing;
  return (select coalesce(json_agg(day order by day), '[]'::json) from
    (select day from public.play_days where user_id = uid order by day desc limit 400) x);
end $$;
revoke all on function public.sync_days(date[]) from public, anon;
grant execute on function public.sync_days(date[]) to authenticated;

-- Everything stats.html shows, as one JSON. Only for people in site_owners.
create or replace function public.owner_report(p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare z text := 'Asia/Yerevan'; d0 date := (now() at time zone z)::date - (least(greatest(coalesce(p_days, 14), 1), 180) - 1); r jsonb;
begin
  if auth.uid() is null or not exists (select 1 from public.site_owners where user_id = auth.uid()) then raise exception 'owners only' using errcode = '42501'; end if;
  with e as (select *, (at at time zone z)::date as d from public.site_events),
  firsts as (select vid, min(d) as first_day from e group by vid),
  w as (select * from e where d >= d0),
  g as ( -- one row a game: how far it got and how it ended
    select gid, min(vid::text) as vid, min(game) as game, min(level) as level, coalesce(max(n), 0) as turns, max(at) as last_at,
      max(detail) filter (where detail in ('win', 'loss', 'resign', 'timeout', 'off')) as ended
    from w where name = 'game' and gid is not null and game is not null group by gid),
  gs as (select *, case when ended is not null then ended when last_at > now() - interval '30 minutes' then 'playing' else 'left' end as fate from g),
  days as (select generate_series(d0, (now() at time zone z)::date, interval '1 day')::date as d),
  cohort as (select f.vid, f.first_day from firsts f where f.first_day >= d0 and f.first_day < (now() at time zone z)::date)
  select jsonb_build_object(
    'from', d0, 'visitors', (select count(distinct vid) from w), 'new', (select count(*) from firsts where first_day >= d0),
    'steps', jsonb_build_array(
      (select count(distinct vid) from w),
      (select count(distinct vid) from gs),
      (select count(distinct vid) from gs where turns >= 1),
      (select count(distinct vid) from gs where fate in ('win', 'loss')),
      (select count(*) from (select vid from gs where fate in ('win', 'loss') group by vid having count(*) >= 2) x),
      (select count(*) from (select vid from w group by vid having count(distinct d) >= 2) x)),
    'cohort', (select count(*) from cohort),
    'came_back', (select count(*) from cohort c where exists (select 1 from e where e.vid = c.vid and e.d > c.first_day)),
    'by_day', (select jsonb_agg(jsonb_build_object('d', days.d, 'v', (select count(distinct vid) from w where w.d = days.d),
      'g', (select count(distinct gid) from w where w.d = days.d and detail in ('win', 'loss'))) order by days.d) from days),
    'games', (select coalesce(jsonb_agg(x), '[]') from (select game, level, count(*) filter (where turns >= 1) as started, count(*) filter (where fate in ('win', 'loss')) as finished,
      count(*) filter (where fate = 'win') as won, count(*) filter (where fate = 'resign') as resigned, count(*) filter (where fate = 'timeout') as timeout,
      count(*) filter (where fate = 'left' and turns >= 1) as "left" from gs group by game, level having count(*) filter (where turns >= 1) > 0 order by 3 desc) x),
    'left_at', (select jsonb_build_array(count(*) filter (where turns = 0), count(*) filter (where turns between 1 and 3), count(*) filter (where turns between 4 and 10),
      count(*) filter (where turns between 11 and 20), count(*) filter (where turns > 20)) from gs where fate in ('left', 'resign')),
    'lessons', (select coalesce(jsonb_agg(x order by game desc, n), '[]') from (select game, n, count(distinct vid) filter (where detail = 'start') as started,
      count(distinct vid) filter (where detail = 'done') as done from w where name = 'lesson' and n is not null group by game, n) x),
    'daily', (select jsonb_build_object('opened', count(distinct vid) filter (where detail = 'start'), 'finished', count(distinct vid) filter (where detail in ('solved', 'seen')),
      'solved', count(distinct vid) filter (where detail = 'solved'), 'shared', count(*) filter (where detail = 'share')) from w where name = 'daily'),
    'search', (select jsonb_build_object('started', count(*) filter (where detail = 'start'), 'found', count(*) filter (where detail = 'found'),
      'wait', percentile_cont(0.5) within group (order by secs) filter (where detail in ('quit', 'away'))) from w where name = 'search'),
    'invite', (select jsonb_build_object('started', count(*) filter (where detail = 'start'), 'found', count(*) filter (where detail = 'found')) from w where name = 'invite'),
    'last_page', (select coalesce(jsonb_agg(x), '[]') from (select page, count(*) as c from (select distinct on (sid) sid, page from w order by sid, at desc) y group by page order by 2 desc limit 8) x),
    'langs', (select coalesce(jsonb_agg(x), '[]') from (select lang, count(distinct vid) as c from w group by lang order by 2 desc limit 8) x),
    'phone', (select count(distinct vid) from w where phone), 'signed', (select count(distinct vid) from w where signed)
  ) into r;
  return r;
end $$;
revoke all on function public.owner_report(int) from public, anon;
grant execute on function public.owner_report(int) to authenticated;

commit;
