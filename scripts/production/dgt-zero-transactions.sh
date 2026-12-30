#!/usr/bin/env bash
# DGT ERP — start fresh: remove every transaction, keep accounts / companies / countries / branches / users /
# permissions / master data. Owner's decision of 30 Dec 2026 (no opening balances, no stock, serials from 1).
#
#   KEEP   accounts (balances set to 0), companies, countries, branches, users, roles, permissions, goods master,
#          banks, routes, locations, warehouses, ports, settings, templates, translations, mailbox setup;
#          from the person master (customers) only the people a company / branch / employee / account still uses.
#   CLEAR  Roznamcha, daily payments, ledger entries, purchase / sales / bookings, stock, loading, shipping,
#          clearing, bills, expenses, HR payroll runs, tax returns, documents, tasks, chats, logs.
#   RESET  every serial number (transaction_serial_sequences, module / voucher counters, number sequences).
#
# Usage (on the VPS, as root):
#   bash dgt-zero-transactions.sh demo                    rehearsal on the DEMO database, nothing kept (rolled back)
#   bash dgt-zero-transactions.sh demo --execute          really clear the DEMO database
#   bash dgt-zero-transactions.sh production              rehearsal on PRODUCTION, nothing changed (rolled back)
#   bash dgt-zero-transactions.sh production --execute    backup first, then clear PRODUCTION (asks you to type a phrase)
#
# Everything runs in ONE transaction: if anything fails, nothing changes. Tables the script does not know are kept
# and listed. The demo setup script (scripts/demo/dgt-demo-setup.sh --data) can refill the demo afterwards.
set -euo pipefail
TARGET="${1:-}"; ACTION="${2:-rehearsal}"
PROD_REF=inmayhrxucimxqhgseqi
TEST_REF=csesvyxxjivnkkozgopt
LIVE=/var/www/dgt-nextjs
stop() { echo; echo "STOP: $*"; exit 1; }
say() { echo; echo "== $*"; }

case "$TARGET" in
  demo)
    [ -f /root/dgt-demo.secrets ] || stop "/root/dgt-demo.secrets missing — run the demo setup first"
    URL="$(set -a; . /root/dgt-demo.secrets; set +a; printf %s "$TEST_DATABASE_URL")"
    case "$URL" in *$PROD_REF*) stop "demo secrets point at PRODUCTION — nothing changed";; esac
    case "$URL" in *$TEST_REF*) ;; *) stop "demo secrets are not the testing project — nothing changed";; esac
    APP=dgt-demo ;;
  production)
    URL="$(set -a; . "$LIVE/.env"; set +a; printf %s "$DATABASE_URL")"
    case "$URL" in *$PROD_REF*) ;; *) stop "live .env DATABASE_URL is not Production — nothing changed";; esac
    APP=dgt-nextjs ;;
  *) echo "usage: bash $0 demo|production [--execute]"; exit 1 ;;
esac
case "$ACTION" in rehearsal|--execute) ;; *) stop "unknown option '$ACTION' (use --execute or nothing)";; esac
[ "$(id -u)" = 0 ] || stop "run as root"
command -v psql >/dev/null && command -v pg_dump >/dev/null || stop "psql / pg_dump missing"
psql "$URL" -Atc "select 1" >/dev/null || stop "cannot connect to the $TARGET database"

# ---------------------------------------------------------------- the two lists (public schema)
KEEP="accounts account_categories account_groups account_types account_warehouses ai_call_number_map approval_workflows
areas_locations bank_name_masters banks branch_rules branches cities city_branches clearing_agent_branches clearing_agents
clearing_expense_accounts communication_center_profiles communication_contact_preferences communication_reminder_rules
communication_templates companies company_registration_types contact_types contract_standard_clause_library countries
country_accounts country_branches country_company_profiles country_contact_type_rules country_tax_settings currency_rates
   daily_usd_rates dashboard_layouts districts document_html_templates
