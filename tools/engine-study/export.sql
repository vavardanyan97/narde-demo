-- Engine study export: every game the engine lost, as one JSON list for
-- tools/engine-study/losses.mjs. Run in the Supabase SQL editor (it needs the
-- project owner's rights: the engine_losses view isn't open to the site).
-- Save the single value it returns as logs.json, then:
--   node tools/engine-study/losses.mjs logs.json --out engine-study-out
-- For every game, wins too, replace engine_losses with
--   (select * from public.game_logs where source = 'computer') l
-- and pass --all.
select coalesce(json_agg(json_build_object(
  'id', id, 'created_at', created_at, 'game_type', game_type, 'engine_version', engine_version,
  'level', level, 'points', points, 'resigned', resigned, 'result', 'win', 'source', 'computer',
  'flags', flags, 'meta', meta, 'turns', turns) order by created_at), '[]') as logs
from public.engine_losses;
