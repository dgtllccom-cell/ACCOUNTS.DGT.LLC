#!/usr/bin/env bash
# DGT ERP - reset STEP 2 (goods, products, rates, banks, unused company, translation memory) (VPS runner).
#   bash /root/prod-reset-20261128/run-masters.sh plan    READ-ONLY. Lists every table/row that would go. Writes nothing.
#   bash /root/prod-reset-20261128/run-masters.sh apply   1) dry-run (full delete inside a transaction, every check, then ROLLBACK)
#                                                       2) full pg_dump backup + readability check + SHA-256
#                                                       3) the real reset: ONE transaction, undo file first, any anomaly = rollback
#   bash /root/prod-reset-20261128/run-masters.sh undo    ROLLBACK: puts every deleted row and every serial counter back.
set -euo pipefail
cd /root/prod-reset-20261128
ENVF=/var/www/dgt-nextjs/.env
REF=inmayhrxucimxqhgseqi
ACTOR=be3a6b15-65c5-4d74-82ae-e956c02a5f07
UNDO=/root/backups/masters-reset-undo-20261128.json
COMMON=(--env "$ENVF" --expect-ref "$REF")

case "${1:-}" in
  plan)
    node reset_masters.mjs "${COMMON[@]}" --mode plan
    ;;
  apply)
    mkdir -p /root/backups
    [ ! -e "$UNDO" ] || { echo "REFUSING: $UNDO already exists - the reset was already applied (use 'undo' to roll it back)"; exit 1; }
    echo "== 1/3 dry-run (everything is rolled back)"
    node reset_masters.mjs "${COMMON[@]}" --mode dry-run --actor-id "$ACTOR" --confirm PROCEED | grep -E '"verdict"|"postChecks"|"translationRowsAddedByTriggers"|"logTableGrowth"' -A7 | head -40
    BK="/root/backups/prod-before-masters-reset-$(date -u +%Y%m%dT%H%M%SZ).dump"
    URL="$(grep -m1 '^DATABASE_URL=' "$ENVF" | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
    [ -n "$URL" ] || { echo "DATABASE_URL not found in $ENVF"; exit 1; }
    echo "== 2/3 full backup -> $BK"
    pg_dump "$URL" --schema=public --schema=auth --no-owner --no-privileges -Fc -f "$BK"
    ls -la "$BK"
    pg_restore -l "$BK" > /tmp/masters-reset-toc.txt
    echo "backup lists $(wc -l < /tmp/masters-reset-toc.txt) objects; goods data present: $(grep -c 'TABLE DATA public goods ' /tmp/masters-reset-toc.txt)"
    sha256sum "$BK"
    echo "== 3/3 the reset (single transaction, undo file written first)"
    node reset_masters.mjs "${COMMON[@]}" --mode apply --actor-id "$ACTOR" --undo-file "$UNDO" --confirm PROCEED --backup-file "$BK"
    echo "UNDO FILE: $UNDO ($(stat -c %s "$UNDO") bytes)   BACKUP: $BK"
    ;;
  undo)
    node reset_masters.mjs "${COMMON[@]}" --mode undo --undo-file "$UNDO" --actor-id "$ACTOR" --confirm PROCEED
    ;;
  *)
    echo "usage: bash /root/prod-reset-20261128/run-masters.sh plan|apply|undo"
    exit 2
    ;;
esac
