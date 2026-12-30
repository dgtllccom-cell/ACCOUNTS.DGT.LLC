#!/usr/bin/env bash
# DGT ERP — demo copy at https://demo.dgt.llc
#   * Production is only READ (pg_dump). Nothing is written to Production.
#   * The copy goes into the TESTING Supabase project (csesvyxxjivnkkozgopt), which is replaced.
#   * The demo app runs separately: folder /var/www/dgt-demo, PM2 name dgt-demo, port 3100, its own nginx file.
#     The live ERP (/var/www/dgt-nextjs, dgt-nextjs, port 3000) is not touched.
#   * Email / WhatsApp / mailbox / AI-call settings are removed from the demo, so it cannot message real customers.
#
# Usage:  bash /root/dgt-demo-setup.sh            full setup (data copy + app + nginx + https)
#         bash /root/dgt-demo-setup.sh --data     copy the latest Production data into the demo again (app unchanged)
#         bash /root/dgt-demo-setup.sh --code <branch|sha>
#                                                 put that GitHub branch / commit on the demo (data unchanged);
#                                                 its new migrations are applied to the TESTING database only
set -euo pipefail
LIVE=/var/www/dgt-nextjs
DEMO=/var/www/dgt-demo
SECRETS=/root/dgt-demo.secrets
WORK=/root/demo-copy
DOMAIN=demo.dgt.llc
PORT=3100
PROD_REF=inmayhrxucimxqhgseqi
TEST_REF=csesvyxxjivnkkozgopt
MODE="${1:-full}"
REF="${2:-}"
[ "$MODE" != "--code" ] || [ -n "$REF" ] || { echo "usage: bash $0 --code <branch-or-commit>"; exit 1; }
stop() { echo; echo "STOP: $*"; exit 1; }
say() { echo; echo "== $*"; }

say "1. Checks"
[ "$(id -u)" = 0 ] || stop "run as root"
if [ ! -f "$SECRETS" ]; then
  echo "Testing project ($TEST_REF) values are needed once. Copy them from the Supabase website."
  echo "Paste each one and press Enter (passwords and keys are not shown on screen)."
  read -r -s -p "1) Session pooler connection string (with your password): " a; echo
  read -r -s -p "2) anon key: " b; echo
  read -r -s -p "3) service_role key: " c; echo
  # Some web terminals wrap a paste in ESC[200~ ... ESC[201~ (shown as ^[[200~ ... ~): strip that and spaces.
  clean() { local v="$1"; v="${v//$'\e'[200~/}"; v="${v//$'\e'[201~/}"; v="${v#\[200~}"; v="${v%\[201~}"
    v="${v//$'\r'/}"; v="$(printf %s "$v" | tr -d '[:space:]')"; case "$v" in eyJ*~|sb_*~) v="${v%\~}";; esac; printf %s "$v"; }
  a="$(clean "$a")"; b="$(clean "$b")"; c="$(clean "$c")"
  show() { printf '%s…%s (%s characters)' "${1:0:6}" "${1: -4}" "${#1}"; }
  case "$a" in postgres://*|postgresql://*) ;; *) stop "1) is not a Session pooler string (it must start with postgresql://) — nothing was changed; run again";; esac
  case "$b" in eyJ*|sb_publishable_*) ;; *) stop "2) is not an anon key (it starts with eyJ) — nothing was changed; run again";; esac
  case "$c" in eyJ*|sb_secret_*) ;; *) stop "3) is not a service_role key (it starts with eyJ) — nothing was changed; run again";; esac
  [ "$b" != "$c" ] || stop "2) and 3) are the same key — 3) must be service_role; run again"
  echo "1) $(show "$a")"; echo "2) $(show "$b")"; echo "3) $(show "$c")"
  umask 077
  printf 'TEST_DATABASE_URL=%q\nTEST_SUPABASE_URL=https://%s.supabase.co\nTEST_SUPABASE_ANON_KEY=%q\nTEST_SUPABASE_SERVICE_ROLE_KEY=%q\n' "$a" "$TEST_REF" "$b" "$c" > "$SECRETS"
  chmod 600 "$SECRETS"; unset a b c
  echo "saved in $SECRETS (only root can read it)"
