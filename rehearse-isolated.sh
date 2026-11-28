#!/usr/bin/env bash
# DGT ERP - ISOLATED REHEARSAL of the reset on a throw-away copy of the Production data.
# Production is only READ (one pg_dump, same recipe as the live backup). Everything else happens in a local container
# that listens on 127.0.0.1 only and is destroyed at the end. The full log is kept in /root/backups/rehearsal-<time>.log
#   bash /root/prod-reset-20261128/rehearse-isolated.sh
set -uo pipefail
cd /root/prod-reset-20261128
ENVF=/var/www/dgt-nextjs/.env
ACTOR=be3a6b15-65c5-4d74-82ae-e956c02a5f07
TS=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p /root/backups
LOG=/root/backups/rehearsal-$TS.log
exec > >(tee -a "$LOG") 2>&1
NAME=dgt-reset-rehearsal-$TS
PORT=55432
DUMP=/root/backups/prod-rehearsal-source-$TS.dump
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf /tmp/rehearsal.env /tmp/rh-*.txt /tmp/rh-undo.json /tmp/rh-restore.err /tmp/rh-snap-before /tmp/rh-snap-after; echo "container removed"; }
trap cleanup EXIT
rm -f /tmp/rh-undo.json   # a leftover undo file from an earlier run would make the tool refuse (on purpose)
step() { echo; echo "=== $*"; }
die() { echo "STOP: $*"; exit 1; }

URL="$(grep -m1 '^DATABASE_URL=' "$ENVF" | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
[ -n "$URL" ] || die "DATABASE_URL not found"
export PGPASSWORD=rehearsal
CP=(psql -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -X -q -A -t -v ON_ERROR_STOP=0)

CLEARED="lot_movements lot_stock goods_transfers purchase_lots purchase_order_payments purchase_order_items sales_order_payments sales_order_items roznamcha_reversals roznamcha_lines ledger_balances bill_expenses sales_orders purchase_orders local_purchases roznamcha_entries enterprise_account_history ledgers enterprise_accounts public_document_links idempotency_keys"
COUNTSQL="select table_name||'|'||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
snap() { mkdir -p "$1"; for t in $CLEARED; do "${CP[@]}" -c "select to_jsonb(x)::text from public.$t x order by 1" > "$1/$t.txt"; done; }
fingerprints() { for t in $CLEARED; do printf '%s|' "$t"; "${CP[@]}" -c "select coalesce(md5(string_agg(to_jsonb(x)::text, '~' order by to_jsonb(x)::text)),'(empty)') from public.$t x"; done; }

step "1/8  fresh backup of Production (read-only on Production) - same recipe as the live backup"
pg_dump "$URL" --schema=public --schema=auth --no-owner --no-privileges -Fc -f "$DUMP" || die "pg_dump failed"
ls -la "$DUMP"; sha256sum "$DUMP"
echo "archive table of contents: $(pg_restore -l "$DUMP" | wc -l) objects"

step "2/8  isolated PostgreSQL 17 container (127.0.0.1 only)"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=rehearsal -p 127.0.0.1:$PORT:5432 postgres:17 >/dev/null || die "docker run failed"
for i in $(seq 1 90); do docker exec "$NAME" pg_isready -U postgres -q 2>/dev/null && break; sleep 1; done
docker exec "$NAME" pg_isready -U postgres -q || die "container did not start"
sleep 3
"${CP[@]}" <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin; create role supabase_admin nologin;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create extension if not exists "uuid-ossp" schema extensions;
create extension if not exists pg_trgm schema public;
SQL
echo "container ready: $("${CP[@]}" -c 'show server_version')"

step "3/8  restore the backup into the isolated copy  (this proves the backup can be restored)"
pg_restore -h 127.0.0.1 -p "$PORT" -U postgres -d postgres --no-owner --no-privileges "$DUMP" 2>/tmp/rh-restore.err
echo "pg_restore exit code: $?   messages containing 'error': $(grep -c 'error:' /tmp/rh-restore.err)"
grep 'error:' /tmp/rh-restore.err | sed -E 's/line [0-9]+//' | sort | uniq -c | sort -rn | head -8

step "4/8  compare every table: Production vs restored copy"
psql "$URL" -X -q -A -t -c "$COUNTSQL" > /tmp/rh-counts-prod.txt || die "count on Production failed"
"${CP[@]}" -c "$COUNTSQL" > /tmp/rh-counts-copy.txt
echo "tables compared: $(wc -l < /tmp/rh-counts-prod.txt)"
echo "tables with different row counts (live app may have written a log row meanwhile):"
diff /tmp/rh-counts-prod.txt /tmp/rh-counts-copy.txt | grep -E '^[<>]' | head -12 || true
echo "(end of differences)"
fingerprints > /tmp/rh-fp-before.txt
snap /tmp/rh-snap-before

printf 'DATABASE_URL=postgresql://postgres:rehearsal@127.0.0.1:%s/postgres\n' "$PORT" > /tmp/rehearsal.env
T=(node reset_entries.mjs --env /tmp/rehearsal.env --expect-ref rehearsal)

