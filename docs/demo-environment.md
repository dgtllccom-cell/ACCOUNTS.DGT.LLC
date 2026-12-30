# Demo environment (demo.dgt.llc) and the fresh start

Owner rule (30 Dec 2026): **every change is shown on the demo first; only after the owner approves it there does it
go to the live ERP** through the normal release workflow (`docs/release-workflow.md`).

| | Live ERP | Demo |
|---|---|---|
| Address | https://api.dgt.llc | https://demo.dgt.llc |
| Database | Production `inmayhrxucimxqhgseqi` | Testing `csesvyxxjivnkkozgopt` |
| Folder / PM2 / port | `/var/www/dgt-nextjs` · `dgt-nextjs` · 3000 | `/var/www/dgt-demo` · `dgt-demo` · 3100 |
| E-mail / WhatsApp / AI calls | on | removed from the demo `.env` |

The demo login page shows "DEV TEST ENVIRONMENT". Test entries made on the demo never go to Production.

## Commands (VPS, as root)

Fetch the current script first:
`cd /var/www/dgt-nextjs && git fetch -q origin main && git show origin/main:scripts/demo/dgt-demo-setup.sh > /root/dgt-demo-setup.sh`

- `bash /root/dgt-demo-setup.sh --code <branch>`: put a GitHub branch or commit on the demo (data unchanged). New
  migrations in that branch are applied to the **testing** database only. Use it for every change the owner should see.
- `bash /root/dgt-demo-setup.sh --data`: copy the current Production data into the demo again (read-only on Production).
- `bash /root/dgt-demo-setup.sh`: full rebuild (data + app + nginx + https).

The testing-project values are saved once in `/root/dgt-demo.secrets` (mode 600). Never put them in chat or in git.

## Fresh start: `scripts/production/dgt-zero-transactions.sh`

The owner decided to start the live ERP fresh: keep accounts (balances 0), companies, countries, branches, users,
roles, permissions and master data (goods, banks, routes, locations, warehouses, settings, translations, mailbox
setup). Clear every transaction, ledger entry, stock record, purchase / sales / booking, loading, shipping, bill,
document, task and log, and restart every serial number at 1.

`git show origin/main:scripts/production/dgt-zero-transactions.sh > /root/dgt-zero-transactions.sh`, then:

1. `bash /root/dgt-zero-transactions.sh demo`: rehearsal on the demo (rolled back).
2. `bash /root/dgt-zero-transactions.sh demo --execute`: the owner checks the empty demo.
3. `bash /root/dgt-demo-setup.sh --data`: refill the demo with the old data (Production is still untouched).
4. `bash /root/dgt-zero-transactions.sh production`: rehearsal on Production (rolled back).
5. `bash /root/dgt-zero-transactions.sh production --execute`: backup to `/root/backups/prod-before-zero-*.dump`,
   typed confirmation `ZERO PRODUCTION`, the live app is stopped for the few seconds it takes, then started again.

The script runs in one transaction (all or nothing), lists tables it does not know (and keeps them), and refuses if
a kept row must point at a cleared row. Uploaded files in Supabase Storage are not deleted.

## Handoff message for any developer / Claude session

> Repo `dgtllccom-cell/ACCOUNTS.DGT.LLC`. Follow `CLAUDE.md`, `docs/release-workflow.md` and `docs/demo-environment.md`.
> Make the change on a feature branch, pass `npx tsc --noEmit`, `npm run build`, `npm run i18n:guard`,
> `npm run stock:guard` and CI, open the PR. Then give the owner ONE VPS command to show it on the demo:
> `cd /var/www/dgt-nextjs && git fetch -q origin main && git show origin/main:scripts/demo/dgt-demo-setup.sh > /root/dgt-demo-setup.sh && bash /root/dgt-demo-setup.sh --code <your-branch>`
> and tell him what to check on https://demo.dgt.llc (5 languages, mobile, print). Only after he approves on the demo:
> merge to `main`, release PR `main` to `production`, CI green, and give him the gate command block for the live ERP.
> Never test on Production, never copy demo data to Production, never ask him for passwords or keys in chat.