document_type_registry document_types employees enterprise_account_history enterprise_account_warehouses enterprise_accounts
erp_customs_treatments erp_email_accounts erp_email_drafts erp_email_messages erp_email_providers erp_email_account_audit
erp_location_terminals erp_locations erp_modules erp_option_masters erp_page_database_bindings erp_public_mail_users
erp_report_templates erp_role_template_permissions erp_role_templates erp_schema_migrations erp_translation_memory
erp_translation_memory_audit erp_truck_master_options erp_ui_settings exchange_rate_history financial_periods
general_brand_print_settings goods goods_master_parameters goods_master_parameters_ar goods_master_parameters_en
goods_master_parameters_fa goods_master_parameters_ps goods_master_parameters_ur goods_variations hr_attendance_devices
hr_checklist_templates hr_country_rules hr_departments hr_designations hr_employee_checklist hr_employee_kyc_documents
hr_employee_kyc_requirements hr_gratuity_policy hr_holidays hr_leave_types hr_payroll_tax_config hr_shifts
hr_wps_establishments investment_account_grants investment_account_settings invoice_template_defaults languages ledgers
management_categories management_parameter_values management_parameters memberships mobile_devices mobile_review_passes
module_audit_rules module_dependencies module_number_sequences module_settings name_dictionary_audit
name_dictionary_components name_dictionary_import_runs office_assets parent_business_groups payment_methods permissions
ports postal_codes product_branch_mapping product_brands product_categories product_city_mapping product_country_mapping
product_translations product_units product_warehouse_mapping products profiles public_mail_audit_logs public_mail_messages
public_mail_plans public_mail_users public_mail_verification_codes record_translations report_auto_email_configs
report_definitions reports role_permissions roles route_templates sale_invoice_types saved_reports shipping_lines
states_provinces tax_codes transfer_modes translation_field_registry translation_generation_jobs translation_keys
translation_values translation_audit_logs translations_arabic translations_english translations_pashto translations_persian
translations_urdu  uae_asp_credentials uae_designated_zones uae_tax_entities uae_tax_entity_branches uae_tax_ledgers
uae_tax_periods uae_tax_rules user_language_preferences user_permission_sets user_role_assignments voucher_sequences
warehouse_rate_masters warehouses record_translations_legacy whatsapp_accounts whatsapp_contacts account_banks account_companies
account_customer_owners app_settings app_users customers customer_contacts customer_registrations transaction_serial_sequences"
CLEAR="ai_assistant_audit_logs ai_call_events ai_call_intelligence ai_calls approval_amendments approval_request_items
approval_requests approval_status_history attachments audit_logs bank_cheque_transactions bill_expense_lines
bill_expense_pending_bills bill_expenses business_edit_invoice_events business_edit_invoice_lines
business_edit_invoice_versions business_edit_invoices business_shipping_handovers clearing_agent_custom_entries
clearing_bill_customer_charges clearing_customer_bill_items clearing_customer_bill_orders clearing_customer_bills
clearing_customer_order_goods_verifications clearing_customer_order_legs clearing_customer_order_loading_allocations
clearing_customer_order_parties clearing_customer_orders clearing_order_insurance_policies clearing_payment_bill_payments
clearing_payment_bills communication_attachments communication_audit_logs communication_center_campaigns
communication_center_followups communication_center_leads communication_center_messages communication_conversations
communication_messages consignment consignment_container consignment_container_good consignment_event consignment_expense
consignment_receipt consignment_sale containers contract_followups contract_intelligence_analyses contract_register_audit
country_investment_ledger crm_action_items crm_followup_notes cross_stuffing_events cross_stuffing_lines
customer_inquiries customer_inquiry_attachments customer_inquiry_events customer_inquiry_pipeline_events
customer_receipt_allocations customer_receipts daily_branch_summaries dgt_conversation_participants dgt_conversations
dgt_message_receipts dgt_message_translations dgt_messages dgt_presence document_intake_drafts document_intake_events
document_intake_fields document_intake_jobs document_intake_line_items document_intake_matches employee_advances_loans
employee_salaries_due enterprise_audit_events enterprise_ledger_reversals erp_activity_events erp_assignments
erp_document_versions erp_documents erp_multilingual_events erp_pdf_email_jobs erp_record_transfers erp_report_exports
expenses_bill_lines expenses_bills external_form_links goods_transfers hr_appraisal_goals hr_appraisals
hr_attendance_corrections hr_employee_currency_audit hr_employee_leave_balances hr_employee_position_events
hr_employee_separations hr_employee_transfers hr_gratuity_settlements hr_payroll_postings hr_payroll_run_events
hr_payroll_run_lines hr_payroll_runs hr_wps_payment_results hr_wps_sif_files hr_wps_sif_lines import_truck_loadings
inter_branch_ledger_transfers inter_country_trades inter_country_transfers journal_entries journal_lines
journal_reversals journal_stock_transfers ledger_balances ledger_entries ledger_opening_balances ledger_posting_batches
ledger_posting_lines ledger_transaction_audit_trail local_purchases lot_movements lot_stock mobile_device_events
money_exchange_entries office_attendance office_leave_requests payment_entry_details pk_income_tax_events
pk_income_tax_returns pk_sales_tax_events pk_sales_tax_returns product_inventory_balances public_document_links
purchase_lane_events purchase_lane_expenses purchase_lane_loads purchase_loading_batches purchase_loading_records
purchase_lots purchase_order_expenses purchase_order_items purchase_order_payments purchase_order_reports purchase_orders
record_change_history record_locks report_exports report_runs report_snapshots roznamcha_entries roznamcha_lines
roznamcha_reversals sales_loading_bill_parties sales_loading_records sales_order_items sales_order_payments sales_orders
settlement_audit_log settlement_links settlement_transactions shipment_documents shipment_tracking_events
shipping_agent_entries shipping_bl_records shipping_expense_transfers shipping_line_records soft_delete_logs
stock_movements stock_treatments super_admin_capital_accounts temp_bill transactions
transit_entries transit_truck_loadings truck_loadings uae_ct_adjustments uae_ct_documents uae_ct_returns
uae_e_invoice_events uae_e_invoices uae_tax_audit_log uae_tax_line_documents uae_tax_lines uae_vat_postings
uae_vat_recovery uae_vat_return_lines uae_vat_returns usd_purchase_sales user_activity_events user_task_attachments
user_task_events user_task_notifications user_tasks voice_entry_sessions warehouse_bills warehouse_charge_invoices
warehouse_inbound_transfers hr_appraisal_events hr_attendance_device_events hr_wps_sif_events idempotency_keys
whatsapp_activity_log whatsapp_conversations whatsapp_message_media whatsapp_messages office_documents pending_ext_submissions
uae_ct_events trucks"
arr() { printf "ARRAY['%s']" "$(echo $1 | sed "s/ /','/g")"; }