step "5/8  the reset tool on the copy: plan, dry-run, apply"
echo "--- plan";    "${T[@]}" --mode plan 2>&1 | grep -E 'FAILED|"verdict"|"unclassifiedNonEmptyTables"|"serialRowsToReset"' -A2
echo "--- dry-run"; "${T[@]}" --mode dry-run --actor-id "$ACTOR" 2>&1 | grep -E 'FAILED|"verdict"|"postChecks"' -A7
echo "--- apply";   "${T[@]}" --mode apply --actor-id "$ACTOR" --undo-file /tmp/rh-undo.json 2>&1 | grep -E 'FAILED|REFUSING|ANOMALY|rror|"committed"|"undoBytes"|"postChecks"|"logTableGrowth"|"translationRowsAddedByTriggers"' -A7
[ "$("${CP[@]}" -c 'select count(*) from public.enterprise_accounts')" = "0" ] || die "the reset did not run on the copy (see the lines above) - nothing to compare"

step "6/8  the copy after the reset"
"${CP[@]}" -c "$COUNTSQL" > /tmp/rh-counts-after.txt
echo "cleared tables (must all be 0):"; for t in $CLEARED; do grep "^$t|" /tmp/rh-counts-after.txt; done | tr '\n' ' '; echo
echo "tables whose row count changed (expect: the cleared ones, the translation tables of those records, log tables):"
diff /tmp/rh-counts-copy.txt /tmp/rh-counts-after.txt | grep -E '^>' | sed 's/^> //' | grep -v -E "^($(echo $CLEARED | tr ' ' '|'))\|" | head -14
echo "kept (must be identical): profiles / user_role_assignments / user_permission_sets / permissions / city_branches / country_branches / countries / cities / ports / erp_locations / goods / products / daily_usd_rates:"
for t in profiles user_role_assignments user_permission_sets permissions city_branches country_branches countries cities ports erp_locations goods products daily_usd_rates; do printf '%s %s->%s; ' "$t" "$(grep "^$t|" /tmp/rh-counts-copy.txt | cut -d'|' -f2)" "$(grep "^$t|" /tmp/rh-counts-after.txt | cut -d'|' -f2)"; done; echo
echo "serial counters (global scope, all must be 1 for the cleared forms):"
"${CP[@]}" -c "select entity_type||'='||next_value from public.transaction_serial_sequences where scope_type='global' order by entity_type" | tr '\n' ' '; echo
echo "database sequences:"; for s in goods_transfer_seq purchase_lot_seq business_edit_invoice_no_seq customer_inquiry_no_seq user_task_no_seq; do printf '%s=' "$s"; "${CP[@]}" -c "select case when is_called then last_value+1 else last_value end from public.$s"; done | tr '\n' ' '; echo
echo "first numbers the app functions would issue now (inside a transaction that is rolled back):"
"${CP[@]}" <<'SQL'
begin;
select 'first ERP account number  : '||(allocate_4level_serials('account',(select id::text from countries where iso2='AE' and deleted_at is null limit 1),(select id::text from city_branches where code='ARE-AEDU-001'),'ACC'))::text;
select 'first Roznamcha/LP-JRN no.: '||next_transaction_serial('global','global','LP-JRN');
rollback;
SQL

step "7/8  undo on the copy: every deleted row comes back"
"${T[@]}" --mode undo --actor-id "$ACTOR" --undo-file /tmp/rh-undo.json 2>&1 | grep -E 'FAILED|REFUSING|ANOMALY|rror|"committed"|"restored"|derivedTables|translationRowsAdded' -A3 | head -40
fingerprints > /tmp/rh-fp-after.txt
snap /tmp/rh-snap-after
"${CP[@]}" -c "$COUNTSQL" > /tmp/rh-counts-undo.txt
echo "row-by-row fingerprints of the 21 cleared tables, before reset vs after undo:"
if diff -q /tmp/rh-fp-before.txt /tmp/rh-fp-after.txt >/dev/null; then echo "IDENTICAL - every row is back exactly"; else echo "DIFFERENT:"; diff /tmp/rh-fp-before.txt /tmp/rh-fp-after.txt | head -24; for t in $CLEARED; do cmp -s "/tmp/rh-snap-before/$t.txt" "/tmp/rh-snap-after/$t.txt" || { echo "--- $t: first differing row (before / after)"; diff "/tmp/rh-snap-before/$t.txt" "/tmp/rh-snap-after/$t.txt" | head -4 | cut -c1-700; }; done; fi
echo "row counts before reset vs after undo (log tables may differ):"; diff /tmp/rh-counts-copy.txt /tmp/rh-counts-undo.txt | grep -E '^[<>]' | head -8; echo "(end)"

step "8/8  verdict"
echo "backup file : $DUMP"
echo "log file    : $LOG"
echo "Production was only read. The container is removed now."
