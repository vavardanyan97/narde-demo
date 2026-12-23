-- Online matches: players only see matches they are in.
--
-- Today any signed-in player (and, until security_hardening.sql runs, anyone
-- at all) can list every open match with its invite code, and so join a
-- friend game they weren't invited to.
--
-- RUN THIS ONLY IF the online "game" server function talks to the database
-- with the service role key (its code creates the Supabase client with
-- SUPABASE_SERVICE_ROLE_KEY). The service role ignores these rules, so joining
-- by code keeps working. If the function instead uses the player's own token,
-- joining by code would stop working: send its code to Claude first.

alter table public.matches enable row level security;
revoke insert, update, delete, truncate, references, trigger on public.matches from anon, authenticated;
revoke all on public.matches from anon;
grant select on public.matches to authenticated;
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'matches' and cmd in ('SELECT', 'ALL') loop
    execute format('drop policy %I on public.matches', p.policyname);
  end loop;
end $$;
create policy "players see their own matches" on public.matches for select to authenticated
  using (auth.uid() in (white_id, black_id, creator_id));

select 'security_matches.sql finished' as result;
