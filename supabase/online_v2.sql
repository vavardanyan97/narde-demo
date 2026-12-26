-- Online version 2: backgammon online, friend games for guests, play again, and reports of
-- errors on players' screens. Run before deploying the new "game" function. Safe to run again.
begin;

-- ---------- two games online ----------
alter table public.matches add column if not exists game_type text not null default 'narde';
alter table public.matches add column if not exists points int;
alter table public.matches add column if not exists rematch_by uuid;
alter table public.matches add column if not exists next_match uuid;
alter table public.matchmaking_queue add column if not exists game_type text not null default 'narde';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'matches_game_type_ok') then
    alter table public.matches add constraint matches_game_type_ok check (game_type in ('narde', 'backgammon')); end if;
  if not exists (select 1 from pg_constraint where conname = 'queue_game_type_ok') then
    alter table public.matchmaking_queue add constraint queue_game_type_ok check (game_type in ('narde', 'backgammon')); end if;
end $$;
-- only the game function writes the queue; players may see their own place
revoke insert, update, delete, truncate, references, trigger on public.matchmaking_queue from anon, authenticated;
revoke select on public.matchmaking_queue from anon;

-- ---------- guests ----------
-- A guest is a Supabase anonymous user: made when someone plays a friend without an account.
alter table public.profiles add column if not exists is_guest boolean not null default false;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, is_guest)
  values (new.id, left(btrim(coalesce(nullif(btrim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1))), 24), coalesce(new.is_anonymous, false))
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Guests who haven't played for a month are forgotten, with their games. Only the game function calls it.
create or replace function public.cleanup_guests() returns int
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  select array_agg(u.id) into ids from (
    select u.id from auth.users u where u.is_anonymous and u.created_at < now() - interval '30 days'
      and not exists (select 1 from public.matches m where (m.white_id = u.id or m.black_id = u.id or m.creator_id = u.id) and m.updated_at > now() - interval '30 days')
    limit 200) u;
  if ids is null then return 0; end if;
  delete from public.matchmaking_queue where user_id = any(ids);
  delete from public.matches where white_id = any(ids) or black_id = any(ids) or creator_id = any(ids);
  update public.game_logs set user_id = null where user_id = any(ids);
  delete from auth.users where id = any(ids) and is_anonymous;
  return array_length(ids, 1);
end $$;
revoke all on function public.cleanup_guests() from public, anon, authenticated;
grant execute on function public.cleanup_guests() to service_role;

-- ---------- errors on players' screens ----------
create table if not exists public.site_errors (
  key text primary key, message text not null, place text, page text, version text,
  first_at timestamptz not null default now(), last_at timestamptz not null default now(),
  times int not null default 1, browser text, lang text, fixed boolean not null default false);
alter table public.site_errors enable row level security;
revoke all on public.site_errors from anon, authenticated;

create or replace function public.report_error(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m text := btrim(left(p->>'message', 300)); k text;
begin
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 3000 or m is null or m = '' then return; end if;
  k := md5(m || '|' || coalesce(left(p->>'place', 120), '') || '|' || coalesce(left(p->>'page', 20), ''));
  if not exists (select 1 from public.site_errors where key = k)
     and ((select count(*) from public.site_errors where first_at > now() - interval '1 hour') >= 50
       or (select count(*) from public.site_errors) >= 2000) then return; end if;
  insert into public.site_errors (key, message, place, page, version, browser, lang)
  values (k, m, left(p->>'place', 120), left(p->>'page', 20), left(p->>'version', 12), left(p->>'browser', 40), left(p->>'lang', 5))
  on conflict (key) do update set times = least(public.site_errors.times + 1, 1000000), last_at = now(), fixed = false,
    version = excluded.version, browser = excluded.browser, lang = excluded.lang;
  if random() < 0.02 then delete from public.site_errors where last_at < now() - interval '90 days'; end if;
end $$;
revoke all on function public.report_error(jsonb) from public;
grant execute on function public.report_error(jsonb) to anon, authenticated;

-- For the alert that runs every few hours: only a number, so anyone may ask.
create or replace function public.new_errors(p_hours int default 6) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.site_errors where not fixed and first_at > now() - make_interval(hours => least(greatest(coalesce(p_hours, 6), 1), 48)) $$;
revoke all on function public.new_errors(int) from public;
grant execute on function public.new_errors(int) to anon, authenticated;

-- The list, and "fixed", for the owner's page.
create or replace function public.owner_errors() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.site_owners where user_id = auth.uid()) then raise exception 'owners only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x), '[]') from (select key, message, place, page, version, first_at, last_at, times, browser, lang from public.site_errors where not fixed order by last_at desc limit 30) x);
end $$;
create or replace function public.owner_fixed(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.site_owners where user_id = auth.uid()) then raise exception 'owners only' using errcode = '42501'; end if;
  update public.site_errors set fixed = true where key = p_key;
end $$;
revoke all on function public.owner_errors() from public, anon; grant execute on function public.owner_errors() to authenticated;
revoke all on function public.owner_fixed(text) from public, anon; grant execute on function public.owner_fixed(text) to authenticated;

commit;