fi
set -a; . "$SECRETS"; set +a
for v in TEST_DATABASE_URL TEST_SUPABASE_URL TEST_SUPABASE_ANON_KEY TEST_SUPABASE_SERVICE_ROLE_KEY; do
  [ -n "${!v:-}" ] || stop "$v is empty in $SECRETS"
done
case "$TEST_DATABASE_URL" in *$PROD_REF*) rm -f "$SECRETS"; stop "that connection string is PRODUCTION — nothing was changed; run again with the testing one";; esac
case "$TEST_DATABASE_URL" in *$TEST_REF*) ;; *) rm -f "$SECRETS"; stop "that connection string is not the testing project ($TEST_REF) — run again";; esac
case "$TEST_SUPABASE_URL" in *$TEST_REF*) ;; *) stop "TEST_SUPABASE_URL is not the testing project";; esac
PROD_URL="$(set -a; . "$LIVE/.env"; set +a; printf %s "$DATABASE_URL")"
case "$PROD_URL" in *$PROD_REF*) ;; *) stop "live .env DATABASE_URL is not Production — check by hand";; esac
[ ! -d /tmp/dgt-deploy.lock ] || stop "a live deployment is running — run this again when it has finished"
command -v pg_dump >/dev/null && command -v pg_restore >/dev/null && command -v psql >/dev/null || stop "pg_dump / pg_restore / psql missing"
psql "$TEST_DATABASE_URL" -Atc "select 1" >/dev/null || { rm -f "$SECRETS"; stop "cannot connect to the testing database — check the password / Session pooler string and run again"; }
echo "OK: Production is read only; target is testing $TEST_REF"

mkdir -p "$WORK"; chmod 700 "$WORK"
TS=$(date +%Y%m%d-%H%M%S)
if [ "$MODE" != "--code" ]; then
say "2. Copy of Production (read only)"
pg_dump "$PROD_URL" --schema=public --no-owner --no-privileges -Fc -f "$WORK/prod-public-$TS.dump"
pg_restore --list "$WORK/prod-public-$TS.dump" >/dev/null
pg_dump "$PROD_URL" --data-only --table=auth.users --table=auth.identities -f "$WORK/prod-auth-$TS.sql"
echo "Production copy: $(du -h "$WORK/prod-public-$TS.dump" | cut -f1)"

say "3. Safety copy of the current testing database"
pg_dump "$TEST_DATABASE_URL" --schema=public --no-owner --no-privileges -Fc -f "$WORK/testing-before-$TS.dump" || echo "(testing safety copy failed — continuing)"

say "4. Replace testing data with the Production copy"
# Drop the old testing objects one by one (each in its own small transaction): a single
# DROP SCHEMA ... CASCADE over thousands of objects runs out of lock memory ("out of shared memory").
# An object already gone through CASCADE is fine; the DROP SCHEMA below removes whatever is left.
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=0 -q 2>/dev/null <<'SQL'
SELECT format('DROP VIEW IF EXISTS public.%I CASCADE', viewname) FROM pg_views WHERE schemaname = 'public' \gexec
SELECT format('DROP MATERIALIZED VIEW IF EXISTS public.%I CASCADE', matviewname) FROM pg_matviews WHERE schemaname = 'public' \gexec
SELECT format('DROP TABLE IF EXISTS public.%I CASCADE', tablename) FROM pg_tables WHERE schemaname = 'public' \gexec
SELECT format('DROP ROUTINE IF EXISTS %s CASCADE', p.oid::regprocedure) FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') \gexec
SELECT format('DROP SEQUENCE IF EXISTS public.%I CASCADE', sequencename) FROM pg_sequences WHERE schemaname = 'public' \gexec
SQL
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE, CREATE ON SCHEMA public TO postgres, anon, authenticated, service_role;
SQL
set +e
pg_restore --no-owner --no-privileges -d "$TEST_DATABASE_URL" "$WORK/prod-public-$TS.dump" 2> "$WORK/restore-$TS.log"
set -e
echo "restore warnings: $(grep -c 'error:' "$WORK/restore-$TS.log" || true) (details: $WORK/restore-$TS.log)"
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres, anon, authenticated, service_role;
SQL
# logins: same users and passwords as the live ERP (one transaction — if it fails, testing logins stay as they were)
if { echo "BEGIN; SET LOCAL session_replication_role = replica; TRUNCATE auth.users CASCADE;"; cat "$WORK/prod-auth-$TS.sql"; echo "COMMIT;"; } \
   | psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q >/dev/null 2> "$WORK/auth-$TS.log"; then
  echo "logins copied"
