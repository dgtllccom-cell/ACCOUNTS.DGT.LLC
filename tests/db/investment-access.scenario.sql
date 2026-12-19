-- Issue #753 acceptance scenario. TESTING DB ONLY (csesvyxxjivnkkozgopt). Run it together with the migration in one transaction:
-- it always ends with an exception carrying the results, so every row it creates is rolled back.
do $scenario$
declare
  r text := ''; fails int := 0; n int; b boolean; x text;
  pk uuid; ae uuid; af uuid; que uuid; chm uuid; dei uuid; kdh uuid; mb uuid; mbae uuid;
  u_super uuid := gen_random_uuid(); u_pkadmin uuid := gen_random_uuid(); u_aeadmin uuid := gen_random_uuid(); u_quead uuid := gen_random_uuid();
  u_que uuid := gen_random_uuid(); u_chm uuid := gen_random_uuid(); u_dei uuid := gen_random_uuid(); u_deiad uuid := gen_random_uuid();
  u_ops uuid := gen_random_uuid(); u_bizsuper uuid := gen_random_uuid();
  a_naj uuid := gen_random_uuid(); a_nas uuid := gen_random_uuid(); a_other uuid := gen_random_uuid(); l_naj uuid := gen_random_uuid(); l_nas uuid := gen_random_uuid();
  g_dei uuid; e1 uuid; e2 uuid; rec record;
