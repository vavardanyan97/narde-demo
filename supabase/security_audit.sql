-- Read-only security report for the Narde database. It changes nothing.
-- Run it in the Supabase SQL editor and send the result (Download CSV, or copy
-- the rows) to Claude. It lists who can read and write each table, every
-- access rule, the server functions, and two live checks on online matches.
with t as (
  select c.oid, c.relname, c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
), grants as (
  select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) privs
  from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated')
  group by table_name, grantee
), colgrants as (
  select table_name, grantee, privilege_type, string_agg(column_name, ',' order by column_name) cols
  from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('UPDATE', 'INSERT')
  group by table_name, grantee, privilege_type
)
select 1 as ord, 'table' as section, relname as item, 'row level security ' || case when rls then 'ON' else 'OFF' end as detail from t
union all
select 2, 'grants', table_name || ' / ' || grantee, privs from grants
union all
select 3, 'column grants', table_name || ' / ' || grantee || ' / ' || privilege_type, cols from colgrants
union all
select 4, 'policy', tablename || ' / ' || policyname, cmd || ' to ' || array_to_string(roles, ',') || ' using (' || coalesce(qual, '') || ') check (' || coalesce(with_check, '') || ')'
from pg_policies where schemaname = 'public'
union all
select 5, 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
  case when p.prosecdef then 'SECURITY DEFINER' else 'security invoker' end
  || ' · anon can run: ' || has_function_privilege('anon', p.oid, 'execute')
  || ' · signed-in can run: ' || has_function_privilege('authenticated', p.oid, 'execute')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
union all
select 6, 'realtime', 'published table', schemaname || '.' || tablename from pg_publication_tables where pubname = 'supabase_realtime'
union all
select 7, 'check', 'active matches whose dice seed is already filled in',
  (select count(*)::text from public.matches where status = 'active' and seed is not null) || ' (above 0 means players can read the seed of their own game while playing)'
union all
select 8, 'check', 'open matches waiting for a player', (select count(*) || ', oldest ' || coalesce(min(created_at)::date::text, '-') from public.matches where status = 'waiting')
union all
select 9, 'source', 'submit_game_result', (select string_agg(pg_get_functiondef(p.oid), E'\n') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'submit_game_result')
order by 1, 3;