else
  echo "WARNING: logins were not copied ($WORK/auth-$TS.log) — the demo keeps the testing logins"
fi

say "5. Check: rows in Production vs demo"
Q="select string_agg(t||'='||n, ' ') from (select relname t, n_live_tup n from pg_stat_user_tables where schemaname='public' order by n_live_tup desc limit 12) x"
psql "$TEST_DATABASE_URL" -q -c "ANALYZE" >/dev/null 2>&1 || true
echo "Production: $(psql "$PROD_URL" -Atc "$Q")"
echo "Demo      : $(psql "$TEST_DATABASE_URL" -Atc "$Q")"
for t in roznamcha_entries purchase_orders sales_orders enterprise_accounts ledgers product_inventory_balances; do
  a=$(psql "$PROD_URL" -Atc "select count(*) from public.$t" 2>/dev/null || echo -); b=$(psql "$TEST_DATABASE_URL" -Atc "select count(*) from public.$t" 2>/dev/null || echo -)
  echo "  $t: production $a · demo $b"
done
find "$WORK" -name 'prod-*' -mtime +3 -delete 2>/dev/null || true

if [ "$MODE" = "--data" ]; then
  pm2 restart dgt-demo >/dev/null 2>&1 || true
  echo; echo "DATA COPIED — https://$DOMAIN"; exit 0
fi
fi

LIVE_SHA=$(git -C "$LIVE" rev-parse HEAD)
if [ ! -d "$DEMO/.git" ]; then
  git clone -q --no-hardlinks "$LIVE" "$DEMO"
  git -C "$DEMO" remote remove origin || true
fi
if [ "$MODE" = "--code" ]; then
  say "6. Demo app — code from GitHub: $REF (data unchanged)"
  GH_URL=$(git -C "$LIVE" remote get-url origin)
  OLD_SHA=$(git -C "$DEMO" rev-parse HEAD)
  git -C "$DEMO" fetch -q "$GH_URL" "$REF" || stop "cannot fetch '$REF' from GitHub — check the branch name"
  SHA=$(git -C "$DEMO" rev-parse FETCH_HEAD)
  # migrations that this code has and the demo database does not have yet -> testing database only
  NEW_MIG=$(git -C "$DEMO" diff --name-only --diff-filter=A "$OLD_SHA" "$SHA" -- supabase/migrations | sort)
  git -C "$DEMO" checkout -q --detach "$SHA"
  case "$TEST_DATABASE_URL" in *$PROD_REF*) stop "testing URL is Production — no migration applied";; esac
  for m in $NEW_MIG; do
    echo "migration on TESTING only: $m"
    psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$DEMO/$m" || stop "migration $m failed on the testing database — demo app not rebuilt"
  done
  if ! cmp -s "$DEMO/package-lock.json" "$LIVE/package-lock.json"; then
    echo "packages differ from live — npm ci"; (cd "$DEMO" && nice -n 10 npm ci --no-audit --no-fund >/dev/null 2>&1) || stop "npm ci failed"
  fi
  echo "demo code: $SHA ($REF)"
else
  say "6. Demo app (separate folder, same code as live)"
  SHA=$LIVE_SHA
  git -C "$DEMO" fetch -q "$LIVE" "$SHA" 2>/dev/null || git -C "$DEMO" fetch -q "$LIVE"
  git -C "$DEMO" checkout -q --detach "$SHA"
  echo "demo code: $SHA (same as live)"
