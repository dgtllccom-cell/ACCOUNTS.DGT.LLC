import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { authorizeApiScope, enforceScopeFilter, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { canViewSalesFx } from "@/lib/sales/fx-visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { parseRegisterPage, splitRegisterPage } from "@/lib/sales/register-pagination";
import { localSalesSourcePostgrest, sqlLocalSalesSource } from "@/lib/sales/local-sales-source";
import { orderLoadingFinance } from "@/lib/sales/loading-finance";
import { readTransferReceiptSummaries } from "@/lib/sales/transfer-receipt-summary";
import { localizeRecordFields, localizeRecordNames } from "@/lib/i18n/localize-records";

const querySchema = z.object({
  id: uuidSchema.optional(),
  salesOrderNo: z.string().trim().max(140).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  countryId: uuidSchema.optional(),
  countryBranchId: uuidSchema.optional(),
  cityBranchId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(100),
  q: z.string().optional()
});

type QueryResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

async function withTimeout<T>(query: PromiseLike<QueryResult<T>>, label: string, ms = 15000): Promise<QueryResult<T>> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      Promise.resolve(query),
      new Promise<QueryResult<T>>((resolve) => {
        timeout = setTimeout(() => resolve({ data: [], error: { message: `${label} timed out` } }), ms);
      })
    ]);
  } catch (error) {
    return {
      data: [],
      error: { message: error instanceof Error ? error.message : `${label} failed` }
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function normalizeOrder(row: any, useCountryMaster = false) {
  const data = row.form_data ?? {};
  const form = data.form ?? {};
  const totals = data.totals ?? {};
  const goods = Array.isArray(data.goodsEntries) && data.goodsEntries.length ? data.goodsEntries : form.goodsName ? [form] : [];
  const salesBooking = data.salesBooking ?? {};
  const workflow = data.workflow ?? {};
  
  const quantity = goods.reduce((sum: number, item: any) => sum + Number(item.qtyNo ?? item.quantity ?? 0), 0);
  const totalWeight = goods.reduce((sum: number, item: any) => sum + Number(item.netWeight ?? item.grossWeight ?? 0), 0);
  const totalAmount = goods.reduce((sum: number, item: any) => sum + Number(item.totalAmount ?? 0), 0) || Number(row.order_total ?? 0);
  
  const systemBillNumber = row.sales_order_no ?? form.salesOrderNo ?? "-";
  const manualBillNumber = form.manualBillNumber ?? form.billNo ?? row.sales_contract_no ?? "-";
  const displayBillNumber = [systemBillNumber, manualBillNumber].filter((val) => val && val !== "-").join(" / ") || "-";
  
  const totalGrossWeight = goods.reduce((sum: number, item: any) => sum + (Number(item.grossWeight) || (Number(item.qtyNo || 0) * Number(item.qtyKgs || 0))), 0) || Number(totals.totalGross ?? 0);
  const totalNetWeight = goods.reduce((sum: number, item: any) => sum + Number(item.netWeight ?? 0), 0) || Number(totals.totalNet ?? 0);
  const salesAmount = goods.reduce((sum: number, item: any) => sum + Number(item.totalAmount ?? 0), 0) || Number(row.order_total ?? 0);
  const finalAmount = goods.reduce((sum: number, item: any) => sum + Number(item.finalAmount ?? 0), 0) || Number(row.order_total ?? 0);

  const countryIso = String(row.countries?.iso2 || "").toUpperCase();
  const countryName = String(row.countries?.name || form.countryName || "").toUpperCase();
  const baseCurrency = countryIso === "AE" || countryName.includes("EMIRATES") || countryName.includes("DUBAI")
    ? "AED"
    : countryIso === "PK" || countryName.includes("PAKISTAN")
      ? "PKR"
      : countryIso === "AF" || countryName.includes("AFGHANISTAN")
        ? "AFN"
        : countryIso === "IN" || countryName.includes("INDIA")
          ? "INR"
          : "USD";

  const salesCurRaw = form.currencyType ?? form.purchaseCurrency ?? row.currency_code ?? baseCurrency;
  const salesCur = String(salesCurRaw || baseCurrency).split(" ")[0].toUpperCase();
  const masterCurrency = useCountryMaster ? row.countries?.currency_code || row.currency_code : null;
  const finalCurRaw = form.secondaryCurrency?.split(" ")[0] ?? form.baseCurrency ?? masterCurrency ?? baseCurrency;
  const finalCur = String(finalCurRaw || baseCurrency).split(" ")[0].toUpperCase();

  const finalBranchName = form.branchName ?? row.country_branches?.name ?? row.city_branches?.name ?? "-";
  const finalBranchCode = form.branchCode ?? row.country_branches?.code ?? row.city_branches?.code ?? "-";
  const finalCountryName = form.branchCountry ?? form.countryName ?? row.countries?.name ?? "-";

  return {
    id: row.id,
    sales_order_no: row.sales_order_no ?? "-",
    sales_contract_no: row.sales_contract_no ?? "-",
    salesBookingOrderNumber: systemBillNumber,
    systemBillNumber,
    editCount: Number(row.edit_count ?? 0) || 0,
    manualBillNumber,
    billNumber: displayBillNumber,
    displayBillNumber,
    referenceNo: displayBillNumber,
    salesDate: form.purchaseDate ?? form.salesDate ?? row.order_date ?? row.created_at,
    bookingDate: row.created_at,
    salesAccountName: form.salesAccountName ?? "-",
    salesAccountNumber: form.salesAccountNo ?? "-",
    purchaseAccountName: form.purchaseAccountName ?? "-",
    purchaseAccountNumber: form.purchaseAccountNo ?? "-",
    supplierName: form.supplierName ?? "-",
    customerName: row.customer_name ?? form.customerName ?? "-",
    productName: goods.map((item: any) => item.goodsName).filter(Boolean).join(", ") || "-",
    goodsDescription: goods
      .map((item: any) => [item.goodsName, item.size, item.brand, item.origin, item.hsCode ? `HS ${item.hsCode}` : ""].filter(Boolean).join(" / "))
      .filter(Boolean)
      .join("; ") || "-",
    quantity,
    unit: form.qtyName ?? goods[0]?.qtyName ?? "-",
    totalWeight,
    totalGrossWeight,
    totalNetWeight,
    salesAmount,
    finalAmount,
    containerCount: Number(salesBooking.totalContainersBooked ?? form.bookedContainerCount ?? 0),
    salesRate: Number(goods[0]?.coursePrice ?? goods[0]?.rateOriginal ?? form.coursePrice ?? (quantity > 0 ? salesAmount / quantity : 0)),
    totalSalesAmount: salesAmount,
    currency: salesCur,
    finalCurrency: finalCur,
    // paid_amount / remaining_amount are stored in the order's accounting currency, not the sales currency.
    balanceCurrency: String(row.currency_code || finalCur).toUpperCase(),
    exchange_rate: Number(row.exchange_rate ?? form.exchangeRate ?? 1),
    status: row.sales_status ?? "Draft",
    ...(row.ledger_posting_status !== undefined ? { ledger_posting_status: row.ledger_posting_status } : {}),
    paymentStatus: row.payment_status ?? "Pending",
    deliveryStatus: row.delivery_status ?? "Pending",
    workflowState: row.workflow_state ?? {},
    form_data: row.form_data ?? {},
    superAdminSerialNo: row.super_admin_serial_number ?? null,
    countrySerialNo: row.country_transaction_serial_number ?? null,
    branchSerialNo: row.branch_transaction_serial_number ?? null,
    paid_amount: Number(row.paid_amount || 0),
    remaining_amount: Number(row.remaining_amount || 0),
    branchName: finalBranchName,
    branchCode: finalBranchCode,
    countryName: finalCountryName,
    cityName: form.cityName ?? row.city_branches?.city_name ?? "-",
    cityBranchId: row.city_branch_id ?? null,
    countryBranchId: row.country_branch_id ?? null,
    createdByName: form.userName ?? "-",
    createdAt: row.created_at,
    audit: {
      userName: form.userName ?? "-",
      userId: form.userId ?? "-",
      branchCode: finalBranchCode
    }
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const page = parseRegisterPage(request.nextUrl.searchParams);
    const localSale = request.nextUrl.searchParams.get("source") === "local";
    const query = querySchema.parse({
      id: request.nextUrl.searchParams.get("id") ?? undefined,
      salesOrderNo: request.nextUrl.searchParams.get("salesOrderNo") ?? undefined,
      dateFrom: request.nextUrl.searchParams.get("dateFrom") ?? undefined,
      dateTo: request.nextUrl.searchParams.get("dateTo") ?? undefined,
      countryId: request.nextUrl.searchParams.get("countryId") ?? undefined,
      countryBranchId: request.nextUrl.searchParams.get("countryBranchId") ?? undefined,
      cityBranchId: request.nextUrl.searchParams.get("cityBranchId") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
      q: request.nextUrl.searchParams.get("q") ?? undefined
    });

    const fetchLimit = query.limit + Number(page.enabled);
    authorizeApiScope(session, {
      resource: "sales",
      action: "read",
      countryId: query.countryId ?? null,
      countryBranchId: query.countryBranchId ?? null,
      cityBranchId: query.cityBranchId ?? null
    });

    // sales_orders has scoped RLS (sales_orders_scope_read) and this app's Supabase client
    // is not guaranteed to carry a real service-role key that bypasses RLS on its own — read
    // via a direct Postgres connection when available (same proven bypass as
    // banks-repository.ts/customers-repository.ts), falling back to the Supabase client.
    const viaPg = await (page.enabled ? withReadPg : withLocalPg)(async (sql) => {
      const rows = await sql`
        SELECT so.id, so.country_id, so.country_branch_id, so.city_branch_id, so.customer_account_id,
          so.customer_ledger_id, so.purchase_order_id, so.sales_order_no, so.sales_contract_no, so.order_date,
          so.customer_name, so.account_number, so.manual_reference_number, so.customer_number,
          so.country_serial_number, so.branch_serial_number, so.product_summary, so.quantity, so.total_weight,
          so.currency_code, so.exchange_rate, so.order_total, so.paid_amount, so.remaining_amount, so.sales_status,
          so.payment_status, so.delivery_status, so.workflow_state, so.form_data, so.super_admin_serial_number,
          so.country_transaction_serial_number, so.branch_transaction_serial_number, so.created_at,
          (SELECT count(*)::int FROM public.record_change_history h WHERE h.record_table = 'sales_orders' AND h.record_id = so.id AND h.action = 'update') AS edit_count,
          so.ledger_posting_status,
          ${page.enabled ? sql`to_char(so.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as register_cursor_timestamp,` : sql``}
          to_jsonb(c.*) as countries, to_jsonb(cb.*) as country_branches, to_jsonb(cib.*) as city_branches
        FROM public.sales_orders so
        LEFT JOIN public.countries c ON c.id = so.country_id
        LEFT JOIN public.country_branches cb ON cb.id = so.country_branch_id
        LEFT JOIN public.city_branches cib ON cib.id = so.city_branch_id
        WHERE so.deleted_at IS NULL
          AND (${localSale ? sqlLocalSalesSource(sql, sql`so.form_data`) : sql`true`})
          AND (${query.id ? sql`so.id = ${query.id}::uuid` : sql`true`})
          AND (${query.salesOrderNo ? sql`so.sales_order_no = ${query.salesOrderNo}` : sql`true`})
          AND ${sqlScopeCondition(sql, sessionSqlScope(session), "so")}
          AND (${query.countryId ? sql`so.country_id = ${query.countryId}::uuid` : sql`true`})
          AND (${query.countryBranchId ? sql`so.country_branch_id = ${query.countryBranchId}::uuid` : sql`true`})
          AND (${query.cityBranchId ? sql`so.city_branch_id = ${query.cityBranchId}::uuid` : sql`true`})
          AND (${query.dateFrom ? sql`so.order_date >= ${query.dateFrom}` : sql`true`})
          AND (${query.dateTo ? sql`so.order_date <= ${query.dateTo}` : sql`true`})
          AND (${query.q ? sql`(so.sales_order_no ILIKE ${"%" + query.q + "%"} OR so.customer_name ILIKE ${"%" + query.q + "%"} OR so.account_number ILIKE ${"%" + query.q + "%"} OR so.manual_reference_number ILIKE ${"%" + query.q + "%"})` : sql`true`})
          AND (${page.cursor ? sql`(so.created_at, so.id) < (${page.cursor.at}::timestamptz, ${page.cursor.id}::uuid)` : sql`true`})
        ORDER BY so.created_at DESC ${page.enabled ? sql`, so.id DESC` : sql``}
        LIMIT ${fetchLimit}
      `;
      return rows;
    });

    let data: any[] | null;
    if (viaPg) {
      data = viaPg as any[];
    } else {
      const admin = createSupabaseAdminClient() as any;
      let recordsQuery = admin
        .from("sales_orders")
        .select(`
          id, country_id, country_branch_id, city_branch_id, customer_account_id, customer_ledger_id, purchase_order_id,
          sales_order_no, sales_contract_no, order_date, customer_name, account_number, manual_reference_number,
          customer_number, country_serial_number, branch_serial_number, product_summary, quantity, total_weight,
          currency_code, exchange_rate, order_total, paid_amount, remaining_amount, sales_status, payment_status,
          delivery_status, workflow_state, form_data, super_admin_serial_number, country_transaction_serial_number,
          branch_transaction_serial_number, created_at,
          ledger_posting_status,
          countries(id, name, iso2, currency_code),
          country_branches(id, name, code),
          city_branches(id, name, code, city_name)
        `)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      if (localSale) recordsQuery = recordsQuery.or(localSalesSourcePostgrest);
      if (page.enabled) recordsQuery = recordsQuery.order("id", { ascending: false });
      if (page.cursor) {
        const { at, id } = page.cursor;
        recordsQuery = recordsQuery.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${id})`);
      }
      if (query.id) {
        recordsQuery = recordsQuery.eq("id", query.id);
      }
      if (query.salesOrderNo) {
        recordsQuery = recordsQuery.eq("sales_order_no", query.salesOrderNo);
      }
      // One scope rule: branch users → own branch, country roles → country (enforceScopeFilter).
      recordsQuery = enforceScopeFilter(recordsQuery, session);
      if (query.countryId) {
        recordsQuery = recordsQuery.eq("country_id", query.countryId);
      }
      if (query.countryBranchId) {
        recordsQuery = recordsQuery.eq("country_branch_id", query.countryBranchId);
      }
      if (query.cityBranchId) {
        recordsQuery = recordsQuery.eq("city_branch_id", query.cityBranchId);
      }
      if (query.dateFrom) {
        recordsQuery = recordsQuery.gte("order_date", query.dateFrom);
      }
      if (query.dateTo) {
        recordsQuery = recordsQuery.lte("order_date", query.dateTo);
      }
      if (query.q) {
        const term = `%${query.q}%`;
        recordsQuery = recordsQuery.or(`sales_order_no.ilike.${term},customer_name.ilike.${term},account_number.ilike.${term},manual_reference_number.ilike.${term}`);
      }

      const result = await withTimeout<any>(recordsQuery.limit(fetchLimit), "sales booking report query");
      if (result.error) {
        throw new Error(result.error.message);
      }
      data = result.data;
    }

    const register = splitRegisterPage(data ?? [], query.limit, page.enabled);
    let normalized = register.rows.map(row => normalizeOrder(row, page.enabled));

    // Resolve customerName into the active language — record_translations was written keyed
    // by the DB column name "customer_name" (see the POST handler), but normalizeOrder()
    // exposes it as the camelCase "customerName", so alias it across the localize call rather
    // than duplicating the lookup logic. Always resolve, even for lang === "en" — see
    // customers/[id]/route.ts for why skipping that would leak non-English source text.
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    if (normalized.length > 0) {
      const aliased = normalized.map(r => ({
        ...r, customer_name: r.customerName, product_name: r.productName, sales_account_name: r.salesAccountName,
        purchase_account_name: r.purchaseAccountName, goods_description: r.goodsDescription,
      }));
      if (page.enabled) {
        const resolved = await localizeRecordFields(aliased, "sales_orders",
          ["customer_name", "product_name", "sales_account_name", "purchase_account_name", "goods_description"], lang);
        normalized = resolved.map(r => ({
          ...r, customerName: r.customer_name, productName: r.product_name, salesAccountName: r.sales_account_name,
          purchaseAccountName: r.purchase_account_name, goodsDescription: r.goods_description,
        }));
      } else {
        const resolved = await localizeRecordNames<any>(aliased, "sales_orders", "customer_name", lang);
        normalized = resolved.map(({ product_name, sales_account_name, purchase_account_name, goods_description, ...r }) => ({ ...r, customerName: r.customer_name }));
      }
    }

    // Where each bill is now: its loading records, and its money from posted receipts (the same figures as the Sales registers).
    const viewFinancials = Boolean(session.isSuperAdmin || session.canViewFinancials);
    const progress = register.rows.length ? await withReadPg(async (sql) => {
      const ids = register.rows.map((row: any) => String(row.id));
      const loads = await sql`select sales_order_id, count(*)::int as records, count(received_date)::int as received, min(loading_date)::text as first_at, max(received_date)::text as last_at
        from public.sales_loading_records where sales_order_id = any(${ids}::uuid[]) group by sales_order_id`;
      const receipts = viewFinancials ? await readTransferReceiptSummaries(sql as never, register.rows.map((row: any) => ({ id: String(row.id), form_data: row.form_data }))) : new Map();
      return { loads: new Map(loads.map((l: any) => [String(l.sales_order_id), l])), receipts };
    }).catch((error) => { console.warn("Sales journal: the bill steps could not be read.", error); return null; }) : null;
    normalized = normalized.map((r: any, i: number) => {
      const row = register.rows[i] as any, l: any = progress?.loads.get(String(r.id));
      return { ...r, loading: l ? { records: l.records, received: l.received, firstAt: l.first_at, lastAt: l.last_at } : { records: 0, received: 0 },
        finance: progress ? orderLoadingFinance({ ...row, transferReceiptSummary: progress.receipts.get(String(r.id)) }, { viewFinancials, viewFx: false }) : null };
    });

    // Aggregation summary
    const summary = {
      total: normalized.length,
      totalAmount: normalized.reduce((sum, r) => sum + Number(r.salesAmount || 0), 0),
      totalQuantity: normalized.reduce((sum, r) => sum + Number(r.quantity || 0), 0),
      totalContainers: normalized.reduce((sum, r) => sum + Number(r.containerCount || 0), 0)
    };

    return apiOk({
      reports: canViewSalesFx(session) ? normalized : normalized.map((r: any) => { const { exchange_rate: _fx, exchangeRate: _fx2, ...rest } = r; return rest; }),
      summary,
      ...(page.enabled ? { nextCursor: register.nextCursor } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