if [ "$ACTION" = "--execute" ]; then FINISH=COMMIT; else FINISH=ROLLBACK; fi
say "1. $TARGET database — $( [ "$FINISH" = COMMIT ] && echo 'REAL RUN' || echo 'rehearsal (rolled back, nothing changes)')"

if [ "$FINISH" = COMMIT ] && [ "$TARGET" = production ]; then
  [ ! -d /tmp/dgt-deploy.lock ] || stop "a deployment is running — try again when it has finished"
  say "2. Backup of Production (kept in /root/backups)"
  mkdir -p /root/backups; chmod 700 /root/backups
  BK=/root/backups/prod-before-zero-$(date +%Y%m%d-%H%M%S).dump
  pg_dump "$URL" --schema=public --no-owner --no-privileges -Fc -f "$BK"
  pg_restore --list "$BK" >/dev/null || stop "backup is not readable — nothing changed"
  echo "backup OK: $BK ($(du -h "$BK" | cut -f1))"
  echo
  echo "This removes ALL transactions from the LIVE ERP (accounts, branches and master data stay)."
  read -r -p "Type  ZERO PRODUCTION  to continue: " ok
  [ "$ok" = "ZERO PRODUCTION" ] || stop "not confirmed — nothing changed (backup kept: $BK)"
fi

if [ "$FINISH" = COMMIT ]; then
  pm2 stop "$APP" >/dev/null 2>&1 || true
  trap 'pm2 start "$APP" >/dev/null 2>&1 || true' EXIT
fi

say "3. Clear transactions, zero balances, reset serials"
psql "$URL" -v ON_ERROR_STOP=1 -q <<SQL
\set QUIET on
BEGIN;
SET LOCAL lock_timeout = '20s';
SET LOCAL client_min_messages = notice;
DO \$\$
DECLARE
  keep_t text[] := $(arr "$KEEP");
  clear_t text[] := $(arr "$CLEAR");
  existing text[]; to_clear text[]; unknown text[];
  t text; n bigint; total bigint := 0; r record; sql text; cols text;
  fk_defs text[] := ARRAY[]::text[];
  gone uuid[];
  bal_cols text[] := ARRAY['opening_balance','current_balance','closing_balance','balance','debit_total','credit_total',
    'total_debit','total_credit','running_balance','remaining_balance','debit_balance','credit_balance','balance_due',
    'quantity_on_hand'];
