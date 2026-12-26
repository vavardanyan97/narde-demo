-- A stand-in for the live Supabase project, for testing the SQL files locally
-- and in CI. Tables and columns match what the live API returns (checked
-- Dec 22, 2026). The policies here are the permissive kind a new Supabase
-- project often starts with, so the tests show the hardening closes them.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_user_meta_data jsonb, created_at timestamptz default now());
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, username text, country text,
  rating int default 1500, peak_rating int default 1500, games int default 0, wins int default 0, losses int default 0,
  mars int default 0, streak int default 0, created_at timestamptz default now(), rating_games int default 0);
create table public.games (id bigserial primary key, user_id uuid references auth.users(id) on delete cascade, result text, is_mars boolean,
  rating_delta int, opponent text, created_at timestamptz default now());
create table public.game_logs (id bigserial primary key, user_id uuid, engine_version int, result text, is_mars boolean,
  turns jsonb, flags jsonb, created_at timestamptz default now());
create table public.matches (id uuid primary key default gen_random_uuid(), invite_code text, is_rated boolean default false,
  status text, creator_id uuid, white_id uuid, black_id uuid, board jsonb, turn int, dice jsonb, has_moved jsonb,
  seed_hash text, seed text, roll_nonce int default 0, winner int, mars boolean default false,
  created_at timestamptz default now(), updated_at timestamptz default now(), open_roll jsonb);

create table public.matchmaking_queue (user_id uuid primary key references auth.users(id), rating int default 1200, enqueued_at timestamptz default now());

-- Supabase's default: anon and authenticated get every privilege on new tables
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_logs enable row level security;
alter table public.matches enable row level security;
alter table public.matchmaking_queue enable row level security;
create policy queue_self on public.matchmaking_queue for select using (auth.uid() = user_id);
create policy "public profiles" on public.profiles for select using (true);
create policy "update own profile" on public.profiles for update using (id = auth.uid());
create policy "own games" on public.games for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "logs" on public.game_logs for all using (true) with check (true);
create policy "see waiting matches" on public.matches for select using (status = 'waiting' or auth.uid() in (white_id, black_id));

-- the live Narde rating function (its real body isn't in the repo; this one
-- does the same job: server-side rating, client reports the outcome)
create or replace function public.submit_game_result(p_won boolean, p_mars boolean, p_level text, p_engine_version int)
returns json language plpgsql security definer set search_path = public as $$
declare d int := case when p_won then 12 else -12 end; r int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update profiles set rating = rating + d, games = games + 1, wins = wins + (p_won)::int, losses = losses + (not p_won)::int
    where id = auth.uid() returning rating into r;
  insert into games (user_id, result, is_mars, rating_delta, opponent) values (auth.uid(), case when p_won then 'win' else 'loss' end, p_mars, d, null);
  return json_build_object('new_rating', r, 'delta', d);
end $$;
grant execute on function public.submit_game_result(boolean, boolean, text, int) to authenticated;

insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'a@example.com'), ('22222222-2222-2222-2222-222222222222', 'b@example.com');
insert into public.profiles (id, username) values ('11111111-1111-1111-1111-111111111111', 'alice'), ('22222222-2222-2222-2222-222222222222', 'bob');
insert into public.matches (invite_code, status, creator_id, white_id) values ('SECRET', 'waiting', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222');
insert into public.matches (status, white_id, black_id, seed, seed_hash) values ('active', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'seed-123', 'h');
