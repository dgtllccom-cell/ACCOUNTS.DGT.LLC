#!/usr/bin/env bash
# Issue #753: runs the migration (twice), the RLS/permission scenario and the API tests on a THROW-AWAY local PostgreSQL.
# Usage: PGURL=postgresql://postgres@localhost:5432 scripts/investment/test-local-db.sh      (refuses any non-local server)
set -euo pipefail
PGURL="${PGURL:-postgresql://postgres@localhost:5432}"
case "$PGURL" in *@localhost:*|*@127.0.0.1:*) ;; *) echo "REFUSED: local PostgreSQL only"; exit 1;; esac
cd "$(dirname "$0")/../.."
psql -q "$PGURL/postgres" -c "drop database if exists investment_test" -c "create database investment_test" 2>&1 | grep -v NOTICE || true
psql -q "$PGURL/postgres" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" 2>&1 | grep -v NOTICE || true
DB="$PGURL/investment_test"; run() { PGOPTIONS='-c client_min_messages=warning' psql -q -v ON_ERROR_STOP=1 "$DB" -f "$1"; }
run tests/db/investment-access.stub-schema.sql
run tests/db/investment-api.stub-extra.sql
run supabase/migrations/20261277_investment_accounts_access.sql
run supabase/migrations/20261277_investment_accounts_access.sql
out="$(run tests/db/investment-access.scenario.sql 2>&1 || true)"; echo "$out"
echo "$out" | grep -q " 0 of [0-9]* checks failed" || { echo "SCENARIO FAILED"; exit 1; }
INVESTMENT_TEST_DB="$DB" npx vitest run tests/investment
run scripts/investment/rollback-20261277.sql && echo "rollback OK"
