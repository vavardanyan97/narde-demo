# Engine study from game logs

Every finished game is logged move by move with its dice (`supabase/game_logs_v2.sql`):
games against the computer (Long Narde and backgammon, guests included) are sent by
the page once at the end; online games are written by the `game` server function.
Logs never feed ratings.

1. Export the engine's losses: run `export.sql` in the Supabase SQL editor and save
   the value it returns as `logs.json`.
2. `node tools/engine-study/losses.mjs logs.json --out engine-study-out`
   (`--all` to study every game, `--min 0.04` to change the cut-off).
3. Read `engine-study-out/report.md`. "Weaknesses today's engine still has" are the
   positions where the current Hard engine would still play a losing move; their
   full boards are in `positions.json`, ready to add to training or test sets.

`replay.mjs` replays a log with the engines' own rule code and rejects any turn
that isn't legal for its dice, so a tampered browser log can't get into a study.
It takes about 10 seconds a game on one core.
