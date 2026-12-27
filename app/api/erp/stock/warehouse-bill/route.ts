/* eslint-disable @typescript-eslint/no-explicit-any -- DB rows from postgres.js are untyped */
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { assertRoznamchaCityBranch } from "@/lib/api/roznamcha-branch-guard";
import { roznamchaPostingSchema } from "@/lib/api/erp-validation";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { withKeyedLock } from "@/lib/db/keyed-lock";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { postRoznamchaWithErpSession } from "@/app/api/erp/roznamcha/posting";
import { loadScopedWarehouseHeader } from "@/lib/services/warehouse-charges-server";
import {
  listWarehousesForBill,
  loadLedgerForBill,
  loadWarehouseBillMovements,
  loadWarehouseBills,
  loadWarehouseOwnLedger,
} from "@/lib/services/warehouse-bill-server";
import {
  buildWarehouseBillRoznamchaPayload,
  calculateWarehouseBill,
  decideWarehouseBillPosting,
  formatWarehouseBillNo,
  isIsoDate,
  WAREHOUSE_BILL_SOURCE_MODULE,
  WAREHOUSE_BILL_SOURCE_TYPE,
} from "@/lib/stock/warehouse-bill";

const isoDate = z.string().refine(isIsoDate, "Invalid date");

const getSchema = z.object({
  warehouseId: z.string().uuid().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  billId: z.string().uuid().optional(),
});

const postSchema = z.object({
  warehouseId: z.string().uuid(),
  periodType: z.enum(["monthly", "ten_days"]),
  dateFrom: isoDate,
  dateTo: isoDate,
  billDate: isoDate,
  basis: z.enum(["piece", "cbm"]),
  rate: z.coerce.number().min(0).max(1e9),
  includeHandling: z.boolean().default(false),
  handlingInRate: z.coerce.number().min(0).max(1e9).default(0),
  handlingOutRate: z.coerce.number().min(0).max(1e9).default(0),
  includeStock: z.boolean().default(true),
  kind: z.enum(["cold", "dry"]),
  chamber: z.string().trim().max(120).optional().default(""),
  temperature: z.string().trim().max(120).optional().default(""),
  humidity: z.string().trim().max(120).optional().default(""),
  storeBay: z.string().trim().max(120).optional().default(""),
  insuranceNote: z.string().trim().max(240).optional().default(""),
  cbmOverrides: z.record(z.string().uuid(), z.coerce.number().min(0).max(1000)).optional().default({}),
  debitLedgerId: z.string().uuid(),
}).refine((b) => b.dateTo >= b.dateFrom, { message: "whb.err_date_range", path: ["dateTo"] });

function scopeOf(warehouse: any) {
  return { countryId: warehouse.country_id ?? null, countryBranchId: warehouse.country_branch_id ?? null, cityBranchId: warehouse.city_branch_id ?? null };
}

