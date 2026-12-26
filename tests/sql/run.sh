#!/usr/bin/env bash
# Builds a throwaway database that looks like the live one, runs the repo's
# SQL files on it (twice, to prove they are safe to re-run), then the checks.
# Needs a Postgres the current user can reach: PGHOST/PGUSER/PGPASSWORD.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=narde_qa_$$
psql -v ON_ERROR_STOP=1 -qc "create database $DB" postgres
trap 'psql -qc "drop database if exists $DB" postgres >/dev/null' EXIT
run() { psql -v ON_ERROR_STOP=1 -q -X -d "$DB" -f "$1" >/dev/null; echo "ran $1"; }
run tests/sql/00_mock_supabase.sql
for i in 1 2; do run supabase/game_ratings.sql; run supabase/security_hardening.sql; run supabase/security_matches.sql; run supabase/unrated_engine_games.sql; run supabase/game_logs_v2.sql; run supabase/unfinished_games.sql; run supabase/insights_and_days.sql; run supabase/online_v2.sql; done
psql -v ON_ERROR_STOP=1 -X -d "$DB" -f supabase/security_audit.sql >/dev/null && echo "ran supabase/security_audit.sql (read-only)"
psql -v ON_ERROR_STOP=1 -X -q -d "$DB" -f tests/sql/10_checks.sql | grep -i "passed\|fail"
psql -v ON_ERROR_STOP=1 -X -q -d "$DB" -f tests/sql/20_unfinished_games.sql | grep -i "passed\|fail"
psql -v ON_ERROR_STOP=1 -X -q -d "$DB" -f tests/sql/30_insights.sql | grep -i "passed\|fail"
psql -v ON_ERROR_STOP=1 -X -q -d "$DB" -f tests/sql/40_online_v2.sql | grep -i "passed\|fail"

# the hardening must refuse to run (and change nothing) if the Narde rating
# function writes with the player's own rights
DB2=narde_qa_guard_$$
psql -qc "create database $DB2" postgres
trap 'psql -qc "drop database if exists $DB" postgres >/dev/null; psql -qc "drop database if exists $DB2" postgres >/dev/null' EXIT
psql -v ON_ERROR_STOP=1 -q -X -d "$DB2" -f tests/sql/00_mock_supabase.sql >/dev/null
psql -q -X -d "$DB2" -c "alter function public.submit_game_result(boolean, boolean, text, int) security invoker"
if psql -v ON_ERROR_STOP=1 -q -X -d "$DB2" -f supabase/security_hardening.sql >/tmp/guard.out 2>&1; then echo "FAIL: hardening ran over a security-invoker rating function"; exit 1; fi
grep -q "Stopped before changing anything" /tmp/guard.out && echo "guard: hardening stops safely when the rating function isn't SECURITY DEFINER"
[ "$(psql -tA -X -d "$DB2" -c "select has_table_privilege('authenticated','public.profiles','UPDATE')")" = t ] || { echo "FAIL: guard changed grants"; exit 1; }