fi
if [ ! -d "$DEMO/node_modules" ]; then cp -a "$LIVE/node_modules" "$DEMO/"; fi
grep -vE '^(DATABASE_URL|NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_ANON_KEY|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|APP_ENV|NEXT_PUBLIC_APP_ENV|PUBLIC_APP_URL|NEXTAUTH_URL|ENCRYPTION_KEY|SMTP_|TITAN_|MAIL_RELAY_|HOSTINGER_MAIL_|STALWART_|WHATSAPP_|META_|AI_CALL_|RETURN_SMS|BOOTSTRAP_|ALLOW_DEV_SESSION|ALLOW_DEMO_AUTH)' "$LIVE/.env" > "$DEMO/.env.tmp" || true
{
  echo "DATABASE_URL=$TEST_DATABASE_URL"
  echo "NEXT_PUBLIC_SUPABASE_URL=$TEST_SUPABASE_URL"
  echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$TEST_SUPABASE_ANON_KEY"
  echo "SUPABASE_SERVICE_ROLE_KEY=$TEST_SUPABASE_SERVICE_ROLE_KEY"
  echo "APP_ENV=development"
  echo "NEXT_PUBLIC_APP_ENV=development"
  echo "PUBLIC_APP_URL=https://$DOMAIN"
  OLD_KEY=$(grep -E "^ENCRYPTION_KEY=" "$DEMO/.env" 2>/dev/null | head -1 | cut -d= -f2- || true)
  echo "ENCRYPTION_KEY=${OLD_KEY:-$(openssl rand -hex 32)}"
} >> "$DEMO/.env.tmp"
mv "$DEMO/.env.tmp" "$DEMO/.env"; chmod 600 "$DEMO/.env"
echo "building the demo (10–20 minutes; the live ERP keeps running)…"
cd "$DEMO"
nice -n 10 npm run build > "$WORK/demo-build-$TS.log" 2>&1 || { tail -n 40 "$WORK/demo-build-$TS.log"; stop "demo build failed — live ERP not affected"; }
if pm2 describe dgt-demo >/dev/null 2>&1; then
  pm2 restart dgt-demo --update-env >/dev/null
else
  NODE_ENV=production pm2 start node_modules/next/dist/bin/next --name dgt-demo --cwd "$DEMO" --max-memory-restart 1536M -- start -p "$PORT" -H 127.0.0.1 >/dev/null
fi
pm2 save >/dev/null
sleep 8
curl -s -o /dev/null -w "demo app on port $PORT: %{http_code}\n" "http://127.0.0.1:$PORT/auth/login"

say "7. nginx for $DOMAIN (its own file; live config untouched)"
if [ -d /etc/nginx/sites-available ]; then CONF=/etc/nginx/sites-available/$DOMAIN; else CONF=/etc/nginx/conf.d/$DOMAIN.conf; fi
if [ ! -f "$CONF" ]; then
  cat > "$CONF" <<NGINX
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 50m;
  add_header X-Robots-Tag "noindex, nofollow" always;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
  }
}
NGINX
  [ -d /etc/nginx/sites-enabled ] && ln -sf "$CONF" "/etc/nginx/sites-enabled/$DOMAIN"
fi
if nginx -t 2>/dev/null; then systemctl reload nginx; echo "nginx OK"; else
  rm -f "$CONF" "/etc/nginx/sites-enabled/$DOMAIN"; nginx -t; stop "nginx test failed — demo file removed, live untouched"; fi

say "8. https"
IP=$(curl -s https://api.ipify.org || true)
DNS=$(getent hosts "$DOMAIN" | awk '{print $1}' | head -1 || true)
if [ -n "$DNS" ] && [ "$DNS" = "$IP" ] && command -v certbot >/dev/null; then
  certbot --nginx -d "$DOMAIN" --non-interactive --redirect --keep-until-expiring >/dev/null 2>&1 && echo "https OK" || echo "WARNING: certbot failed — http works; run: certbot --nginx -d $DOMAIN"
else
  echo "https not done yet: DNS for $DOMAIN is '${DNS:-none}', this server is '$IP'. Add the DNS A record, wait 10 minutes, then run: certbot --nginx -d $DOMAIN"
fi

say "9. Result"
pm2 ls | grep -E "dgt-demo|dgt-nextjs" || true
curl -s -o /dev/null -w "live api.dgt.llc: %{http_code}\n" https://api.dgt.llc || true
echo
echo "DEMO READY — https://$DOMAIN  (same logins as the live ERP; data copied $(date '+%d %b %Y %H:%M'))"