BEGIN
  SELECT array_agg(c.relname::text ORDER BY c.relname) INTO existing
    FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relispartition;
  SELECT array_agg(x ORDER BY x) INTO to_clear FROM unnest(existing) x WHERE x = ANY(clear_t);
  SELECT array_agg(x ORDER BY x) INTO unknown FROM unnest(existing) x WHERE NOT x = ANY(clear_t) AND NOT x = ANY(keep_t);
  RAISE NOTICE 'tables: % in database, % to clear, % kept, % not in either list (kept)',
    coalesce(array_length(existing,1),0), coalesce(array_length(to_clear,1),0),
    coalesce(array_length(existing,1),0) - coalesce(array_length(to_clear,1),0), coalesce(array_length(unknown,1),0);
  IF unknown IS NOT NULL THEN RAISE NOTICE 'kept (not in the lists): %', array_to_string(unknown, ', '); END IF;

  FOREACH t IN ARRAY coalesce(to_clear, ARRAY[]::text[]) LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n > 0 THEN RAISE NOTICE '  clear % rows  %', lpad(n::text, 7), t; total := total + n; END IF;
  END LOOP;
  RAISE NOTICE 'rows to remove: %', total;

  -- kept rows that point at a cleared row: set that link to NULL (or stop if the column must have a value)
  FOR r IN
    SELECT cl.relname::text AS tbl, rf.relname::text AS ref, k.conname::text AS con,
           array_agg(a.attname::text ORDER BY a.attnum) AS cols, bool_or(a.attnotnull) AS notnull
      FROM pg_constraint k
      JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_class rf ON rf.oid = k.confrelid
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY(k.conkey)
     WHERE k.contype = 'f' AND ns.nspname = 'public'
       AND rf.relname::text = ANY(coalesce(to_clear, ARRAY[]::text[]))
       AND NOT cl.relname::text = ANY(coalesce(to_clear, ARRAY[]::text[]))
     GROUP BY 1,2,3
  LOOP
    sql := format('SELECT count(*) FROM public.%I WHERE %s', r.tbl,
                  (SELECT string_agg(format('%I IS NOT NULL', c), ' OR ') FROM unnest(r.cols) c));
    EXECUTE sql INTO n;
    IF n = 0 THEN CONTINUE; END IF;
    IF r.notnull THEN
      RAISE EXCEPTION 'kept table % has % rows that must point at cleared table % (%) — nothing changed', r.tbl, n, r.ref, r.con;
    END IF;
    EXECUTE format('UPDATE public.%I SET %s', r.tbl, (SELECT string_agg(format('%I = NULL', c), ', ') FROM unnest(r.cols) c));
    RAISE NOTICE '  unlink % rows  %.% (pointed at %)', lpad(n::text, 7), r.tbl, array_to_string(r.cols, ','), r.ref;
  END LOOP;

  -- TRUNCATE refuses while a kept table has a foreign key to a cleared one: lift those keys, clear, put them back
  FOR r IN
    SELECT cl.relname::text AS tbl, k.conname::text AS con, pg_get_constraintdef(k.oid) AS def
      FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_class rf ON rf.oid = k.confrelid
     WHERE k.contype = 'f' AND ns.nspname = 'public'
       AND rf.relname::text = ANY(coalesce(to_clear, ARRAY[]::text[]))
       AND NOT cl.relname::text = ANY(coalesce(to_clear, ARRAY[]::text[]))
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.tbl, r.con);
    fk_defs := fk_defs || format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', r.tbl, r.con, r.def);
  END LOOP;

  IF to_clear IS NOT NULL THEN
    EXECUTE 'TRUNCATE ' || (SELECT string_agg(format('public.%I', x), ', ') FROM unnest(to_clear) x) || ' RESTART IDENTITY';
  END IF;
  FOREACH sql IN ARRAY fk_defs LOOP EXECUTE sql; END LOOP;
  RAISE NOTICE '  % links from kept tables checked and restored', coalesce(array_length(fk_defs,1),0);

  -- customers is the person master: keep the people that companies / branches / employees / accounts still use,
  -- remove the rest (with their contacts and registrations)
  IF to_regclass('public.customers') IS NOT NULL THEN
    SELECT string_agg(format('NOT EXISTS (SELECT 1 FROM public.%I x WHERE x.%I = c.id)', cl.relname, a.attname), ' AND ')
      INTO sql
      FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
     WHERE k.contype = 'f' AND ns.nspname = 'public' AND k.confrelid = 'public.customers'::regclass
       AND array_length(k.conkey, 1) = 1
       AND cl.relname::text NOT IN ('customer_contacts', 'customer_registrations')
       AND NOT cl.relname::text = ANY(coalesce(to_clear, ARRAY[]::text[]));
    EXECUTE 'SELECT coalesce(array_agg(c.id), ARRAY[]::uuid[]) FROM public.customers c' || coalesce(' WHERE ' || sql, '')
      INTO gone;
    FOR r IN
      SELECT cl.relname::text AS tbl, a.attname::text AS col
        FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid
        JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
       WHERE k.contype = 'f' AND k.confrelid = 'public.customers'::regclass
         AND cl.relname::text IN ('customer_contacts', 'customer_registrations')
    LOOP
      EXECUTE format('DELETE FROM public.%I WHERE %I = ANY(\$1)', r.tbl, r.col) USING gone;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN RAISE NOTICE '  remove % rows  % (of removed customers)', lpad(n::text, 7), r.tbl; END IF;
    END LOOP;
    DELETE FROM public.customers WHERE id = ANY(gone);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '  remove % customers not used by a company, branch, employee or account; keep %', n,
      (SELECT count(*) FROM public.customers);
  END IF;

  -- balances on kept tables back to 0
  FOR r IN
    SELECT c.table_name::text AS tbl, array_agg(c.column_name::text) AS cols
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.column_name = ANY(bal_cols)
       AND c.data_type IN ('numeric','integer','bigint','double precision','real','smallint')
       AND NOT c.table_name::text = ANY(coalesce(to_clear, ARRAY[]::text[]))
       AND c.table_name::text = ANY(existing)
     GROUP BY 1
  LOOP
    sql := format('UPDATE public.%I SET %s WHERE %s', r.tbl,
      (SELECT string_agg(format('%I = 0', x), ', ') FROM unnest(r.cols) x),
      (SELECT string_agg(format('coalesce(%I,0) <> 0', x), ' OR ') FROM unnest(r.cols) x));
    EXECUTE sql; GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '  zero  % rows  %.%', lpad(n::text, 7), r.tbl, array_to_string(r.cols, ','); END IF;
  END LOOP;

  -- serial counters back to 1, except the counters of master records that stay (account numbers etc.):
  -- resetting those would hand out numbers that kept rows already use ("This record already exists")
  IF to_regclass('public.transaction_serial_sequences') IS NOT NULL THEN
    DELETE FROM public.transaction_serial_sequences
     WHERE entity_type NOT IN ('account','banks','companies','customers','employees','goods','products','warehouses');
    GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE '  reset % transaction serial counters (master counters kept)', n;
  END IF;
  -- serial counters back to 1
  IF to_regclass('public.module_number_sequences') IS NOT NULL THEN
    UPDATE public.module_number_sequences SET next_number = 1, updated_at = now() WHERE next_number <> 1;
    GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE '  reset % module counters', n;
  END IF;
  IF to_regclass('public.voucher_sequences') IS NOT NULL THEN
    UPDATE public.voucher_sequences SET next_number = 1, updated_at = now() WHERE next_number <> 1;
    GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE '  reset % voucher counters', n;
  END IF;