/** GET: warehouses (no warehouseId) · or the bill data of one warehouse: header, own ledger, lots + movements, bills paid / due. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    // Bill rows carry business data only (names, numbers, amounts); labels are translated on the client.
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const q = getSchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    const data = await withLocalPg(async (sql) => {
      if (!q.warehouseId) return { warehouses: await listWarehousesForBill(sql, session) };
      const warehouse = await loadScopedWarehouseHeader(sql, session, q.warehouseId);
      if (!warehouse) return null;
      authorizeApiScope(session, { resource: "warehouses", action: "read", ...scopeOf(warehouse) });
      const ownLedger = await loadWarehouseOwnLedger(sql, warehouse.account_id ?? null, warehouse.country_id ?? null);
      const dateTo = q.dateTo ?? new Date().toISOString().slice(0, 10);
      const { lots, movements } = await loadWarehouseBillMovements(sql, session, q.warehouseId, dateTo);
      const { bills, tableMissing } = await loadWarehouseBills(sql, session, q.warehouseId, warehouse.account_id ?? null);
      let saved: any = null;
      if (q.billId && !tableMissing) {
        const [row] = await sql`SELECT b.*, to_char(b.date_from,'YYYY-MM-DD') AS d_from, to_char(b.date_to,'YYYY-MM-DD') AS d_to,
                                       to_char(b.bill_date,'YYYY-MM-DD') AS d_bill
                                FROM public.warehouse_bills b WHERE b.id = ${q.billId}::uuid AND b.warehouse_id = ${q.warehouseId}::uuid LIMIT 1`;
        saved = row ?? null;
      }
      return {
        warehouse: {
          id: warehouse.warehouse_id, name: warehouse.warehouse_name, accountNo: warehouse.account_no, accountName: warehouse.account_name,
          accountId: warehouse.account_id, type: warehouse.warehouse_type, address: warehouse.full_address, companyName: warehouse.company_name,
          companyLogo: warehouse.company_logo, country: warehouse.country_name, branch: warehouse.city_branch_name || warehouse.main_branch_name,
          currency: warehouse.country_currency || "AED", ...scopeOf(warehouse),
        },
        ownLedger, lots, movements, bills, tableMissing, saved,
      };
    });
    if (!data) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);
    return apiOk({ ...data, lang });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST: Make bill → save ONE bill and post ONE Business Roznamcha entry ("Warehouse Invoice"):
 *   DR = the account chosen on the bill, CR = the warehouse own account, amount = bill total (recomputed here, never trusted from the client).
 * Exactly once: one bill per warehouse + period (unique), the bill id is the entry's source id (unique source index), and the
 * whole check → save → post → link sequence runs under one advisory lock.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = postSchema.parse(await request.json());
    if (!session.isSuperAdmin && !session.canViewFinancials) {
      return apiError("FORBIDDEN", "This login has no access to financial postings.", 403);
    }
    const result = await withKeyedLock("warehouse-bill:make", () => makeBill(session, body), {
      busyMessage: "Another warehouse bill is being made right now. Please wait a moment and try again.",
    });
    return apiOk(result);
  } catch (error) {
    if (error instanceof Error && error.message === "ZERO_AMOUNT") return apiError("ZERO_AMOUNT", "The bill amount must be greater than zero.", 422);
    if (error instanceof Error && error.message === "SAME_ACCOUNT") return apiError("SAME_ACCOUNT", "The DR account must be different from the warehouse own account.", 422);
    return handleApiError(error);
  }
}

async function makeBill(session: Awaited<ReturnType<typeof requireErpSession>>, body: z.infer<typeof postSchema>) {
  const prepared = await withLocalPg(async (sql) => {
    const warehouse = await loadScopedWarehouseHeader(sql, session, body.warehouseId);
    if (!warehouse) throw new ApiClientError("Warehouse not found or access denied", { status: 404, code: "NOT_FOUND" });
    const scope = scopeOf(warehouse);
    authorizeApiScope(session, { resource: "warehouses", action: "update", ...scope });
    authorizeApiScope(session, { resource: "roznamcha", action: "post", ...scope });
    await assertRoznamchaCityBranch(session, scope.cityBranchId);

    const creditLedger = await loadWarehouseOwnLedger(sql, warehouse.account_id ?? null, warehouse.country_id ?? null);
    if (!creditLedger) throw new ApiClientError("This warehouse has no linked account with an active ledger. Link the warehouse to its account first.", { status: 422, code: "NO_WAREHOUSE_ACCOUNT" });
    const debitLedger = await loadLedgerForBill(sql, body.debitLedgerId);
    if (!debitLedger) throw new ApiClientError("The DR account was not found or is inactive.", { status: 422, code: "NO_DEBIT_ACCOUNT" });
    if (debitLedger.id === creditLedger.id) throw new ApiClientError("The DR account must be different from the warehouse own account.", { status: 422, code: "SAME_ACCOUNT" });

    let existing: any = null;
    try {
      [existing] = await sql`SELECT id::text AS id, bill_no, roznamcha_entry_id::text AS roznamcha_entry_id, total_amount
                             FROM public.warehouse_bills WHERE warehouse_id = ${body.warehouseId}::uuid
                               AND date_from = ${body.dateFrom}::date AND date_to = ${body.dateTo}::date LIMIT 1`;
    } catch (e: any) {
      if (e?.code === "42P01") throw new ApiClientError("The warehouse bill table is not installed yet (migration 20261296_warehouse_bills).", { status: 503, code: "MIGRATION_PENDING" });
      throw e;
    }

    const { lots, movements } = await loadWarehouseBillMovements(sql, session, body.warehouseId, body.dateTo);
    const calc = calculateWarehouseBill(lots, movements, { ...body, cbmOverrides: body.cbmOverrides });
    if (body.basis === "cbm" && calc.lotsMissingCbm.length) {
      throw new ApiClientError("Type the CBM per unit for every lot before making a CBM bill.", { status: 422, code: "CBM_MISSING", details: calc.lotsMissingCbm });
    }
    if (!(calc.totalAmount > 0) && !existing?.roznamcha_entry_id) throw new ApiClientError("The bill amount must be greater than zero.", { status: 422, code: "ZERO_AMOUNT" });
    const currency = String(warehouse.country_currency || creditLedger.currency || "AED").toUpperCase();

    if (!existing) {
      const prefix = formatWarehouseBillNo(body.dateFrom, 1).slice(0, -4);
      const [seq] = await sql`SELECT coalesce(max(substring(bill_no from '[0-9]+$')::int), 0) + 1 AS n FROM public.warehouse_bills WHERE bill_no LIKE ${prefix + "%"}`;
      const billNo = formatWarehouseBillNo(body.dateFrom, Number(seq?.n || 1));
      const snapshot = { rentLines: calc.rentLines, handlingLines: calc.handlingLines, stockLines: body.includeStock ? calc.stockLines : [], periodDays: calc.periodDays };
      [existing] = await sql`
        INSERT INTO public.warehouse_bills (
          bill_no, warehouse_id, period_type, date_from, date_to, bill_date, charge_basis, rent_rate, include_handling,
          handling_in_rate, handling_out_rate, include_stock, warehouse_kind, chamber, temperature, humidity, store_bay, insurance_note,
          cbm_overrides, debit_ledger_id, credit_ledger_id, currency, rent_amount, handling_amount, total_amount, lines_json,
          country_id, country_branch_id, city_branch_id, created_by
        ) VALUES (
          ${billNo}, ${body.warehouseId}::uuid, ${body.periodType}, ${body.dateFrom}::date, ${body.dateTo}::date, ${body.billDate}::date,
          ${body.basis}, ${body.rate}, ${body.includeHandling}, ${body.handlingInRate}, ${body.handlingOutRate}, ${body.includeStock},
          ${body.kind}, ${body.chamber || null}, ${body.temperature || null}, ${body.humidity || null}, ${body.storeBay || null},
          ${body.insuranceNote || null}, ${sql.json(body.cbmOverrides)}, ${debitLedger.id}::uuid, ${creditLedger.id}::uuid, ${currency},
          ${calc.rentAmount}, ${calc.handlingAmount}, ${calc.totalAmount}, ${sql.json(snapshot as any)},
          ${scope.countryId}, ${scope.countryBranchId}, ${scope.cityBranchId}, ${session.userId}::uuid
        )
        ON CONFLICT (warehouse_id, date_from, date_to) DO NOTHING
        RETURNING id::text AS id, bill_no, roznamcha_entry_id::text AS roznamcha_entry_id, total_amount
      `;
      if (!existing) {
        [existing] = await sql`SELECT id::text AS id, bill_no, roznamcha_entry_id::text AS roznamcha_entry_id, total_amount FROM public.warehouse_bills
                               WHERE warehouse_id = ${body.warehouseId}::uuid AND date_from = ${body.dateFrom}::date AND date_to = ${body.dateTo}::date LIMIT 1`;
      }
    }

    const [entry] = await sql`SELECT id::text AS id FROM public.roznamcha_entries
                              WHERE source_module = ${WAREHOUSE_BILL_SOURCE_MODULE} AND source_transaction_type = ${WAREHOUSE_BILL_SOURCE_TYPE}
                                AND source_transaction_id = ${existing.id}::uuid AND deleted_at IS NULL AND status <> 'cancelled' LIMIT 1`;
    const decision = decideWarehouseBillPosting({ roznamchaEntryId: existing.roznamcha_entry_id ?? null }, entry?.id ?? null);
    if (decision.action === "post") {
      // Saved earlier but never posted (e.g. the posting failed): post what the user sees now, not the old figures.
      const snapshot = { rentLines: calc.rentLines, handlingLines: calc.handlingLines, stockLines: body.includeStock ? calc.stockLines : [], periodDays: calc.periodDays };
      [existing] = await sql`
        UPDATE public.warehouse_bills SET period_type = ${body.periodType}, bill_date = ${body.billDate}::date, charge_basis = ${body.basis},
          rent_rate = ${body.rate}, include_handling = ${body.includeHandling}, handling_in_rate = ${body.handlingInRate},
          handling_out_rate = ${body.handlingOutRate}, include_stock = ${body.includeStock}, warehouse_kind = ${body.kind},
          chamber = ${body.chamber || null}, temperature = ${body.temperature || null}, humidity = ${body.humidity || null},
          store_bay = ${body.storeBay || null}, insurance_note = ${body.insuranceNote || null}, cbm_overrides = ${sql.json(body.cbmOverrides)},
          debit_ledger_id = ${debitLedger.id}::uuid, credit_ledger_id = ${creditLedger.id}::uuid, currency = ${currency},
          rent_amount = ${calc.rentAmount}, handling_amount = ${calc.handlingAmount}, total_amount = ${calc.totalAmount},
          lines_json = ${sql.json(snapshot as any)}
        WHERE id = ${existing.id}::uuid AND roznamcha_entry_id IS NULL
        RETURNING id::text AS id, bill_no, roznamcha_entry_id::text AS roznamcha_entry_id, total_amount
      `;
      if (!existing) throw new ApiClientError("This bill was posted a moment ago. Refresh the page.", { status: 409, code: "ALREADY_POSTED" });
    }
    if (decision.action === "link_existing") {
      await sql`UPDATE public.warehouse_bills SET roznamcha_entry_id = ${decision.entryId}::uuid WHERE id = ${existing.id}::uuid AND roznamcha_entry_id IS NULL`;
    }
    return { warehouse, scope, creditLedger, debitLedger, bill: existing, decision, currency };
  });
  if (!prepared) throw new ApiClientError("Database is not configured.", { status: 503, code: "NO_DATABASE" });

  const { warehouse, scope, creditLedger, debitLedger, bill, decision, currency } = prepared;
  if (decision.action !== "post") {
    return { billId: bill.id, billNo: bill.bill_no, entryId: decision.entryId, alreadyPosted: true };
  }

  const admin = createSupabaseAdminClient() as any;
  const { validateLedgerCountryScope } = await import("@/lib/api/country-scope-validator");
  await validateLedgerCountryScope(session, debitLedger.id, null, admin);
  await validateLedgerCountryScope(session, creditLedger.id, null, admin);

  const payload = roznamchaPostingSchema.parse(buildWarehouseBillRoznamchaPayload({
    billId: bill.id, billNo: bill.bill_no, billDate: body.billDate, dateFrom: body.dateFrom, dateTo: body.dateTo,
    totalAmount: Number(bill.total_amount), currency, warehouseName: String(warehouse.warehouse_name || ""),
    debitLedger, creditLedger, ...scope,
  }));
  const { entryId } = await postRoznamchaWithErpSession({ sessionUserId: session.userId, session, body: payload, requireBalanced: true });

  let linkError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await withLocalPg((sql) => sql`UPDATE public.warehouse_bills SET roznamcha_entry_id = ${entryId}::uuid WHERE id = ${bill.id}::uuid AND roznamcha_entry_id IS NULL`);
      linkError = null;
      break;
    } catch (e) { linkError = e; }
  }
  // Even if linking fails, a retry finds the entry by its source id and links it — it never posts twice.
  if (linkError) console.error("[warehouse-bill] posted entry could not be linked yet", entryId, linkError);
  return { billId: bill.id, billNo: bill.bill_no, entryId, alreadyPosted: false };
}