begin
  select id into pk from countries where iso2 = 'PK' and deleted_at is null limit 1;
  select id, country_id, country_branch_id into que, pk, mb from city_branches where code = 'PAK-QUE-001' and deleted_at is null;
  select id into chm from city_branches where code = 'PAK-CHM-SHIP-01' and deleted_at is null;
  select id, country_id, country_branch_id into dei, ae, mbae from city_branches where code = 'UAE-DEI-001' and deleted_at is null;
  select id, country_id into kdh, af from city_branches where code = 'AFG-KDH-SHIP-01' and deleted_at is null;

  for rec in select * from (values (u_super),(u_pkadmin),(u_aeadmin),(u_quead),(u_que),(u_chm),(u_dei),(u_deiad),(u_ops),(u_bizsuper)) v(id) loop
    insert into auth.users (id, email, aud, role) values (rec.id, 'inv753-' || rec.id || '@example.test', 'authenticated', 'authenticated');
    insert into profiles (id, full_name) values (rec.id, 'INV753 TEST') on conflict (id) do nothing;
  end loop;
  insert into user_role_assignments (user_id, role, country_id, country_branch_id, city_branch_id, is_active, operational_domain, access_profile) values
    (u_super, 'super_admin', null, null, null, true, 'both', null),
    (u_bizsuper, 'super_admin', null, null, null, true, 'business', null),
    (u_ops, 'country_admin', pk, null, null, true, 'both', 'operations'),
    (u_pkadmin, 'country_admin', pk, null, null, true, 'business', null),
    (u_aeadmin, 'country_admin', ae, null, null, true, 'business', null),
    (u_quead, 'city_branch_admin', pk, mb, que, true, 'business', null),
    (u_que, 'cashier', pk, mb, que, true, 'business', null),
    (u_chm, 'staff', pk, mb, chm, true, 'shipping', null),
    (u_dei, 'cashier', ae, mbae, dei, true, 'business', null),
    (u_deiad, 'city_branch_admin', ae, mbae, dei, true, 'business', null);

  insert into enterprise_accounts (id, scope, country_id, country_branch_id, city_branch_id, code, name, kind, currency, opening_balance, current_balance, status,
      account_number, customer_number, account_serial_number, branch_code, branch_account_sequence, country_serial_number, branch_serial_number, operational_domain, category, category_id, creation_date)
  values
    (a_naj, 'city_branch', pk, mb, que, 'T753-N', 'Najeebullah Investment Account', 'equity', 'PKR', 0, 0, 'active', 'T753-ACC-1', 'T753-C1', 975300001, 'T753', 975301, 'T753-1', 'T753-1', 'business', 'AN',
       (select id from account_categories where code = 'AN' and operational_domain = 'business' and deleted_at is null), now()),
    (a_nas, 'city_branch', pk, mb, chm, 'T753-S', 'Naseebullah Investment Account', 'equity', 'PKR', 0, 0, 'active', 'T753-ACC-2', 'T753-C2', 975300002, 'T753', 975302, 'T753-2', 'T753-2', 'shipping', 'AN',
       (select id from account_categories where code = 'AN' and operational_domain = 'shipping' and deleted_at is null), now()),
    (a_other, 'city_branch', pk, mb, que, 'T753-O', 'INV753 ordinary account', 'asset', 'PKR', 0, 0, 'active', 'T753-ACC-3', 'T753-C3', 975300003, 'T753', 975303, 'T753-3', 'T753-3', 'business', 'C', null, now());
  insert into ledgers (id, scope, country_id, country_branch_id, city_branch_id, code, name, currency, opening_balance, current_balance, debit_total, credit_total, is_active, enterprise_account_id, normal_balance) values
    (l_naj, 'city_branch', pk, mb, que, 'T753-LN', 'Najeebullah Investment Account', 'PKR', 0, 0, 0, 0, true, a_naj, 'credit'),
    (l_nas, 'city_branch', pk, mb, chm, 'T753-LS', 'Naseebullah Investment Account', 'PKR', 0, 0, 0, 0, true, a_nas, 'credit');

  create temp table chk (label text, ok boolean) on commit drop;
  -- categories
  insert into chk select 'Investment category in both domains, once each', (select count(*) = 2 and count(distinct operational_domain) = 2 from account_categories where code = 'AN' and lower(name) = 'investment' and deleted_at is null);
  -- default: own branch only
  insert into chk select 'own branch cashier reads own account', investment_account_readable(u_que, a_naj);
  insert into chk select 'sibling branch (Chaman) cannot read Najeebullah by default', not investment_account_visible(u_chm, a_naj);
  insert into chk select 'Quetta cashier cannot read Naseebullah (Shipping) by default', not investment_account_visible(u_que, a_nas);
  insert into chk select 'other country (Dubai) cannot read by default', not investment_account_visible(u_dei, a_naj);
  insert into chk select 'ordinary accounts unaffected', investment_account_visible(u_dei, a_other) and investment_account_visible(u_chm, a_other);
  -- admins
  insert into chk select 'Country Admin (business login) reads + manages both domains in own country',
    (select bool_and(x.can_read and x.can_view_history and x.can_manage) from unnest(array[a_naj, a_nas]) a, lateral investment_account_access(u_pkadmin, a) x);
  insert into chk select 'Country Admin of another country sees nothing', not investment_account_visible(u_aeadmin, a_naj) and not investment_account_visible(u_aeadmin, a_nas);
  insert into chk select 'Global Super Admin sees and manages all', (select bool_and(x.can_read and x.can_manage) from unnest(array[a_naj, a_nas]) a, lateral investment_account_access(u_super, a) x);
  insert into chk select 'Business Super Admin: own domain only, cannot manage', investment_account_visible(u_bizsuper, a_naj) and not investment_account_visible(u_bizsuper, a_nas) and not (select can_manage from investment_account_access(u_bizsuper, a_naj));
  insert into chk select 'Operations login (no finance) sees nothing', not investment_account_visible(u_ops, a_naj);
  insert into chk select 'branch admin cannot manage permissions', not (select can_manage from investment_account_access(u_quead, a_naj));
  -- posting without a grant
  insert into chk select 'no grant: Dubai cannot post', not investment_can_post(u_dei, a_naj, ae, mbae, dei, 'debit');
  -- posting-only grant
  insert into investment_account_grants (enterprise_account_id, country_id, city_branch_id, can_post_debit, granted_by) values (a_naj, ae, dei, true, u_pkadmin) returning id into g_dei;
  insert into chk select 'grant: Dubai may debit', investment_can_post(u_dei, a_naj, ae, mbae, dei, 'debit');
  insert into chk select 'grant is per direction: credit still refused', not investment_can_post(u_dei, a_naj, ae, mbae, dei, 'credit');
  insert into chk select 'grant is per branch: Kandahar still refused', not investment_branch_may_post(a_naj, af, null, kdh, 'debit');
  insert into chk select 'a user cannot borrow another branch''s grant', not investment_can_post(u_que, a_naj, ae, mbae, dei, 'debit');
  insert into chk select 'posting permission does not give read permission', not investment_account_visible(u_dei, a_naj);
  -- visibility modes
  insert into investment_account_settings (enterprise_account_id, ledger_visibility, updated_by) values (a_naj, 'selected_branches', u_pkadmin);
  insert into chk select 'selected branches: not selected -> hidden', not investment_account_visible(u_dei, a_naj);
  update investment_account_grants set can_read = true where id = g_dei;
  insert into chk select 'selected branches: selected -> visible', investment_account_visible(u_dei, a_naj);
  insert into chk select 'other unselected branch stays hidden', not investment_account_visible(u_chm, a_naj);
  insert into chk select 'granted branch admin has no history unless granted', not (select can_view_history from investment_account_access(u_deiad, a_naj));
  update investment_account_settings set ledger_visibility = 'own_branch', updated_by = u_pkadmin where enterprise_account_id = a_naj;
  insert into chk select 'back to own branch only -> hidden again', not investment_account_visible(u_dei, a_naj);
  update investment_account_settings set ledger_visibility = 'all_authorized', updated_by = u_pkadmin where enterprise_account_id = a_naj;
  insert into chk select 'all authorized: branches with a grant only', investment_account_visible(u_dei, a_naj) and not investment_account_visible(u_chm, a_naj);

  -- write guard: entries from Dubai; one today, one yesterday
  insert into roznamcha_entries (type, country_id, country_branch_id, city_branch_id, journal_no, voucher_no, entry_date, status, created_by, operational_domain)
    values ('branch', ae, mbae, dei, 'T753-J1', 'T753-V1', investment_business_date(ae), 'posted', u_dei, 'business') returning id into e1;
  insert into roznamcha_entries (type, country_id, country_branch_id, city_branch_id, journal_no, voucher_no, entry_date, status, created_by, operational_domain)
    values ('branch', ae, mbae, dei, 'T753-J2', 'T753-V2', investment_business_date(ae) - 1, 'posted', u_dei, 'business') returning id into e2;
  insert into roznamcha_lines (roznamcha_entry_id, payment_entry_type, enterprise_account_id, ledger_id, debit, credit, currency) values (e1, 'debit', a_naj, l_naj, 10, 0, 'PKR'), (e2, 'debit', a_naj, l_naj, 5, 0, 'PKR');
  begin insert into roznamcha_lines (roznamcha_entry_id, payment_entry_type, enterprise_account_id, ledger_id, debit, credit, currency) values (e1, 'credit', a_naj, l_naj, 0, 1, 'PKR'); insert into chk values ('DB refuses an unauthorized credit', false);
  exception when insufficient_privilege then insert into chk values ('DB refuses an unauthorized credit', true); end;
  begin insert into roznamcha_lines (roznamcha_entry_id, payment_entry_type, enterprise_account_id, ledger_id, debit, credit, currency) values (e1, 'debit', a_nas, l_nas, 1, 0, 'PKR'); insert into chk values ('DB refuses an account without grant', false);
  exception when insufficient_privilege then insert into chk values ('DB refuses an account without grant', true); end;
  begin insert into roznamcha_lines (roznamcha_entry_id, payment_entry_type, enterprise_account_id, ledger_id, debit, credit, currency) values (e1, 'debit', a_other, l_naj, 1, 0, 'AED'); insert into chk values ('DB refuses another currency (and a disguised account id)', false);
  exception when raise_exception then insert into chk values ('DB refuses another currency (and a disguised account id)', true); end;
  insert into chk select 'source country, branch, domain and user kept', exists (select 1 from roznamcha_entries where id = e1 and country_id = ae and city_branch_id = dei and operational_domain = 'business' and created_by = u_dei);
  insert into chk select 'one ledger per account (no parallel ledger)', (select count(*) = 1 from ledgers where enterprise_account_id = a_naj);

  -- daily journal restriction
  insert into chk select 'ordinary user: today shown, yesterday hidden', investment_entry_visible(u_que, e1) and not investment_entry_visible(u_que, e2) and investment_entry_visible(u_dei, e1) and not investment_entry_visible(u_dei, e2);
  insert into chk select 'authorized admins keep full history', investment_entry_visible(u_pkadmin, e2) and investment_entry_visible(u_super, e2) and investment_entry_visible(u_quead, e2);
  insert into chk select 'history rows intact', (select count(*) = 2 from roznamcha_lines where ledger_id = l_naj);

  -- real RLS as a signed-in client
  for rec in select * from (values ('Dubai cashier', u_dei, 1, 1), ('Chaman staff', u_chm, 0, 0), ('Quetta cashier', u_que, 1, 1), ('Pakistan Country Admin', u_pkadmin, 1, 2), ('UAE Country Admin', u_aeadmin, 1, 1), ('Super Admin', u_super, 1, 2)) v(who, id, accounts, lines) loop
    perform set_config('request.jwt.claims', json_build_object('sub', rec.id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', rec.id::text, true);
    set local role authenticated;
    select count(*) into n from enterprise_accounts where id = a_naj;
    b := n = rec.accounts;
    select count(*) into n from roznamcha_lines where ledger_id = l_naj;
    x := format('RLS %s: account %s, lines %s', rec.who, b, n);
    b := b and n = rec.lines and (select count(*) = rec.lines from roznamcha_entries where id in (e1, e2));
    select count(*) into n from get_ledger_statement(l_naj, current_date - 10, current_date + 2);
    reset role;
    insert into chk values (x || ', statement ' || n || ' (expected ' || rec.lines || ')', b and n = rec.lines);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', u_dei, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dei::text, true);
  set local role authenticated;
  begin insert into investment_account_grants (enterprise_account_id, country_id, can_read) values (a_nas, ae, true); b := false; exception when insufficient_privilege then b := true; end;
  begin perform investment_account_access(u_super, a_naj); b := false; exception when insufficient_privilege then null; end;
  select count(*) into n from investment_account_grants;
  reset role;
  insert into chk values ('client cannot grant itself, probe others or read the grant list', b and n = 0);

  -- revocation
  update investment_account_grants set revoked_at = now(), revoked_by = u_pkadmin where id = g_dei;
  insert into chk select 'revoked: read and post end at once', not investment_account_visible(u_dei, a_naj) and not investment_can_post(u_dei, a_naj, ae, mbae, dei, 'debit');
  begin insert into roznamcha_lines (roznamcha_entry_id, payment_entry_type, enterprise_account_id, ledger_id, debit, credit, currency) values (e1, 'debit', a_naj, l_naj, 1, 0, 'PKR'); insert into chk values ('revoked: DB refuses the posting', false);
  exception when insufficient_privilege then insert into chk values ('revoked: DB refuses the posting', true); end;
  insert into chk select 'revoked: history kept for admins', investment_entry_visible(u_pkadmin, e2);
  insert into chk select 'every permission change audited with actor', (select count(*) >= 5 and bool_and(actor_id = u_pkadmin) from audit_logs where entity_id = a_naj and action like 'investment_access.%');

  -- duplicates and zero balances
  begin
    insert into enterprise_accounts (scope, country_id, country_branch_id, city_branch_id, code, name, kind, currency, opening_balance, current_balance, status, account_number, customer_number, account_serial_number, branch_code, branch_account_sequence, country_serial_number, branch_serial_number, operational_domain, category, creation_date)
    values ('city_branch', pk, mb, que, 'T753-D', '  NAJEEBULLAH investment account ', 'equity', 'PKR', 0, 0, 'active', 'T753-ACC-9', 'T753-C9', 975300009, 'T753', 975309, 'T753-9', 'T753-9', 'business', 'AN', now());
    insert into chk values ('duplicate name refused', false);
  exception when unique_violation then insert into chk values ('duplicate name refused', sqlerrm like '%investment_name_uq%'); end;
  insert into chk select 'both accounts open with zero balance', (select bool_and(opening_balance = 0 and current_balance = 0) from enterprise_accounts where id in (a_naj, a_nas));

  select count(*) filter (where not coalesce(ok, false)), count(*), string_agg(case when coalesce(ok, false) then 'PASS ' else 'FAIL ' end || label, E'\n') into fails, n, r from chk;
  raise exception E'SCENARIO ROLLED BACK. % of % checks failed\n%', fails, n, r;
end $scenario$;