END
\$\$;
-- document-number sequences of the cleared modules restart at 1 (sequences of cleared tables already did)
DO \$\$
DECLARE s text; n int := 0;
BEGIN
  FOREACH s IN ARRAY ARRAY['business_edit_invoice_no_seq','consignment_no_seq','customer_inquiry_no_seq','goods_transfer_seq',
                           'inter_country_trade_seq','purchase_lot_seq','temp_bill_no_seq','user_task_no_seq'] LOOP
    IF to_regclass('public.' || s) IS NOT NULL THEN EXECUTE format('ALTER SEQUENCE public.%I RESTART', s); n := n + 1; END IF;
  END LOOP;
  RAISE NOTICE '  restart % document-number sequences', n;
END
\$\$;
SELECT 'check: accounts=' || (SELECT count(*) FROM public.enterprise_accounts)
    || ' customers=' || (SELECT count(*) FROM public.customers) || ' trucks=' || (SELECT count(*) FROM public.trucks)
    || ' branches=' || (SELECT count(*) FROM public.city_branches)
    || ' countries=' || (SELECT count(*) FROM public.countries)
    || ' goods=' || (SELECT count(*) FROM public.goods)
    || ' users=' || (SELECT count(*) FROM public.profiles)
    || ' | roznamcha=' || (SELECT count(*) FROM public.roznamcha_entries)
    || ' purchase=' || (SELECT count(*) FROM public.purchase_orders)
    || ' sales=' || (SELECT count(*) FROM public.sales_orders)
    || ' stock=' || (SELECT count(*) FROM public.product_inventory_balances) AS result \gset
\echo :result
$FINISH;
SQL

if [ "$FINISH" = COMMIT ]; then
  pm2 start "$APP" >/dev/null 2>&1 || true; trap - EXIT
  sleep 6
  echo; echo "DONE — $TARGET is empty of transactions (accounts, branches and master data kept)."
  [ "$TARGET" = production ] && echo "Backup of the old data: $BK"
else
  echo; echo "REHEARSAL OK — nothing was changed. To do it for real: bash $0 $TARGET --execute"
fi
