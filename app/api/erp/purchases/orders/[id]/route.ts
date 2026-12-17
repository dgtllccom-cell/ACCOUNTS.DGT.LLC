import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError, handleApiError } from "@/lib/api/response";
import { purchaseOrderUpdateSchema, uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope, authorizeApiScopeEither } from "@/lib/api/scope-middleware";
import { createApiSupabaseClient, requireSupabaseData, writeAuditLog } from "@/lib/api/supabase";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { revertOrderBookingTransfer, revertAllOrderPayments } from "@/lib/services/purchase-payment-reversal";
import { editPurchaseBooking } from "@/lib/services/purchase-booking-edit";
import { revalidatePath } from "next/cache";
import { getDbUrl, withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { trustedTranslationMap } from "@/lib/i18n/localize-records";

const paramsSchema = z.object({
  id: uuidSchema
});

function parseJsonObject(value: unknown): Record<string, any> {
  if (typeof value === "string") {
    try { return parseJsonObject(JSON.parse(value)); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);

    const row = getDbUrl()
      ? await withReadPg(async (sql) => {
          const rows = await sql`
            select
              po.id,
              po.purchase_order_no,
              po.purchase_contract_no,
              po.country_id,
              po.country_branch_id,
              po.city_branch_id,
              po.dest_country_id,
              po.dest_country_branch_id,
              po.dest_city_branch_id,
              po.supplier_company_id,
              to_jsonb(comp.*) as companies,
              c.name as country_name,
              c.iso2 as country_iso2,
              cb.name as main_branch_name,
              cb.code as main_branch_code,
              cyb.name as city_branch_name,
              cyb.city_name as branch_city_name,
              cyb.code as city_branch_code,
              po.currency_code,
              po.payment_currency,
              po.exchange_rate,
              po.order_total,
              po.advance_paid,
              po.remaining_paid,
              po.credit_amount,
              po.remaining_due,
              po.payment_status,
              po.ledger_posting_status,
              po.form_data,
              po.created_at,
              to_char(po.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as updated_at
            from purchase_orders po
            left join companies comp on comp.id = po.supplier_company_id
            left join countries c on c.id = po.country_id
            left join country_branches cb on cb.id = po.country_branch_id
            left join city_branches cyb on cyb.id = po.city_branch_id
            where po.id = ${params.id}::uuid
              and po.deleted_at is null
            limit 1
          `;
          return rows[0] ?? null;
        })
      : await requireSupabaseData(
          (async () => {
            const supabase = await createApiSupabaseClient();
            return supabase
              .from("purchase_orders")
              .select(
                "id, purchase_order_no, purchase_contract_no, country_id, country_branch_id, city_branch_id, dest_country_id, dest_country_branch_id, dest_city_branch_id, supplier_company_id, companies(name), currency_code, payment_currency, exchange_rate, order_total, advance_paid, remaining_paid, credit_amount, remaining_due, payment_status, ledger_posting_status, form_data, created_at, updated_at"
              )
              .eq("id", params.id)
              .is("deleted_at", null)
              .maybeSingle();
          })()
        );

    // Dual-scope: a Country Purchase is visible to its source (purchasing) branch OR its
    // destination (receiving) branch — see lib/api/scope-middleware.ts authorizeApiScopeEither.
    authorizeApiScopeEither(session, {
      resource: "purchases",
      action: "read",
      source: {
        countryId: (row as any)?.country_id ?? null,
        countryBranchId: (row as any)?.country_branch_id ?? null,
        cityBranchId: (row as any)?.city_branch_id ?? null
      },
      destination: {
        countryId: (row as any)?.dest_country_id ?? null,
        countryBranchId: (row as any)?.dest_country_branch_id ?? null,
        cityBranchId: (row as any)?.dest_city_branch_id ?? null
      }
    });

    const normalizedFormData = row && typeof row === "object"
      ? parseJsonObject((row as any).form_data)
      : null;

    let translationRows: any[] = [];
    let roznamchaDetails: Record<string, any> | null = null;
    let actionHistory: any[] = [];
    let accountDetails: { purchaseAccount: Record<string, any> | null; salesAccount: Record<string, any> | null } = {
      purchaseAccount: null,
      salesAccount: null,
    };

    if (getDbUrl() && row) {
      const enriched = await withReadPg(async (sql) => {
        const formObj = parseJsonObject(normalizedFormData?.form);
        const purchaseAcctId = typeof formObj.purchaseAccountId === "string" && /^[0-9a-f-]{36}$/i.test(formObj.purchaseAccountId) ? formObj.purchaseAccountId : null;
        const salesAcctId = typeof formObj.salesAccountId === "string" && /^[0-9a-f-]{36}$/i.test(formObj.salesAccountId) ? formObj.salesAccountId : null;
        const acctIds = [purchaseAcctId, salesAcctId].filter(Boolean) as string[];
        const acctCodes = [formObj.purchaseAccountNo, formObj.salesAccountNo].filter((v) => typeof v === "string" && v.trim()).map((v) => String(v).trim());

        // One parallel batch (speed on phones / remote DB): the Roznamcha lines are read with the entry,
        // not in a second round trip after it.
        const [tRows, rozRows, auditRows, eaRows, rozLineRows] = await Promise.all([
          sql`
            select field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source::text as source, corrected_by, original_language_code
            from record_translations
            where record_table = 'purchase_orders'
              and record_id = ${params.id}::uuid
              and deleted_at is null
          `.catch(() => []),
          sql`
            select re.id, re.journal_no, re.voucher_no, re.super_admin_serial_number, re.country_transaction_serial_number, re.branch_transaction_serial_number,
                   re.entry_date, re.posted_at, re.created_at, re.created_by, p.full_name as created_by_name
            from roznamcha_entries re
            left join profiles p on p.id = re.created_by
            where re.source_transaction_id = ${params.id}::uuid
              and re.deleted_at is null
            order by re.posted_at desc nulls last, re.created_at desc
            limit 1
          `.catch(() => []),
          sql`
            select al.id, al.action, al.actor_id, al.created_at, p.full_name as actor_name
            from audit_logs al
            left join profiles p on p.id = al.actor_id
            where al.entity_id = ${params.id}::uuid
            order by al.created_at desc
            limit 20
          `.catch(() => []),
          (acctIds.length > 0 || acctCodes.length > 0)
            ? sql`
                select to_jsonb(ea.*) as acct, to_jsonb(comp.*) as comp
                from enterprise_accounts ea
                left join companies comp on comp.id = (ea.metadata->>'companyId')::uuid
                where ea.deleted_at is null
                  and (
                    (${acctIds.length} > 0 and ea.id = any(${acctIds}::uuid[]))
                    or (${acctCodes.length} > 0 and ea.code = any(${acctCodes}::text[]))
                  )
                limit 10
              `.catch(async () => {
                return sql`
                  select to_jsonb(ea.*) as acct
                  from enterprise_accounts ea
                  where ea.deleted_at is null
                    and (
                      (${acctIds.length} > 0 and ea.id = any(${acctIds}::uuid[]))
                      or (${acctCodes.length} > 0 and ea.code = any(${acctCodes}::text[]))
                    )
                  limit 10
                `.catch(() => []);
              })
            : Promise.resolve([]),
          sql`
            select payment_entry_type, ledger_id, debit, credit, entry_serial_number, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number
            from roznamcha_lines
            where roznamcha_entry_id = (
              select re.id from roznamcha_entries re
              where re.source_transaction_id = ${params.id}::uuid and re.deleted_at is null
              order by re.posted_at desc nulls last, re.created_at desc
              limit 1
            )
          `.catch(() => []),
        ]);

        const rozLines: any[] = rozRows[0]?.id ? rozLineRows : [];

        return { tRows, rozRows, rozLines, auditRows, eaRows, formObj };
      });

      if (enriched) {
        translationRows = enriched.tRows;
        const rozEntry = enriched.rozRows[0];
        const drLine = enriched.rozLines.find((l: any) => String(l.payment_entry_type || "").toLowerCase() === "debit" || Number(l.debit || 0) > 0);
        const crLine = enriched.rozLines.find((l: any) => String(l.payment_entry_type || "").toLowerCase() === "credit" || Number(l.credit || 0) > 0);
        const wf = parseJsonObject(normalizedFormData?.workflow);
        const transferAudit = parseJsonObject(enriched.formObj?.transferAudit);

        if (rozEntry || wf.transferStatus === "transferred") {
          const postedAt = rozEntry?.posted_at || wf.posting?.postedAt || wf.transferredAt || transferAudit.transferDate || null;
          roznamchaDetails = {
            entryId: rozEntry?.id || enriched.formObj?.roznamchaEntryId || null,
            journalNo: rozEntry?.journal_no || null,
            voucherNo: rozEntry?.voucher_no || null,
            superAdminSerialNo: rozEntry?.super_admin_serial_number || wf.superAdminSerialNo || wf.roznamchaSerialNo || null,
            countrySerialNo: rozEntry?.country_transaction_serial_number || wf.countrySerialNo || null,
            branchSerialNo: rozEntry?.branch_transaction_serial_number || wf.branchSerialNo || null,
            drRoznamchaNo: drLine?.entry_serial_number || drLine?.super_admin_serial_number || rozEntry?.super_admin_serial_number || null,
            crRoznamchaNo: crLine?.entry_serial_number || crLine?.super_admin_serial_number || rozEntry?.super_admin_serial_number || null,
            drSerialNo: drLine?.super_admin_serial_number || null,
            crSerialNo: crLine?.super_admin_serial_number || null,
            transferAt: postedAt ? new Date(postedAt).toISOString() : null,
            transferredBy: rozEntry?.created_by_name || wf.posting?.postedBy?.name || transferAudit.userName || wf.transferredBy || null,
          };
        }

        actionHistory = [...(enriched.auditRows || [])].reverse().map((a: any) => ({
          id: a.id,
          action: a.action,
          actorId: a.actor_id,
          actorName: a.actor_name || null,
          createdAt: a.created_at ? new Date(a.created_at).toISOString() : null,
        }));

        const findAccountRow = (id: string | undefined, code: string | undefined) => {
          const found = (enriched.eaRows || []).find((entry: any) => {
            const ea = entry?.acct || {};
            return (id && ea.id === id) || (code && ea.code === code);
          });
          if (!found) return null;
          const ea = found.acct || {};
          const meta = parseJsonObject(ea.metadata);
          const comp = found.comp || {};
          return {
            id: ea.id || null,
            code: ea.code || "",
            name: ea.name || "",
            currency: ea.currency || "",
            kind: ea.kind || "",
            companyName: comp.name || ea.company_name || meta.companyName || meta.company_name || "",
            address: comp.address || ea.address || meta.address || meta.companyAddress || "",
            phone: comp.phone || ea.phone || ea.mobile || meta.phone || meta.mobile || meta.whatsapp || "",
            fax: comp.fax || ea.fax || meta.fax || "",
          };
        };

        accountDetails = {
          purchaseAccount: findAccountRow(enriched.formObj?.purchaseAccountId, enriched.formObj?.purchaseAccountNo),
          salesAccount: findAccountRow(enriched.formObj?.salesAccountId, enriched.formObj?.salesAccountNo),
        };
      }
    } else {
      const adminSupabase = createSupabaseAdminClient() as any;
      const { data } = await adminSupabase
        .from("record_translations")
        .select("field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source, corrected_by, original_language_code")
        .eq("record_table", "purchase_orders")
        .eq("record_id", params.id)
        .is("deleted_at", null);
      translationRows = data || [];
    }

    const translations = Object.fromEntries((translationRows || []).map((translation: any) => [
      translation.field_name,
      // approved languages only (central trust rule) — a missing language shows the saved text
      trustedTranslationMap("purchase_orders", translation.field_name, translation.original_text, translation)
    ]));

    const normalizedRow = row && typeof row === "object" ? {
      ...(row as any),
      form_data: normalizedFormData && typeof normalizedFormData === "object"
        ? {
            ...normalizedFormData,
            translations: (normalizedFormData as any).translations ?? translations,
            translationStatus: (normalizedFormData as any).translationStatus ?? null
          }
        : normalizedFormData,
      companies: (row as any).companies ?? null,
      roznamchaDetails,
      actionHistory,
      accountDetails,
      translations
    } : row;

    return apiOk({ order: { ...(normalizedRow as any), translations } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);
    const body = purchaseOrderUpdateSchema.parse(await request.json());

    const result = await editPurchaseBooking({ session, orderId: params.id, body,
      ipAddress: request.headers.get("x-forwarded-for") });
    revalidatePath("/dashboard/purchase", "layout");
    revalidatePath("/dashboard/reports", "layout");
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

async function getLedgerIdByCode(supabase: any, code: string, input?: any) {
  const lookup = String(code || "").trim();
  if (!lookup) return null;

  const expectedScope = input?.cityBranchId ? "city_branch" : input?.countryBranchId ? "main_branch" : "super_admin";

  let ledgerQuery = supabase
    .from("ledgers")
    .select("id")
    .eq("code", lookup)
    .is("deleted_at", null)
    .eq("scope", expectedScope);
  if (input?.cityBranchId) ledgerQuery = ledgerQuery.eq("city_branch_id", input.cityBranchId);
  else if (input?.countryBranchId) ledgerQuery = ledgerQuery.eq("country_branch_id", input.countryBranchId);
  else if (input?.countryId) ledgerQuery = ledgerQuery.eq("country_id", input.countryId);

  const { data, error } = await ledgerQuery.maybeSingle();
  if (!error && data?.id) return data.id;

  const accountQuery = supabase
    .from("enterprise_accounts")
    .select("id, code, account_number, manual_reference_number, customer_number, name")
    .or(`code.eq."${lookup}",account_number.eq."${lookup}",manual_reference_number.eq."${lookup}",customer_number.eq."${lookup}"`)
    .is("deleted_at", null)
    .limit(1);

  const { data: accountList } = await accountQuery;
  const account = accountList?.[0];

  if (account?.id) {
    let ledgerByAccountQuery = supabase
      .from("ledgers")
      .select("id")
      .eq("enterprise_account_id", account.id)
      .eq("scope", expectedScope)
      .is("deleted_at", null);
      
    if (input?.cityBranchId) ledgerByAccountQuery = ledgerByAccountQuery.eq("city_branch_id", input.cityBranchId);
    else if (input?.countryBranchId) ledgerByAccountQuery = ledgerByAccountQuery.eq("country_branch_id", input.countryBranchId);
    else if (input?.countryId) ledgerByAccountQuery = ledgerByAccountQuery.eq("country_id", input.countryId);

    const { data: ledgerByAccount } = await ledgerByAccountQuery.maybeSingle();
    if (ledgerByAccount?.id) return ledgerByAccount.id;

    const { data: newLedger } = await supabase
      .from("ledgers")
      .insert({
        scope: expectedScope,
        country_id: input?.countryId || null,
        country_branch_id: input?.countryBranchId || null,
        city_branch_id: input?.cityBranchId || null,
        enterprise_account_id: account.id,
        code: account.code || lookup,
        name: account.name || `${lookup} Account`,
        currency: input?.currencyCode || "USD",
        opening_balance: 0,
        current_balance: 0,
        debit_total: 0,
        credit_total: 0,
        normal_balance: input?.kind === "liability" ? "credit" : "debit",
        is_active: true,
        created_by: input?.userId
      })
      .select("id")
      .single();
    if (newLedger?.id) return newLedger.id;
  }

  const accountCodes = account ? [account.code, account.account_number, account.manual_reference_number, account.customer_number].filter(Boolean) : [];
  if (accountCodes.length) {
    let ledgerByCodeQuery = supabase
      .from("ledgers")
      .select("id")
      .in("code", accountCodes)
      .is("deleted_at", null)
      .eq("scope", expectedScope)
      .limit(1);
    if (input?.cityBranchId) ledgerByCodeQuery = ledgerByCodeQuery.eq("city_branch_id", input.cityBranchId);
    else if (input?.countryBranchId) ledgerByCodeQuery = ledgerByCodeQuery.eq("country_branch_id", input.countryBranchId);
    else if (input?.countryId) ledgerByCodeQuery = ledgerByCodeQuery.eq("country_id", input.countryId);

    const { data: ledgerByCode } = await ledgerByCodeQuery.maybeSingle();
    if (ledgerByCode?.id) return ledgerByCode.id;
  }

  // If we reach here, neither Account nor Ledger exists. Auto-create both as a fallback.
  if (input?.userId) {
    try {
      const scope = input.cityBranchId ? "city_branch" : input.countryBranchId ? "main_branch" : "super_admin";
      let branchCode = "BRANCH";
      let branchPrefix = "BR";
      let countryPrefix = "CT";

      if (input.cityBranchId) {
        const { data: cb } = await supabase.from("city_branches").select("code, city_name").eq("id", input.cityBranchId).maybeSingle();
        if (cb) {
          branchCode = cb.code || cb.city_name || "CITY";
          branchPrefix = cb.city_name || cb.code || "CITY";
        }
      } else if (input.countryBranchId) {
        const { data: cb } = await supabase.from("country_branches").select("code, name").eq("id", input.countryBranchId).maybeSingle();
        if (cb) {
          branchCode = cb.code || cb.name || "MAIN";
          branchPrefix = "MAIN";
        }
      }

      if (input.countryId) {
        const { data: c } = await supabase.from("countries").select("name, iso2").eq("id", input.countryId).maybeSingle();
        if (c) {
          countryPrefix = c.name?.toLowerCase().includes("united arab emirates") ? "UAE" : (c.iso2 || "CT");
        }
      }

      const { count: totalCount } = await supabase.from("enterprise_accounts").select("id", { count: "exact", head: true });
      let branchQuery = supabase.from("enterprise_accounts").select("id", { count: "exact", head: true }).eq("scope", scope).is("deleted_at", null);
      if (input.countryId) branchQuery = branchQuery.eq("country_id", input.countryId);
      if (input.countryBranchId) branchQuery = branchQuery.eq("country_branch_id", input.countryBranchId);
      if (input.cityBranchId) branchQuery = branchQuery.eq("city_branch_id", input.cityBranchId);
      const { count: branchCount } = await branchQuery;

      let countryQuery = supabase.from("enterprise_accounts").select("id", { count: "exact", head: true }).is("deleted_at", null);
      if (input.countryId) countryQuery = countryQuery.eq("country_id", input.countryId);
      const { count: countryCount } = await countryQuery;

      const accountSerialNumber = Number(totalCount ?? 0) + 1;
      const branchAccountSequence = Number(branchCount ?? 0) + 1;
      const countrySerialNumber = `${countryPrefix.toUpperCase()}-${String(Number(countryCount ?? 0) + 1).padStart(6, "0")}`;
      const branchSerialNumber = `${countryPrefix.toUpperCase()}-${branchPrefix.slice(0, 3).toUpperCase()}-${String(branchAccountSequence).padStart(6, "0")}`;

      const { data: newAcc, error: accErr } = await supabase
        .from("enterprise_accounts")
        .insert({
          scope,
          country_id: input.countryId || null,
          country_branch_id: input.countryBranchId || null,
          city_branch_id: input.cityBranchId || null,
          code: lookup,
          account_number: `${lookup}-${Date.now().toString().slice(-6)}`,
          customer_number: `CUST-${lookup}-${Date.now().toString().slice(-6)}`,
          account_serial_number: accountSerialNumber,
          country_serial_number: countrySerialNumber,
          branch_serial_number: branchSerialNumber,
          branch_code: branchCode.slice(0, 6).toUpperCase(),
          branch_account_sequence: branchAccountSequence,
          name: input.name || `${lookup} Fallback Account`,
          kind: input.kind || "liability",
          currency: input?.currencyCode || "USD",
          status: "active",
          is_control_account: false,
          opening_balance: 0,
          current_balance: 0,
          creation_date: new Date().toISOString(),
          created_by: input.userId
        })
        .select("id, code, name")
        .single();

      if (accErr) {
        console.error("Failed creating fallback acc", accErr);
      }

      if (newAcc?.id) {
        const { data: newLedg } = await supabase
          .from("ledgers")
          .insert({
            scope,
            country_id: input.countryId || null,
            country_branch_id: input.countryBranchId || null,
            city_branch_id: input.cityBranchId || null,
            enterprise_account_id: newAcc.id,
            code: newAcc.code,
            name: newAcc.name,
            currency: input?.currencyCode || "USD",
            opening_balance: 0,
            current_balance: 0,
            debit_total: 0,
            credit_total: 0,
            normal_balance: input.kind === "liability" ? "credit" : "debit",
            is_active: true,
            created_by: input.userId
          })
          .select("id")
          .single();
        if (newLedg?.id) return newLedg.id;
      }
    } catch (e) {
      console.error("Auto-create fallback account failed", e);
    }
  }

  return null;
}

async function resolveOrCreateCashLedger(
  supabase: any,
  input: {
    cashAccountCode?: string;
    currencyCode: string;
    countryId: string | null;
    countryBranchId: string | null;
    cityBranchId: string | null;
    userId: string;
  }
) {
  const code = (input.cashAccountCode || "CASH-001").trim();
  
  // 1. Try to find ledger by code
  const ledgerId = await getLedgerIdByCode(supabase, code);
  if (ledgerId) return ledgerId;

  // 2. Try to find any active ledger containing "cash" (case insensitive)
  const { data: cashL } = await supabase
    .from("ledgers")
    .select("id")
    .ilike("name", "%cash%")
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  if (cashL?.id) return cashL.id;

  // 3. Try to find any active ledger containing "bank" (case insensitive)
  const { data: bankL } = await supabase
    .from("ledgers")
    .select("id")
    .ilike("name", "%bank%")
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  if (bankL?.id) return bankL.id;

  // 4. Create standard fallback Cash Account and Ledger
  const scope = input.cityBranchId 
    ? "city_branch" 
    : input.countryBranchId 
      ? "main_branch" 
      : "super_admin";

  const { data: existingAccount } = await supabase
    .from("enterprise_accounts")
    .select("id")
    .eq("code", "CASH-001")
    .is("deleted_at", null)
    .maybeSingle();

  let accountId = existingAccount?.id;

  if (!accountId) {
    // Generate serials and codes
    let branchCode = "BRANCH";
    let branchPrefix = "BR";
    let countryPrefix = "CT";

    if (input.cityBranchId) {
      const { data: cb } = await supabase
        .from("city_branches")
        .select("code, city_name")
        .eq("id", input.cityBranchId)
        .maybeSingle();
      if (cb) {
        branchCode = cb.code || cb.city_name || "CITY";
        branchPrefix = cb.city_name || cb.code || "CITY";
      }
    } else if (input.countryBranchId) {
      const { data: cb } = await supabase
        .from("country_branches")
        .select("code, name")
        .eq("id", input.countryBranchId)
        .maybeSingle();
      if (cb) {
        branchCode = cb.code || cb.name || "MAIN";
        branchPrefix = "MAIN";
      }
    }

    if (input.countryId) {
      const { data: c } = await supabase
        .from("countries")
        .select("name, iso2")
        .eq("id", input.countryId)
        .maybeSingle();
      if (c) {
        countryPrefix = c.name?.toLowerCase().includes("united arab emirates") ? "UAE" : (c.iso2 || "CT");
      }
    }

    // Count total enterprise accounts
    const { count: totalCount } = await supabase
      .from("enterprise_accounts")
      .select("id", { count: "exact", head: true });

    // Count branch-specific enterprise accounts
    let branchQuery = supabase
      .from("enterprise_accounts")
      .select("id", { count: "exact", head: true })
      .eq("scope", scope)
      .is("deleted_at", null);
    if (input.countryId) branchQuery = branchQuery.eq("country_id", input.countryId);
    if (input.countryBranchId) branchQuery = branchQuery.eq("country_branch_id", input.countryBranchId);
    if (input.cityBranchId) branchQuery = branchQuery.eq("city_branch_id", input.cityBranchId);
    const { count: branchCount } = await branchQuery;

    // Count country-specific enterprise accounts
    let countryQuery = supabase
      .from("enterprise_accounts")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null);
    if (input.countryId) countryQuery = countryQuery.eq("country_id", input.countryId);
    const { count: countryCount } = await countryQuery;

    const accountSerialNumber = Number(totalCount ?? 0) + 1;
    const branchAccountSequence = Number(branchCount ?? 0) + 1;
    const countrySerialNumber = `${countryPrefix.toUpperCase()}-${String(Number(countryCount ?? 0) + 1).padStart(6, "0")}`;
    const branchSerialNumber = `${countryPrefix.toUpperCase()}-${branchPrefix.slice(0, 3).toUpperCase()}-${String(branchAccountSequence).padStart(6, "0")}`;

    const { data: newAccount, error: accError } = await supabase
      .from("enterprise_accounts")
      .insert({
        scope,
        country_id: input.countryId,
        country_branch_id: input.countryBranchId,
        city_branch_id: input.cityBranchId,
        code: "CASH-001",
        account_number: "CASH-001",
        customer_number: "CUST-CASH-001",
        account_serial_number: accountSerialNumber,
        country_serial_number: countrySerialNumber,
        branch_serial_number: branchSerialNumber,
        branch_code: branchCode.slice(0, 6).toUpperCase(),
        branch_account_sequence: branchAccountSequence,
        name: "General Cash Account",
        kind: "asset",
        currency: input.currencyCode || "USD",
        status: "active",
        is_control_account: false,
        opening_balance: 0,
        current_balance: 0,
        creation_date: new Date().toISOString(),
        created_by: input.userId
      })
      .select("id")
      .single();

    if (accError) {
      console.error("Failed to create fallback cash enterprise account:", accError);
      throw new Error(`Failed to create fallback cash account: ${accError.message}`);
    }
    accountId = newAccount.id;
  }

  // Create the ledger record bound to this enterprise account
  const { data: newLedger, error: ledgerError } = await supabase
    .from("ledgers")
    .insert({
      scope,
      country_id: input.countryId,
      country_branch_id: input.countryBranchId,
      city_branch_id: input.cityBranchId,
      enterprise_account_id: accountId,
      code: "CASH-001",
      name: "General Cash Account",
      currency: input.currencyCode || "USD",
      opening_balance: 0,
      current_balance: 0,
      debit_total: 0,
      credit_total: 0,
      normal_balance: "debit",
      is_active: true,
      created_by: input.userId
    })
    .select("id")
    .single();

  if (ledgerError) {
    console.error("Failed to create fallback cash ledger:", ledgerError);
    throw new Error(`Failed to create fallback cash ledger: ${ledgerError.message}`);
  }

  return newLedger.id;
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);

    const supabase = (await createApiSupabaseClient()) as any;
    // Direct-Postgres first: the Supabase client's reads are RLS-gated on auth.uid(), which is
    // always NULL under the temp-session bootstrap login, so this SELECT can silently return no
    // row even for an order that genuinely exists (same class of bug already worked around
    // elsewhere in this codebase, e.g. app/api/erp/roznamcha/route.ts).
    const row = getDbUrl()
      ? await withLocalPg(async (sql) => {
          const rows = await sql`
            select id, purchase_order_no, country_id, country_branch_id, city_branch_id, ledger_posting_status, payment_status, form_data
            from purchase_orders
            where id = ${params.id}::uuid and deleted_at is null
            limit 1
          `;
          return rows[0] ?? null;
        })
      : await requireSupabaseData(
          supabase
            .from("purchase_orders")
            .select("id, purchase_order_no, country_id, country_branch_id, city_branch_id, ledger_posting_status, payment_status, form_data")
            .eq("id", params.id)
            .is("deleted_at", null)
            .maybeSingle()
        );

    if (!row) {
      return apiError("NOT_FOUND", "Purchase order not found.", 404);
    }

    // Explicitly require super_admin or country_admin for deletion
    if (!session.isSuperAdmin && !session.roles?.includes("super_admin") && !session.roles?.includes("country_admin")) {
      throw new Error("Unauthorized: Only Super Admin or Country Admin can delete purchase bookings.");
    }

    authorizeApiScope(session, {
      resource: "purchases",
      action: "delete",
      countryId: (row as any)?.country_id ?? null,
      countryBranchId: (row as any)?.country_branch_id ?? null,
      cityBranchId: (row as any)?.city_branch_id ?? null
    });

    const rawForm = (row as any).form_data;
    const formData = typeof rawForm === "string" ? JSON.parse(rawForm) : rawForm;
    if (formData?.workflow?.lastBookingAdjustment) {
      return apiError("BOOKING_CORRECTION_REQUIRED", "A booking with journal adjustments requires a controlled cancellation.", 409);
    }

    const adminSupabase = createSupabaseAdminClient() as any;

    // 1. Revert the booking transfer Roznamcha entry if it exists
    const poNo = (row as any).purchase_order_no;
    if (poNo) {
      const { data: existingRoz } = await supabase
        .from("roznamcha_entries")
        .select("id")
        .eq("journal_no", poNo)
        .is("deleted_at", null)
        .maybeSingle();

      if (existingRoz) {
        const { data: lines } = await supabase
          .from("roznamcha_lines")
          .select("ledger_id, enterprise_account_id, debit, credit")
          .eq("roznamcha_entry_id", existingRoz.id);

        if (lines && lines.length > 0) {
          for (const line of lines) {
            const { data: ledger } = await adminSupabase
              .from("ledgers")
              .select("debit_total, credit_total, current_balance")
              .eq("id", line.ledger_id)
              .maybeSingle();
            if (ledger) {
              await adminSupabase
                .from("ledgers")
                .update({
                  debit_total: Number(ledger.debit_total || 0) - Number(line.debit || 0),
                  credit_total: Number(ledger.credit_total || 0) - Number(line.credit || 0),
                  current_balance: Number(ledger.current_balance || 0) - Number(line.debit || 0) + Number(line.credit || 0),
                  updated_at: new Date().toISOString()
                })
                .eq("id", line.ledger_id);
            }

            if (line.enterprise_account_id) {
              const { data: entAcc } = await adminSupabase
                .from("enterprise_accounts")
                .select("current_balance")
                .eq("id", line.enterprise_account_id)
                .maybeSingle();
              if (entAcc) {
                await adminSupabase
                  .from("enterprise_accounts")
                  .update({
                    current_balance: Number(entAcc.current_balance || 0) - Number(line.debit || 0) + Number(line.credit || 0),
                    updated_at: new Date().toISOString()
                  })
                  .eq("id", line.enterprise_account_id);
              }
            }
          }
        }

        // Hard delete the booking transfer Roznamcha entry so it is completely removed
        await adminSupabase
          .from("roznamcha_entries")
          .delete()
          .eq("id", existingRoz.id);
      }
    }

    // 2. Revert ALL payments and their ledger/roznamcha entries
    await revertAllOrderPayments(params.id, supabase, adminSupabase);

    // Soft delete ALL remaining purchase order payments associated with this PO
    await requireSupabaseData(
      supabase
        .from("purchase_order_payments")
        .update({ 
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("purchase_order_id", params.id)
    );

    // Soft delete associated loading records
    await requireSupabaseData(
      supabase
        .from("purchase_loading_records")
        .update({ 
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("purchase_order_id", params.id)
    );

    // Soft delete the purchase order
    const deleted = await requireSupabaseData(
      supabase
        .from("purchase_orders")
        .update({ 
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", params.id)
        .select("id")
        .single()
    );

    await writeAuditLog({
      action: "delete",
      entityTable: "purchase_orders",
      entityId: params.id,
      before: row,
      after: { deleted_at: new Date().toISOString() },
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ success: true, deletedId: params.id });
  } catch (error) {
    return handleApiError(error);
  }
}
