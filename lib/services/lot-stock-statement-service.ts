import { ApiClientError } from "@/lib/api/response";
import { authorizeApiScope, recordInSessionScope } from "@/lib/api/scope-middleware";
import type { ErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { billFxOperator, toBaseAmount, type FxOperator } from "@/lib/purchases/fx-operator";
import type { BrandingScope } from "@/lib/reports/resolve-document-branding";
import { canViewSalesFx, redactSalesFx } from "@/lib/sales/fx-visibility";
import { EPS, parseJsonish, q4 } from "@/lib/stock-journal/model";
import {
  buildPsLotDetailView,
  formatUnitQty,
  type PsContainerItem,
  type UnitQty,
} from "@/lib/stock/ps-journal-model";
import { loadCanonicalPsStockChunks } from "@/lib/services/ps-stock-journal-service";
import { loadSaleInvoiceTypes } from "@/app/api/erp/settings/sale-invoice-types/route";
import type { LoadingSlipData } from "@/components/reports/loading-slip-viewer";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface LotStatementCompanyHeader {
  companyName: string;
  legalName: string;
  branchName: string;
  countryName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string | null;
  baseCurrency: string;
}

export interface LotStatementGoodsLine {
  no: number;
  goodsName: string;
  brandSize: string;
  origin: string;
  qty: number;
  unit: string;
  grossKg: number;
  netKg: number;
  unitPrice: number | null;
  amount: number | null;
  finalAmount: number | null;
}

export interface LotStatementPaymentVoucher {
  no: number;
  date: string;
  voucherNo: string;
  mode: string;
  accountRef: string;
  currencyCode: string;
  amount: number;
  finalAmount: number;
  balanceAfter: number;
}

export interface LotStatementPaymentSummary {
  status: "paid" | "part_paid" | "unpaid";
  totalBill: number | null;
  totalBillFinal: number | null;
  paidAmount: number | null;
  paidAmountFinal: number | null;
  remainingAmount: number | null;
  remainingAmountFinal: number | null;
  progressPct: number | null;
  vouchers: LotStatementPaymentVoucher[];
}

export interface LotStatementPurchaseBill {
  billId: string | null;
  sourceKind: "purchase_booking" | "local_purchase" | "opening_stock" | "unlinked_sale";
  billNo: string;
  billType: string;
  date: string;
  currencyCode: string | null;
  exchangeRate: number | null;
  fxOperator: FxOperator;
  finalCurrencyCode: string | null;
  loadingNo: string;
  blNo: string;
  containerCount: number;
  purchaseAccount: string;
  supplierCompany: string;
  supplierAddress: string;
  paymentCondition: string;
  branchCondition: string;
  salesAccounts: string[];
  notifyParty: string;
  goodsLines: LotStatementGoodsLine[];
  payments: LotStatementPaymentSummary | null;
  containers: PsContainerItem[];
}

export interface LotStatementSaleBill {
  saleIndex: number;
  salesOrderId: string | null;
  billNo: string;
  saleType: string;
  date: string;
  currencyCode: string | null;
  exchangeRate: number | null;
  fxOperator: FxOperator;
  finalCurrencyCode: string | null;
  invoiceType: string;
  loadingNo: string;
  blNo: string;
  containerCount: number;
  stockAfterSaleLabel: string;
  stockAfterSaleByUnit: UnitQty;
  customerAccount: string;
  customerAddress: string;
  notifyParty: string;
  sourcePurchaseNo: string;
  sourcePurchaseAccount: string;
  paymentCondition: string;
  branchCondition: string;
  soldQty: number;
  soldUnit: string;
  soldGrossKg: number;
  soldNetKg: number;
  goodsLines: LotStatementGoodsLine[];
  payments: LotStatementPaymentSummary | null;
  containers: PsContainerItem[];
}

export interface LotStatementAllSalesRow {
  no: number;
  billNo: string;
  date: string;
  customer: string;
  notifyParty: string;
  invoiceType: string;
  loadingBl: string;
  qtyOut: number;
  unit: string;
  grossKg: number;
  netKg: number;
  stockAfterSaleLabel: string;
  currencyCode: string | null;
  totalSale: number | null;
  totalSaleFinal: number | null;
  receivedFinal: number | null;
  remainingFinal: number | null;
}

export interface LotStatementResultSummary {
  purchaseQtyByUnit: UnitQty;
  purchaseQtyLabel: string;
  purchaseGrossKg: number;
  purchaseNetKg: number;
  salesQtyByUnit: UnitQty;
  salesQtyLabel: string;
  salesGrossKg: number;
  salesNetKg: number;
  balanceQtyByUnit: UnitQty;
  balanceQtyLabel: string;
  balanceGrossKg: number;
  balanceNetKg: number;
  finalCurrencyCode: string | null;
  totalPurchaseFinal: number | null;
  totalSalesFinal: number | null;
  grossMarginFinal: number | null;
}

export interface LotStockStatementPayload {
  canViewFinancials: boolean;
  company: LotStatementCompanyHeader;
  lot: {
    lotKey: string;
    lotNo: string;
    dateFrom: string;
    dateTo: string;
    goodsName: string;
    status: "sold_out" | "in_stock" | "negative";
    origin: string;
    brand: string;
    size: string;
    warehouseName: string;
    branchName: string;
    countryName: string;
  };
  purchaseBills: LotStatementPurchaseBill[];
  salesBills: LotStatementSaleBill[];
  allSalesTable: {
    rows: LotStatementAllSalesRow[];
    totals: {
      qtyByUnit: UnitQty;
      qtyLabel: string;
      grossKg: number;
      netKg: number;
      finalCurrencyCode: string | null;
      totalSalesFinal: number | null;
      receivedFinal: number | null;
      remainingFinal: number | null;
    };
  };
  result: LotStatementResultSummary;
  remarks: string;
  printedBy: string;
  printedAtIso: string;
}

const str = (v: unknown): string => (v == null ? "" : String(v).trim());
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const q2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

function cleanReal(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  if (/^(configured\b|n\/?a$|none$|null$|undefined$|-+$|—+$|tbd$|todo$|placeholder\b|not\s+set$|not\s+configured$)/i.test(s)) {
    return "";
  }
  return s;
}

function dateIso(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : s.slice(0, 10);
}

/** Formats YYYY-MM-DD -> dd-mm-yyyy per the Lot Stock Statement specification. */
export function formatStatementDate(isoOrRaw: string | null | undefined): string {
  const s = str(isoOrRaw);
  if (!s || s === "—") return "—";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return s;
}

/** Pure payment schedule calculator with running `balanceAfter` and progress %. */
export function computePaymentSchedule(input: {
  totalOriginal: number;
  billRate: number;
  billOp: FxOperator;
  savedFinalTotal?: number | null;
  vouchers: Array<{
    date: string;
    voucherNo: string;
    mode: string;
    accountRef: string;
    currencyCode: string;
    amount: number;
    exchangeRate?: number;
    fxOperator?: FxOperator;
  }>;
  billCurrency: string;
  finalCurrency: string;
}): LotStatementPaymentSummary {
  const billCurr = str(input.billCurrency || "USD").toUpperCase();
  const finalCurr = str(input.finalCurrency || billCurr).toUpperCase();
  const totalBill = q2(Math.max(0, num(input.totalOriginal)));
  const computedFinal =
    billCurr === finalCurr
      ? totalBill
      : q2(toBaseAmount(totalBill, input.billRate > 0 ? input.billRate : 1, input.billOp));
  const totalBillFinal =
    input.savedFinalTotal != null && Number.isFinite(input.savedFinalTotal) && input.savedFinalTotal > 0
      ? q2(input.savedFinalTotal)
      : computedFinal;

  let runningPaidBill = 0;
  let runningPaidFinal = 0;

  const sorted = [...input.vouchers].sort((a, b) => {
    const da = dateIso(a.date);
    const db = dateIso(b.date);
    if (da !== db) return da.localeCompare(db);
    return str(a.voucherNo).localeCompare(str(b.voucherNo));
  });

  const rows: LotStatementPaymentVoucher[] = sorted.map((v, idx) => {
    const vCurr = str(v.currencyCode || billCurr).toUpperCase();
    const amt = q2(Math.max(0, num(v.amount)));
    let amtInBillCurr = amt;
    let amtInFinalCurr = amt;

    if (vCurr === billCurr) {
      amtInBillCurr = amt;
      amtInFinalCurr =
        billCurr === finalCurr
          ? amt
          : q2(toBaseAmount(amt, input.billRate > 0 ? input.billRate : 1, input.billOp));
    } else if (vCurr === finalCurr) {
      amtInFinalCurr = amt;
      if (billCurr === finalCurr) {
        amtInBillCurr = amt;
      } else if (input.billRate > 0) {
        amtInBillCurr = q2(input.billOp === "/" ? amt * input.billRate : amt / input.billRate);
      }
    } else {
      const r = num(v.exchangeRate) > 0 ? num(v.exchangeRate) : 1;
      const op = v.fxOperator ?? "*";
      amtInFinalCurr = q2(toBaseAmount(amt, r, op));
      amtInBillCurr =
        billCurr === finalCurr || input.billRate <= 0
          ? amtInFinalCurr
          : q2(input.billOp === "/" ? amtInFinalCurr * input.billRate : amtInFinalCurr / input.billRate);
    }

    runningPaidBill = q2(runningPaidBill + amtInBillCurr);
    runningPaidFinal = q2(runningPaidFinal + amtInFinalCurr);
    const balanceAfter = q2(Math.max(0, totalBill - runningPaidBill));

    return {
      no: idx + 1,
      date: formatStatementDate(v.date),
      voucherNo: str(v.voucherNo) || "—",
      mode: str(v.mode) || "—",
      accountRef: str(v.accountRef) || "—",
      currencyCode: vCurr,
      amount: amt,
      finalAmount: amtInFinalCurr,
      balanceAfter,
    };
  });

  const remainingBill = q2(Math.max(0, totalBill - runningPaidBill));
  const remainingFinal = q2(Math.max(0, totalBillFinal - runningPaidFinal));
  const progressPct =
    totalBill > EPS
      ? Math.min(100, Math.max(0, Math.round((runningPaidBill / totalBill) * 100)))
      : runningPaidBill > EPS
        ? 100
        : 0;

  const status: "paid" | "part_paid" | "unpaid" =
    totalBill > EPS && remainingBill <= 0.05
      ? "paid"
      : runningPaidBill > EPS
        ? "part_paid"
        : "unpaid";

  return {
    status,
    totalBill,
    totalBillFinal,
    paidAmount: runningPaidBill,
    paidAmountFinal: runningPaidFinal,
    remainingAmount: remainingBill,
    remainingAmountFinal: remainingFinal,
    progressPct,
    vouchers: rows,
  };
}

/** Pure chronological running-stock + margin calculator for the Lot Stock Statement. */
export function computeChronologicalStockAfterSales<
  T extends { date: string; billNo: string; soldUnit: string; soldQty: number },
>(
  initialPurchaseByUnit: UnitQty,
  sales: T[],
): Array<T & { saleIndex: number; stockAfterSaleByUnit: UnitQty; stockAfterSaleLabel: string }> {
  const ordered = [...sales].sort((a, b) => {
    const da = dateIso(a.date) || "9999-99-99";
    const db = dateIso(b.date) || "9999-99-99";
    if (da !== db) return da.localeCompare(db);
    return str(a.billNo).localeCompare(str(b.billNo));
  });

  const running: UnitQty = {};
  for (const [u, q] of Object.entries(initialPurchaseByUnit)) {
    running[u] = q4(q);
  }

  return ordered.map((sale, idx) => {
    const u = str(sale.soldUnit || "UNIT").toUpperCase();
    running[u] = q4((running[u] ?? 0) - num(sale.soldQty));
    const snapshot: UnitQty = { ...running };
    return {
      ...sale,
      saleIndex: idx + 1,
      stockAfterSaleByUnit: snapshot,
      stockAfterSaleLabel: formatUnitQty(snapshot),
    };
  });
}

/** Server-side financial redaction: users without financial/profit permission receive NO prices, payments, or margin. */
export function redactLotStockStatementFinancials(
  payload: LotStockStatementPayload,
  allowed: boolean,
): LotStockStatementPayload {
  if (allowed) return payload;
  return {
    ...payload,
    canViewFinancials: false,
    purchaseBills: payload.purchaseBills.map((pb) => ({
      ...pb,
      currencyCode: null,
      exchangeRate: null,
      finalCurrencyCode: null,
      goodsLines: pb.goodsLines.map((gl) => ({
        ...gl,
        unitPrice: null,
        amount: null,
        finalAmount: null,
      })),
      payments: null,
    })),
    salesBills: payload.salesBills.map((sb) => ({
      ...sb,
      currencyCode: null,
      exchangeRate: null,
      finalCurrencyCode: null,
      goodsLines: sb.goodsLines.map((gl) => ({
        ...gl,
        unitPrice: null,
        amount: null,
        finalAmount: null,
      })),
      payments: null,
    })),
    allSalesTable: {
      rows: payload.allSalesTable.rows.map((r) => ({
        ...r,
        currencyCode: null,
        totalSale: null,
        totalSaleFinal: null,
        receivedFinal: null,
        remainingFinal: null,
      })),
      totals: {
        ...payload.allSalesTable.totals,
        finalCurrencyCode: null,
        totalSalesFinal: null,
        receivedFinal: null,
        remainingFinal: null,
      },
    },
    result: {
      ...payload.result,
      finalCurrencyCode: null,
      totalPurchaseFinal: null,
      totalSalesFinal: null,
      grossMarginFinal: null,
    },
  };
}

async function resolveBranchBrandingServer(
  sql: any,
  scope: {
    countryId: string | null;
    countryBranchId: string | null;
    cityBranchId: string | null;
    countryName: string;
    branchName: string;
  },
  lang: SupportedLanguage,
): Promise<LotStatementCompanyHeader> {
  let companyName = "";
  let legalName = "";
  let address = "";
  let phone = "";
  let email = "";
  let website = "";
  let logoUrl: string | null = null;
  let baseCurrency = "AED";

  if (scope.countryId) {
    const [profile] = await sql`
      SELECT company_name, company_name_en, company_name_ur, company_name_ar, company_name_fa, company_name_ps,
             legal_name, company_logo_url, company_address, contact_information, email_information,
             website_information, base_currency
      FROM public.country_company_profiles
      WHERE country_id = ${scope.countryId}::uuid
        AND coalesce(is_active, true)
        AND deleted_at IS NULL
      LIMIT 1
    `.catch(() => []);

    if (profile) {
      const byLang: Record<string, string> = {
        en: cleanReal(profile.company_name_en) || cleanReal(profile.company_name),
        ur: cleanReal(profile.company_name_ur) || cleanReal(profile.company_name),
        ar: cleanReal(profile.company_name_ar) || cleanReal(profile.company_name),
        fa: cleanReal(profile.company_name_fa) || cleanReal(profile.company_name),
        ps: cleanReal(profile.company_name_ps) || cleanReal(profile.company_name),
      };
      companyName = byLang[lang] || byLang.en || cleanReal(profile.company_name);
      legalName = cleanReal(profile.legal_name);
      logoUrl = cleanReal(profile.company_logo_url) || null;
      address = cleanReal(profile.company_address);
      const contact = parseJsonish(profile.contact_information) ?? {};
      const web = parseJsonish(profile.website_information) ?? {};
      const mail = parseJsonish(profile.email_information) ?? {};
      phone = cleanReal(contact.phone ?? contact.mobile);
      email = cleanReal(contact.email ?? mail.email);
      website = cleanReal(web.url ?? contact.website);
      if (cleanReal(profile.base_currency)) baseCurrency = cleanReal(profile.base_currency).toUpperCase();
    }

    if (!companyName) {
      const [comp] = await sql`
        SELECT name, legal_name, address, contacts
        FROM public.companies
        WHERE country_id = ${scope.countryId}::uuid
          AND coalesce(is_active, true)
          AND deleted_at IS NULL
        ORDER BY created_at ASC
        LIMIT 1
      `.catch(() => []);
      if (comp) {
        companyName = cleanReal(comp.name);
        legalName = legalName || cleanReal(comp.legal_name);
        address = address || cleanReal(comp.address);
        const contacts = parseJsonish(comp.contacts);
        if (contacts && !Array.isArray(contacts)) {
          phone = phone || cleanReal(contacts.phone ?? contacts.mobile);
          email = email || cleanReal(contacts.email);
        }
      }
    }
  }

  const overlayFromBranch = async (table: "country_branches" | "city_branches", id: string | null) => {
    if (!id) return;
    const rows =
      table === "country_branches"
        ? await sql`
            SELECT branding_company_name, branding_logo_url, branding_address, branding_phone, branding_email
            FROM public.country_branches WHERE id = ${id}::uuid LIMIT 1
          `.catch(() => [])
        : await sql`
            SELECT branding_company_name, branding_logo_url, branding_address, branding_phone, branding_email
            FROM public.city_branches WHERE id = ${id}::uuid LIMIT 1
          `.catch(() => []);
    const br = rows[0];
    if (!br) return;
    if (cleanReal(br.branding_company_name)) companyName = cleanReal(br.branding_company_name);
    if (cleanReal(br.branding_logo_url)) logoUrl = cleanReal(br.branding_logo_url);
    if (cleanReal(br.branding_address)) address = cleanReal(br.branding_address);
    if (cleanReal(br.branding_phone)) phone = cleanReal(br.branding_phone);
    if (cleanReal(br.branding_email)) email = cleanReal(br.branding_email);
  };

  await overlayFromBranch("country_branches", scope.countryBranchId);
  await overlayFromBranch("city_branches", scope.cityBranchId);

  return {
    companyName: companyName || scope.branchName || scope.countryName || "—",
    legalName,
    branchName: scope.branchName || "—",
    countryName: scope.countryName || "—",
    address,
    phone,
    email,
    website,
    logoUrl,
    baseCurrency,
  };
}

export async function loadLotStockStatement(
  session: ErpSession,
  params: {
    lotKey: string;
    countryId?: string;
    branchId?: string;
    lang: SupportedLanguage;
  },
): Promise<LotStockStatementPayload> {
  const { chunks } = await loadCanonicalPsStockChunks(session, {
    countryId: params.countryId,
    branchParam: params.branchId,
    lang: params.lang,
  });

  const detail = buildPsLotDetailView(chunks, params.lotKey);
  if (!detail) {
    throw new ApiClientError("Lot not found or outside your authorized scope.", {
      status: 404,
      code: "NOT_FOUND",
    });
  }

  const lotChunks = chunks.filter((c) => c.lotKey.toUpperCase() === detail.lot.lotKey.toUpperCase());
  // Secondary explicit scope verification on every chunk in the lot
  for (const ch of lotChunks) {
    if (
      !recordInSessionScope(session, {
        country_id: ch.countryId,
        country_branch_id: ch.countryBranchId,
        city_branch_id: ch.cityBranchId,
      })
    ) {
      throw new ApiClientError("You are not authorized to access this branch's lot statement.", {
        status: 403,
        code: "FORBIDDEN",
      });
    }
  }

  const canViewFinancials = canViewSalesFx(session);
  const leadChunk = lotChunks[0];
  const invoiceTypes = await loadSaleInvoiceTypes({ includeInactive: true, lang: params.lang }).catch(() => []);

  const poIds = [
    ...new Set(
      detail.purchasedItems
        .filter((p) => p.sourceKind === "purchase_booking" && p.purchaseBillId)
        .map((p) => p.purchaseBillId as string),
    ),
  ];
  const lpIds = [
    ...new Set(
      detail.purchasedItems
        .filter((p) => p.sourceKind === "local_purchase" && p.purchaseBillId)
        .map((p) => p.purchaseBillId as string),
    ),
  ];
  const soIds = [
    ...new Set(detail.soldItems.map((s) => s.salesOrderId).filter((id): id is string => Boolean(id))),
  ];

  const dbData = await withLocalPg(async (sql) => {
    const company = await resolveBranchBrandingServer(
      sql,
      {
        countryId: leadChunk?.countryId ?? detail.lot.countryId,
        countryBranchId: leadChunk?.countryBranchId ?? null,
        cityBranchId: leadChunk?.cityBranchId ?? null,
        countryName: detail.lot.countryName,
        branchName: detail.lot.branchName,
      },
      params.lang,
    );

    const [poRows, lpRows, poPaymentRows, soRows, soPaymentRows] = await Promise.all([
      poIds.length
        ? sql`
            SELECT po.id::text AS id, to_jsonb(po) AS raw_json
            FROM public.purchase_orders po
            WHERE po.id = ANY(${poIds}::uuid[]) AND po.deleted_at IS NULL
          `
        : Promise.resolve([] as Row[]),
      lpIds.length
        ? sql`
            SELECT lp.id::text AS id, to_jsonb(lp) AS raw_json
            FROM public.local_purchases lp
            WHERE lp.id = ANY(${lpIds}::uuid[]) AND lp.deleted_at IS NULL
          `
        : Promise.resolve([] as Row[]),
      poIds.length
        ? sql`
            SELECT p.id::text AS id, p.purchase_order_id::text AS purchase_order_id,
                   p.entry_date, p.amount, p.currency_code, p.exchange_rate, p.kind::text AS kind,
                   p.status::text AS status, p.reference_no, p.narration,
                   re.voucher_no, re.journal_no, re.reference_no AS roznamcha_ref,
                   pm.name AS payment_method_name,
                   cl.code AS credit_ledger_code, cl.name AS credit_ledger_name
            FROM public.purchase_order_payments p
            LEFT JOIN public.roznamcha_entries re ON re.id = p.roznamcha_entry_id AND re.deleted_at IS NULL
            LEFT JOIN public.payment_methods pm ON pm.id = re.payment_method_id
            LEFT JOIN public.ledgers cl ON cl.id = p.credit_ledger_id
            WHERE p.purchase_order_id = ANY(${poIds}::uuid[])
              AND p.deleted_at IS NULL
              AND coalesce(p.status::text, '') NOT IN ('cancelled', 'rejected', 'reversed')
            ORDER BY p.entry_date ASC, p.created_at ASC
          `.catch(() => [] as Row[])
        : Promise.resolve([] as Row[]),
      soIds.length
        ? sql`
            SELECT s.id::text AS id, to_jsonb(s) AS raw_json
            FROM public.sales_orders s
            WHERE s.id = ANY(${soIds}::uuid[]) AND s.deleted_at IS NULL
          `
        : Promise.resolve([] as Row[]),
      soIds.length
        ? sql`
            SELECT sp.id::text AS id, sp.sales_order_id::text AS sales_order_id,
                   sp.payment_date, sp.amount, sp.currency_code, sp.exchange_rate,
                   sp.payment_kind, sp.status, sp.account_number, sp.manual_reference_number, sp.remarks,
                   re.voucher_no, re.journal_no, re.reference_no AS roznamcha_ref,
                   pm.name AS payment_method_name
            FROM public.sales_order_payments sp
            LEFT JOIN public.roznamcha_entries re ON re.id = sp.roznamcha_entry_id AND re.deleted_at IS NULL
            LEFT JOIN public.payment_methods pm ON pm.id = re.payment_method_id
            WHERE sp.sales_order_id = ANY(${soIds}::uuid[])
              AND sp.deleted_at IS NULL
              AND coalesce(sp.status::text, '') NOT IN ('cancelled', 'rejected', 'reversed')
            ORDER BY sp.payment_date ASC, sp.created_at ASC
          `.catch(() => [] as Row[])
        : Promise.resolve([] as Row[]),
    ]);

    return { company, poRows, lpRows, poPaymentRows, soRows, soPaymentRows };
  });

  if (!dbData) {
    throw new ApiClientError("Database connection unavailable.", { status: 503, code: "DB_UNAVAILABLE" });
  }

  const poById = new Map<string, Row>();
  for (const r of dbData.poRows) poById.set(r.id, parseJsonish(r.raw_json) ?? {});
  const lpById = new Map<string, Row>();
  for (const r of dbData.lpRows) lpById.set(r.id, parseJsonish(r.raw_json) ?? {});
  const soById = new Map<string, Row>();
  for (const r of dbData.soRows) soById.set(r.id, parseJsonish(r.raw_json) ?? {});

  const poPaymentsByOrder = new Map<string, Row[]>();
  for (const p of dbData.poPaymentRows) {
    const arr = poPaymentsByOrder.get(p.purchase_order_id) ?? [];
    arr.push(p);
    poPaymentsByOrder.set(p.purchase_order_id, arr);
  }
  const soPaymentsByOrder = new Map<string, Row[]>();
  for (const p of dbData.soPaymentRows) {
    const arr = soPaymentsByOrder.get(p.sales_order_id) ?? [];
    arr.push(p);
    soPaymentsByOrder.set(p.sales_order_id, arr);
  }

  const finalCurrency = dbData.company.baseCurrency || "AED";
  const allDates: string[] = [];
  const remarksSet = new Set<string>();

  // Distinct customer accounts across sales on this lot
  const lotSalesAccounts = [
    ...new Set(
      detail.soldItems
        .map((si) => [cleanReal(si.accountNo), cleanReal(si.accountName)].filter(Boolean).join(" — "))
        .filter(Boolean),
    ),
  ];

  // Build PURCHASE BILL blocks
  const purchaseBills: LotStatementPurchaseBill[] = detail.purchasedItems.map((pi) => {
    if (pi.date) allDates.push(dateIso(pi.date));
    const po = pi.sourceKind === "purchase_booking" && pi.purchaseBillId ? poById.get(pi.purchaseBillId) : null;
    const lp = pi.sourceKind === "local_purchase" && pi.purchaseBillId ? lpById.get(pi.purchaseBillId) : null;

    if (po) {
      const fd = parseJsonish(po.form_data) ?? {};
      const form = parseJsonish(fd.form) ?? {};
      const totals = parseJsonish(fd.totals) ?? {};
      const lines: Row[] = Array.isArray(fd.goodsEntries) ? fd.goodsEntries : [];
      const curr = str(po.currency_code || form.currency || finalCurrency).toUpperCase();
      const fxOp = billFxOperator(fd);
      const rate = num(po.exchange_rate || form.exchangeRate || lines[0]?.rate || 1) || 1;
      const finalCurr = str(form.finalCurrency || form.baseCurrency || finalCurrency).toUpperCase();

      const matchingLine =
        lines.find((l) => str(l.goodsName || l.goods).toLowerCase() === pi.goodsName.toLowerCase()) ?? lines[0] ?? {};
      const unitPrice = num(matchingLine.price || matchingLine.unitPrice || matchingLine.ratePrice || 0);
      const lineBookQty = num(matchingLine.qty || matchingLine.quantity || pi.qty) || pi.qty || 1;
      const fullOrderOrig =
        num(totals.grandOriginal || totals.totalAmount || form.totalAmount) ||
        lines.reduce((s, l) => s + num(l.amount || num(l.qty) * num(l.price)), 0) ||
        num(po.order_total);
      const lotRatio = lineBookQty > EPS ? Math.min(1, pi.qty / lineBookQty) : 1;
      const lineAmountOrig =
        unitPrice > 0 ? q2(pi.qty * unitPrice) : q2(fullOrderOrig * (lines.length <= 1 ? lotRatio : 1 / lines.length));
      const lineAmountFinal =
        curr === finalCurr ? lineAmountOrig : q2(toBaseAmount(lineAmountOrig, rate, fxOp));

      const billTotalOrig = fullOrderOrig > 0 ? q2(fullOrderOrig) : lineAmountOrig;
      const savedFinal = num(totals.grandFinal || form.finalAmount || (curr === finalCurr ? po.order_total : 0));

      const rawVouchers = poPaymentsByOrder.get(po.id) ?? [];
      const schedule = computePaymentSchedule({
        totalOriginal: billTotalOrig,
        billRate: rate,
        billOp: fxOp,
        savedFinalTotal: savedFinal > 0 ? savedFinal : null,
        billCurrency: curr,
        finalCurrency: finalCurr,
        vouchers: rawVouchers.map((rv) => ({
          date: dateIso(rv.entry_date),
          voucherNo: cleanReal(rv.voucher_no || rv.journal_no || rv.reference_no) || "—",
          mode: cleanReal(rv.payment_method_name || rv.kind) || "Transfer",
          accountRef:
            [cleanReal(rv.credit_ledger_code), cleanReal(rv.credit_ledger_name), cleanReal(rv.roznamcha_ref)]
              .filter(Boolean)
              .join(" · ") || cleanReal(rv.narration) || "—",
          currencyCode: str(rv.currency_code || curr),
          amount: num(rv.amount),
          exchangeRate: num(rv.exchange_rate) || 1,
        })),
      });

      const rem = cleanReal(form.remarks || form.narration || fd.finalContractReport);
      if (rem) remarksSet.add(rem);

      const linkedSalesAccts =
        (pi.soldAllocations ?? [])
          .map((sa) => [cleanReal(sa.customerNo), cleanReal(sa.customerName)].filter(Boolean).join(" — "))
          .filter(Boolean);

      return {
        billId: po.id,
        sourceKind: pi.sourceKind,
        billNo: pi.purchaseBillNo || pi.entryRef,
        billType: pi.entryType,
        date: formatStatementDate(pi.date),
        currencyCode: curr,
        exchangeRate: rate,
        fxOperator: fxOp,
        finalCurrencyCode: finalCurr,
        loadingNo: cleanReal(pi.loadingNo) || "—",
        blNo: cleanReal(pi.blNo) || "—",
        containerCount: pi.containers?.length ?? (cleanReal(pi.containerNo) ? 1 : 0),
        purchaseAccount:
          [cleanReal(pi.purchaseAccountNo), cleanReal(pi.purchaseAccountName)].filter(Boolean).join(" — ") || "—",
        supplierCompany:
          cleanReal(pi.supplierName) ||
          [cleanReal(pi.accountNo), cleanReal(pi.accountName)].filter(Boolean).join(" — ") ||
          "—",
        supplierAddress: cleanReal(form.salesCompanyAddress || form.supplierAddress),
        paymentCondition:
          [cleanReal(form.paymentType), cleanReal(form.paymentTerms || form.paymentCondition)]
            .filter(Boolean)
            .join(" · ") || "—",
        branchCondition:
          [
            detail.lot.branchName,
            cleanReal(form.loadingCountry || form.originCountry),
            cleanReal(form.receivingCountry || form.destinationCountry),
          ]
            .filter(Boolean)
            .join(" → ") || detail.lot.branchName,
        salesAccounts: linkedSalesAccts.length > 0 ? [...new Set(linkedSalesAccts)] : lotSalesAccounts,
        notifyParty: cleanReal(form.notifyParty || form.consigneeName) || "—",
        goodsLines: [
          {
            no: 1,
            goodsName: pi.goodsName,
            brandSize: [cleanReal(pi.brand), cleanReal(pi.size)].filter(Boolean).join(" / ") || "—",
            origin: pi.origin || "—",
            qty: pi.qty,
            unit: pi.unit,
            grossKg: pi.grossKg,
            netKg: pi.netKg,
            unitPrice: unitPrice > 0 ? q2(unitPrice) : pi.qty > 0 ? q2(lineAmountOrig / pi.qty) : 0,
            amount: lineAmountOrig,
            finalAmount: lineAmountFinal,
          },
        ],
        payments: schedule,
        containers: pi.containers ?? [],
      };
    }

    // Local Purchase or Opening Stock
    const curr = str(lp?.currency_code || lp?.currency || finalCurrency).toUpperCase();
    const rate = num(lp?.exchange_rate || 1) || 1;
    const totalOrig = q2(num(lp?.total_amount || lp?.net_amount || lp?.amount || 0));
    const unitPrice = pi.qty > 0 && totalOrig > 0 ? q2(totalOrig / pi.qty) : num(lp?.rate || lp?.unit_price || 0);
    const finalAmt = curr === finalCurrency ? totalOrig : q2(toBaseAmount(totalOrig, rate, "*"));
    const paidAmt = num(lp?.paid_amount || 0);

    const schedule = computePaymentSchedule({
      totalOriginal: totalOrig,
      billRate: rate,
      billOp: "*",
      billCurrency: curr,
      finalCurrency,
      vouchers:
        paidAmt > 0
          ? [
              {
                date: dateIso(pi.date),
                voucherNo: cleanReal(lp?.voucher_no || lp?.manual_bill_no) || pi.entryRef,
                mode: cleanReal(lp?.payment_mode || "Settlement") || "Settlement",
                accountRef: cleanReal(lp?.sales_account_no) || "—",
                currencyCode: curr,
                amount: paidAmt,
              },
            ]
          : [],
    });

    if (cleanReal(lp?.remarks || lp?.notes)) remarksSet.add(cleanReal(lp?.remarks || lp?.notes));

    return {
      billId: pi.purchaseBillId,
      sourceKind: pi.sourceKind,
      billNo: pi.entryRef,
      billType: pi.entryType,
      date: formatStatementDate(pi.date),
      currencyCode: curr,
      exchangeRate: rate,
      fxOperator: "*",
      finalCurrencyCode: finalCurrency,
      loadingNo: cleanReal(pi.loadingNo) || "—",
      blNo: cleanReal(pi.blNo) || "—",
      containerCount: pi.containers?.length ?? (cleanReal(pi.containerNo) ? 1 : 0),
      purchaseAccount:
        [cleanReal(pi.purchaseAccountNo), cleanReal(pi.purchaseAccountName)].filter(Boolean).join(" — ") || "—",
      supplierCompany:
        cleanReal(pi.supplierName) ||
        [cleanReal(pi.accountNo), cleanReal(pi.accountName)].filter(Boolean).join(" — ") ||
        "—",
      supplierAddress: "",
      paymentCondition: cleanReal(lp?.payment_terms || lp?.payment_type) || "—",
      branchCondition: [detail.lot.branchName, cleanReal(detail.lot.warehouseName)].filter(Boolean).join(" · ") || "—",
      salesAccounts: lotSalesAccounts,
      notifyParty: "—",
      goodsLines: [
        {
          no: 1,
          goodsName: pi.goodsName,
          brandSize: [cleanReal(pi.brand), cleanReal(pi.size)].filter(Boolean).join(" / ") || "—",
          origin: pi.origin || "—",
          qty: pi.qty,
          unit: pi.unit,
          grossKg: pi.grossKg,
          netKg: pi.netKg,
          unitPrice: q2(unitPrice),
          amount: totalOrig,
          finalAmount: finalAmt,
        },
      ],
      payments: schedule,
      containers: pi.containers ?? [],
    };
  });

  // Prepare raw sale items and compute chronological running balance
  const rawSalesDraft = detail.soldItems.map((si) => {
    if (si.date) allDates.push(dateIso(si.date));
    const so = si.salesOrderId ? soById.get(si.salesOrderId) : null;
    const fd = parseJsonish(so?.form_data) ?? {};
    const form = parseJsonish(fd.form) ?? {};
    const totals = parseJsonish(fd.totals) ?? {};
    const lines: Row[] = Array.isArray(fd.goodsEntries)
      ? fd.goodsEntries
      : Array.isArray(fd.items)
        ? fd.items
        : [];
    const curr = str(so?.currency_code || form.currency || finalCurrency).toUpperCase();
    const fxOp = billFxOperator(fd);
    const rate = num(so?.exchange_rate || form.exchangeRate || 1) || 1;
    const finalCurr = str(form.finalCurrency || form.baseCurrency || finalCurrency).toUpperCase();

    const matchingLine =
      lines.find((l) => str(l.goodsName || l.goods).toLowerCase() === si.goodsName.toLowerCase()) ?? lines[0] ?? {};
    const orderQty = num(so?.quantity || matchingLine.qty || si.qty) || si.qty || 1;
    const orderTotalOrig =
      num(totals.grandOriginal || totals.totalAmount || so?.order_total) ||
      lines.reduce((s, l) => s + num(l.amount || num(l.qty) * num(l.price || l.rate)), 0);
    const unitPrice =
      num(matchingLine.price || matchingLine.unitPrice || matchingLine.rate) ||
      (orderQty > 0 && orderTotalOrig > 0 ? orderTotalOrig / orderQty : 0);

    const saleAmtOrig = unitPrice > 0 ? q2(si.qty * unitPrice) : q2(orderTotalOrig * Math.min(1, si.qty / orderQty));
    const saleAmtFinal = curr === finalCurr ? saleAmtOrig : q2(toBaseAmount(saleAmtOrig, rate, fxOp));

    const billTotalOrig = orderTotalOrig > 0 ? q2(orderTotalOrig) : saleAmtOrig;
    const savedFinal = num(totals.grandFinal || form.finalAmount || (curr === finalCurr ? so?.order_total : 0));

    const rawReceipts = si.salesOrderId ? (soPaymentsByOrder.get(si.salesOrderId) ?? []) : [];
    const schedule = computePaymentSchedule({
      totalOriginal: billTotalOrig,
      billRate: rate,
      billOp: fxOp,
      savedFinalTotal: savedFinal > 0 ? savedFinal : null,
      billCurrency: curr,
      finalCurrency: finalCurr,
      vouchers: rawReceipts.map((rv) => ({
        date: dateIso(rv.payment_date),
        voucherNo: cleanReal(rv.voucher_no || rv.journal_no || rv.manual_reference_number) || "—",
        mode: cleanReal(rv.payment_method_name || rv.payment_kind) || "Receipt",
        accountRef:
          [cleanReal(rv.account_number), cleanReal(rv.roznamcha_ref), cleanReal(rv.remarks)]
            .filter(Boolean)
            .join(" · ") || "—",
        currencyCode: str(rv.currency_code || curr),
        amount: num(rv.amount),
        exchangeRate: num(rv.exchange_rate) || 1,
      })),
    });

    const invTypeMatch = invoiceTypes.find(
      (t) =>
        t.code.toLowerCase() === str(si.invoiceTypeCode).toLowerCase() ||
        t.name.toLowerCase() === str(si.invoiceTypeName).toLowerCase(),
    );
    const invoiceTypeLabel = invTypeMatch?.name || cleanReal(si.invoiceTypeName) || invoiceTypes[0]?.name || "Sales Invoice";

    const rem = cleanReal(form.remarks || form.narration || so?.remarks);
    if (rem) remarksSet.add(rem);

    return {
      salesOrderId: si.salesOrderId,
      billNo: si.salesBillNo,
      saleType: si.saleType,
      date: dateIso(si.date) || "",
      currencyCode: curr,
      exchangeRate: rate,
      fxOperator: fxOp,
      finalCurrencyCode: finalCurr,
      invoiceType: invoiceTypeLabel,
      loadingNo: cleanReal(si.loadingNo) || "—",
      blNo: cleanReal(si.blNo) || "—",
      containerCount: si.containers?.length ?? (cleanReal(si.containerNo) ? 1 : 0),
      customerAccount: [cleanReal(si.accountNo), cleanReal(si.accountName)].filter(Boolean).join(" — ") || "—",
      customerAddress: cleanReal(si.customerAddress || form.customerAddress),
      notifyParty: cleanReal(si.notifyParty || form.notifyParty) || "—",
      sourcePurchaseNo: cleanReal(si.linkedPurchaseNo) || (purchaseBills[0]?.billNo ?? "—"),
      sourcePurchaseAccount:
        [cleanReal(si.linkedPurchaseAccountNo), cleanReal(si.linkedPurchaseAccountName)]
          .filter(Boolean)
          .join(" — ") ||
        (purchaseBills[0]?.purchaseAccount ?? "—"),
      paymentCondition:
        [cleanReal(form.paymentType), cleanReal(form.paymentTerms || form.paymentCondition)]
          .filter(Boolean)
          .join(" · ") || "—",
      branchCondition:
        [detail.lot.branchName, cleanReal(form.destinationCountry || form.dischargePort)]
          .filter(Boolean)
          .join(" → ") || detail.lot.branchName,
      soldQty: si.qty,
      soldUnit: si.unit,
      soldGrossKg: si.grossKg,
      soldNetKg: si.netKg,
      goodsLines: [
        {
          no: 1,
          goodsName: si.goodsName,
          brandSize: [cleanReal(si.brand), cleanReal(si.size)].filter(Boolean).join(" / ") || "—",
          origin: si.origin || "—",
          qty: si.qty,
          unit: si.unit,
          grossKg: si.grossKg,
          netKg: si.netKg,
          unitPrice: q2(unitPrice),
          amount: saleAmtOrig,
          finalAmount: saleAmtFinal,
        },
      ],
      payments: schedule,
      containers: si.containers ?? [],
    };
  });

  const chronologicalSales = computeChronologicalStockAfterSales(detail.lot.pQtyByUnit, rawSalesDraft);

  const salesBills: LotStatementSaleBill[] = chronologicalSales.map((cs) => ({
    ...cs,
    date: formatStatementDate(cs.date),
  }));

  const allSalesRows: LotStatementAllSalesRow[] = salesBills.map((sb) => {
    const lineFinal = sb.goodsLines.reduce((s, g) => s + num(g.finalAmount), 0);
    const lineOrig = sb.goodsLines.reduce((s, g) => s + num(g.amount), 0);
    return {
      no: sb.saleIndex,
      billNo: sb.billNo,
      date: sb.date,
      customer: sb.customerAccount,
      notifyParty: sb.notifyParty,
      invoiceType: sb.invoiceType,
      loadingBl: [sb.loadingNo !== "—" ? sb.loadingNo : "", sb.blNo !== "—" ? `B/L ${sb.blNo}` : ""]
        .filter(Boolean)
        .join(" · ") || "—",
      qtyOut: sb.soldQty,
      unit: sb.soldUnit,
      grossKg: sb.soldGrossKg,
      netKg: sb.soldNetKg,
      stockAfterSaleLabel: sb.stockAfterSaleLabel,
      currencyCode: sb.currencyCode,
      totalSale: q2(lineOrig),
      totalSaleFinal: q2(lineFinal),
      receivedFinal: sb.payments?.paidAmountFinal ?? 0,
      remainingFinal: sb.payments?.remainingAmountFinal ?? q2(lineFinal),
    };
  });

  const totalPurchaseFinal = q2(
    purchaseBills.reduce(
      (sum, pb) => sum + pb.goodsLines.reduce((ls, g) => ls + num(g.finalAmount), 0),
      0,
    ),
  );
  const totalSalesFinal = q2(allSalesRows.reduce((sum, r) => sum + num(r.totalSaleFinal), 0));
  const totalReceivedFinal = q2(allSalesRows.reduce((sum, r) => sum + num(r.receivedFinal), 0));
  const totalRemainingSalesFinal = q2(Math.max(0, totalSalesFinal - totalReceivedFinal));
  const grossMarginFinal = q2(totalSalesFinal - totalPurchaseFinal);

  const validDates = allDates.filter(Boolean).sort();
  const minDate = validDates[0] ? formatStatementDate(validDates[0]) : "—";
  const maxDate = validDates[validDates.length - 1] ? formatStatementDate(validDates[validDates.length - 1]) : minDate;

  const isNegative = detail.lot.hasNegativeBalance;
  const isSoldOut =
    !isNegative &&
    Object.values(detail.lot.balQtyByUnit).every((q) => Math.abs(q) <= EPS) &&
    Object.values(detail.lot.pQtyByUnit).some((q) => q > EPS);

  const rawStatement: LotStockStatementPayload = {
    canViewFinancials: true,
    company: dbData.company,
    lot: {
      lotKey: detail.lot.lotKey,
      lotNo: detail.lot.lotDisplayName || detail.lot.lotName,
      dateFrom: minDate,
      dateTo: maxDate,
      goodsName: detail.lot.goodsName,
      status: isNegative ? "negative" : isSoldOut ? "sold_out" : "in_stock",
      origin: detail.lot.origin || "—",
      brand: detail.lot.brand || "—",
      size: detail.lot.size || "—",
      warehouseName: detail.lot.warehouseName || "—",
      branchName: detail.lot.branchName || "—",
      countryName: detail.lot.countryName || "—",
    },
    purchaseBills,
    salesBills,
    allSalesTable: {
      rows: allSalesRows,
      totals: {
        qtyByUnit: detail.lot.sQtyByUnit,
        qtyLabel: formatUnitQty(detail.lot.sQtyByUnit),
        grossKg: detail.lot.sGrossKg,
        netKg: detail.lot.sNetKg,
        finalCurrencyCode: finalCurrency,
        totalSalesFinal,
        receivedFinal: totalReceivedFinal,
        remainingFinal: totalRemainingSalesFinal,
      },
    },
    result: {
      purchaseQtyByUnit: detail.lot.pQtyByUnit,
      purchaseQtyLabel: formatUnitQty(detail.lot.pQtyByUnit),
      purchaseGrossKg: detail.lot.pGrossKg,
      purchaseNetKg: detail.lot.pNetKg,
      salesQtyByUnit: detail.lot.sQtyByUnit,
      salesQtyLabel: formatUnitQty(detail.lot.sQtyByUnit),
      salesGrossKg: detail.lot.sGrossKg,
      salesNetKg: detail.lot.sNetKg,
      balanceQtyByUnit: detail.lot.balQtyByUnit,
      balanceQtyLabel: formatUnitQty(detail.lot.balQtyByUnit),
      balanceGrossKg: detail.lot.balGrossKg,
      balanceNetKg: detail.lot.balNetKg,
      finalCurrencyCode: finalCurrency,
      totalPurchaseFinal,
      totalSalesFinal,
      grossMarginFinal,
    },
    remarks: [...remarksSet].join(" | "),
    printedBy: cleanReal(session.fullName) || cleanReal(session.email) || "Authorized User",
    printedAtIso: new Date().toISOString(),
  };

  return redactLotStockStatementFinancials(rawStatement, canViewFinancials);
}

/**
 * Loads the scope-checked source record + branding + full multi-container LoadingSlipData
 * so row document buttons (`Purchase Booking` / `Invoice`, `Packing list`, `Bill of Loading`)
 * open that exact entry's own real document inside `TradeDocumentCenter` or `LoadingSlipViewer`.
 */
export async function loadLotEntryDocumentPayload(
  session: ErpSession,
  params: {
    entryKind: "purchase_booking" | "local_purchase" | "sales_order";
    entryId: string;
    loadingId?: string | null;
    lang: SupportedLanguage;
  },
): Promise<{
  entryKind: "purchase_booking" | "local_purchase" | "sales_order";
  txnKind: "purchase" | "sales";
  source: "purchase_order" | "local_purchase" | "sales_order";
  record: Row;
  scope: BrandingScope;
  loadingSlip: LoadingSlipData & {
    containers: PsContainerItem[];
    blNo: string;
    loadingNo: string;
    loadingDate: string;
    arrivalDate: string;
  };
}> {
  const canViewFinancials = canViewSalesFx(session);

  const out = await withLocalPg(async (sql) => {
    if (params.entryKind === "purchase_booking") {
      const [row] = await sql`
        SELECT po.id::text AS id, to_jsonb(po) AS raw_json,
               c.name AS country_name,
               coalesce(cib.name, cib.city_name, cb.name, '') AS branch_name
        FROM public.purchase_orders po
        LEFT JOIN public.countries c ON c.id = po.country_id
        LEFT JOIN public.country_branches cb ON cb.id = po.country_branch_id
        LEFT JOIN public.city_branches cib ON cib.id = po.city_branch_id
        WHERE po.id = ${params.entryId}::uuid AND po.deleted_at IS NULL
        LIMIT 1
      `;
      if (!row) throw new ApiClientError("Purchase entry not found.", { status: 404, code: "NOT_FOUND" });
      const po = parseJsonish(row.raw_json) ?? {};
      authorizeApiScope(session, {
        resource: "purchases",
        action: "read",
        countryId: po.country_id ?? null,
        countryBranchId: po.country_branch_id ?? null,
        cityBranchId: po.city_branch_id ?? null,
      });
      if (!recordInSessionScope(session, po)) {
        throw new ApiClientError("Not authorized for this branch.", { status: 403, code: "FORBIDDEN" });
      }

      const loadings = await sql`
        SELECT id::text AS id, loading_record_no, bl_no, container_no, vessel_name,
               origin_country, loading_port, destination_country, destination_port,
               loaded_at, created_at, containers, lines, report_payload
        FROM public.purchase_loading_records
        WHERE purchase_order_id = ${params.entryId}::uuid
          AND deleted_at IS NULL
          AND coalesce(status::text, '') <> 'cancelled'
        ORDER BY created_at ASC
      `.catch(() => [] as Row[]);

      const chosenLoad =
        (params.loadingId ? loadings.find((l: Row) => l.id === params.loadingId) : null) ?? loadings[0] ?? null;

      const company = await resolveBranchBrandingServer(
        sql,
        {
          countryId: po.country_id ?? null,
          countryBranchId: po.country_branch_id ?? null,
          cityBranchId: po.city_branch_id ?? null,
          countryName: str(row.country_name),
          branchName: str(row.branch_name),
        },
        params.lang,
      );

      const fd = parseJsonish(po.form_data) ?? {};
      const form = parseJsonish(fd.form) ?? {};
      const gLines: Row[] = Array.isArray(fd.goodsEntries) ? fd.goodsEntries : [];
      const rp = parseJsonish(chosenLoad?.report_payload) ?? {};
      const rpParties = parseJsonish(rp.parties) ?? {};
      const rawCnts: Row[] = Array.isArray(parseJsonish(chosenLoad?.containers))
        ? parseJsonish(chosenLoad?.containers)
        : [];

      const containers: PsContainerItem[] = rawCnts.map((c: Row, i: number) => ({
        no: i + 1,
        containerNo: cleanReal(c.container_number || c.containerNo) || "—",
        seal: cleanReal(c.seal_number || c.seal) || "—",
        size: cleanReal(c.container_type || c.size) || "—",
        qty: q4(num(c.quantity || c.qty)),
        unit: cleanReal(c.unit || gLines[0]?.unit || "BAG").toUpperCase(),
        grossKg: q4(num(c.gross_weight || c.grossKg)),
        netKg: q4(num(c.net_weight || c.netKg)),
      }));

      const items = gLines.map((l: Row, i: number) => {
        const qty = num(l.qty || l.quantity);
        const rate = canViewFinancials ? num(l.price || l.unitPrice) : 0;
        return {
          srNo: i + 1,
          description: [cleanReal(l.goodsName || l.goods), cleanReal(l.brand), cleanReal(l.size)]
            .filter(Boolean)
            .join(" · ") || "Goods",
          hsCode: cleanReal(l.hsCode || l.hs_code) || "—",
          rate,
          quantity: qty,
          units: cleanReal(l.unit || "BAG").toUpperCase(),
          amount: canViewFinancials ? q2(num(l.amount) || qty * rate) : 0,
          netWeight: num(l.netWeight || l.netKg),
          grossWeight: num(l.grossWeight || l.grossKg),
        };
      });

      const sanitizedRecord = canViewFinancials ? po : redactSalesFx(po, false);

      return {
        entryKind: "purchase_booking" as const,
        txnKind: "purchase" as const,
        source: "purchase_order" as const,
        record: sanitizedRecord,
        scope: {
          countryId: po.country_id ?? null,
          countryBranchId: po.country_branch_id ?? null,
          cityBranchId: po.city_branch_id ?? null,
          countryName: str(row.country_name),
          branchName: str(row.branch_name),
        },
        loadingSlip: {
          companyName: company.companyName,
          companyAddress: company.address,
          companyPhone: company.phone,
          companyEmail: company.email,
          companyWebsite: company.website,
          companyLogoUrl: company.logoUrl,
          invoiceNo: cleanReal(chosenLoad?.loading_record_no || po.purchase_order_no),
          invoiceDate: formatStatementDate(dateIso(chosenLoad?.loaded_at || po.created_at)),
          referenceNo: cleanReal(po.purchase_order_no),
          referenceDate: formatStatementDate(dateIso(form.bookingDate || po.created_at)),
          exporterName:
            cleanReal(rpParties.shipper?.name || form.salesCompanyName || form.salesAccountName) || "—",
          exporterAddress: cleanReal(rpParties.shipper?.address || form.salesCompanyAddress),
          consigneeName: cleanReal(rpParties.consignee?.name || company.companyName) || "—",
          consigneeAddress: cleanReal(rpParties.consignee?.address || company.address),
          notifyParty: cleanReal(rpParties.notifyParty?.name || form.notifyParty) || "",
          originCountry: cleanReal(chosenLoad?.origin_country || form.loadingCountry || gLines[0]?.origin) || "—",
          destinationCountry: cleanReal(chosenLoad?.destination_country || form.receivingCountry) || "—",
          portOfLoading: cleanReal(chosenLoad?.loading_port || form.loadingPort) || "—",
          portOfDischarge: cleanReal(chosenLoad?.destination_port || form.receivingPort) || "—",
          finalDestination: cleanReal(chosenLoad?.destination_port || str(row.branch_name)) || "—",
          containerNo:
            containers.map((c) => c.containerNo).filter((c) => c !== "—").join(", ") ||
            cleanReal(chosenLoad?.container_no) ||
            "—",
          vesselFlightNo: cleanReal(chosenLoad?.vessel_name || form.shipType),
          items,
          totalQuantity: items.reduce((s, it) => s + it.quantity, 0),
          totalNetWeight: items.reduce((s, it) => s + (it.netWeight || 0), 0),
          totalGrossWeight: items.reduce((s, it) => s + (it.grossWeight || 0), 0),
          totalAmount: canViewFinancials ? items.reduce((s, it) => s + it.amount, 0) : 0,
          currency: canViewFinancials ? str(po.currency_code || company.baseCurrency) : "",
          amountInWords: "",
          remarks: cleanReal(form.remarks || form.narration),
          containers,
          blNo: cleanReal(chosenLoad?.bl_no) || "—",
          loadingNo: cleanReal(chosenLoad?.loading_record_no) || "—",
          loadingDate: formatStatementDate(dateIso(chosenLoad?.loaded_at || form.loadingDate)),
          arrivalDate: formatStatementDate(dateIso(form.receivingDate)),
        },
      };
    }

    if (params.entryKind === "local_purchase") {
      const [row] = await sql`
        SELECT lp.id::text AS id, to_jsonb(lp) AS raw_json,
               c.name AS country_name,
               coalesce(cib.name, cib.city_name, cb.name, '') AS branch_name
        FROM public.local_purchases lp
        LEFT JOIN public.countries c ON c.id = lp.country_id
        LEFT JOIN public.country_branches cb ON cb.id = lp.country_branch_id
        LEFT JOIN public.city_branches cib ON cib.id = lp.city_branch_id
        WHERE lp.id = ${params.entryId}::uuid AND lp.deleted_at IS NULL
        LIMIT 1
      `;
      if (!row) throw new ApiClientError("Local purchase not found.", { status: 404, code: "NOT_FOUND" });
      const lp = parseJsonish(row.raw_json) ?? {};
      authorizeApiScope(session, {
        resource: "purchases",
        action: "read",
        countryId: lp.country_id ?? null,
        countryBranchId: lp.country_branch_id ?? null,
        cityBranchId: lp.city_branch_id ?? null,
      });
      if (!recordInSessionScope(session, lp)) {
        throw new ApiClientError("Not authorized for this branch.", { status: 403, code: "FORBIDDEN" });
      }
      const company = await resolveBranchBrandingServer(
        sql,
        {
          countryId: lp.country_id ?? null,
          countryBranchId: lp.country_branch_id ?? null,
          cityBranchId: lp.city_branch_id ?? null,
          countryName: str(row.country_name),
          branchName: str(row.branch_name),
        },
        params.lang,
      );
      const qty = num(lp.numbers || lp.quantity_kgs);
      const unit = cleanReal(lp.quantity_name || "BAG").toUpperCase();
      const containers: PsContainerItem[] = cleanReal(lp.truck_no)
        ? [
            {
              no: 1,
              containerNo: cleanReal(lp.truck_no),
              seal: "—",
              size: "TRUCK",
              qty,
              unit,
              grossKg: num(lp.total_gross_weight),
              netKg: num(lp.net_weight),
            },
          ]
        : [];

      return {
        entryKind: "local_purchase" as const,
        txnKind: "purchase" as const,
        source: "local_purchase" as const,
        record: lp,
        scope: {
          countryId: lp.country_id ?? null,
          countryBranchId: lp.country_branch_id ?? null,
          cityBranchId: lp.city_branch_id ?? null,
          countryName: str(row.country_name),
          branchName: str(row.branch_name),
        },
        loadingSlip: {
          companyName: company.companyName,
          companyAddress: company.address,
          companyPhone: company.phone,
          companyEmail: company.email,
          companyWebsite: company.website,
          companyLogoUrl: company.logoUrl,
          invoiceNo: cleanReal(lp.manual_bill_no || lp.contract_no || lp.lot_no),
          invoiceDate: formatStatementDate(dateIso(lp.created_at)),
          referenceNo: cleanReal(lp.lot_no),
          referenceDate: formatStatementDate(dateIso(lp.created_at)),
          exporterName: cleanReal(lp.supplier_name) || "—",
          exporterAddress: "",
          consigneeName: company.companyName,
          consigneeAddress: company.address,
          notifyParty: "",
          originCountry: cleanReal(lp.origin_country_name || row.country_name) || "—",
          destinationCountry: str(row.country_name) || "—",
          portOfLoading: "Local",
          portOfDischarge: cleanReal(lp.warehouse_name || row.branch_name) || "—",
          finalDestination: cleanReal(lp.warehouse_name || row.branch_name) || "—",
          containerNo: cleanReal(lp.truck_no) || "—",
          vesselFlightNo: "Road",
          items: [
            {
              srNo: 1,
              description: [cleanReal(lp.goods_name), cleanReal(lp.brand), cleanReal(lp.size)].filter(Boolean).join(" · "),
              hsCode: "—",
              rate: canViewFinancials ? num(lp.rate || lp.unit_price) : 0,
              quantity: qty,
              units: unit,
              amount: canViewFinancials ? num(lp.total_amount || lp.net_amount) : 0,
              netWeight: num(lp.net_weight),
              grossWeight: num(lp.total_gross_weight),
            },
          ],
          totalQuantity: qty,
          totalNetWeight: num(lp.net_weight),
          totalGrossWeight: num(lp.total_gross_weight),
          totalAmount: canViewFinancials ? num(lp.total_amount || lp.net_amount) : 0,
          currency: canViewFinancials ? company.baseCurrency : "",
          amountInWords: "",
          remarks: cleanReal(lp.remarks),
          containers,
          blNo: "—",
          loadingNo: cleanReal(lp.lot_no) || "—",
          loadingDate: formatStatementDate(dateIso(lp.created_at)),
          arrivalDate: formatStatementDate(dateIso(lp.created_at)),
        },
      };
    }

    // sales_order
    const [row] = await sql`
      SELECT s.id::text AS id, to_jsonb(s) AS raw_json,
             c.name AS country_name,
             coalesce(cib.name, cib.city_name, cb.name, '') AS branch_name
      FROM public.sales_orders s
      LEFT JOIN public.countries c ON c.id = s.country_id
      LEFT JOIN public.country_branches cb ON cb.id = s.country_branch_id
      LEFT JOIN public.city_branches cib ON cib.id = s.city_branch_id
      WHERE s.id = ${params.entryId}::uuid AND s.deleted_at IS NULL
      LIMIT 1
    `;
    if (!row) throw new ApiClientError("Sales entry not found.", { status: 404, code: "NOT_FOUND" });
    const so = parseJsonish(row.raw_json) ?? {};
    authorizeApiScope(session, {
      resource: "sales",
      action: "read",
      countryId: so.country_id ?? null,
      countryBranchId: so.country_branch_id ?? null,
      cityBranchId: so.city_branch_id ?? null,
    });
    if (!recordInSessionScope(session, so)) {
      throw new ApiClientError("Not authorized for this branch.", { status: 403, code: "FORBIDDEN" });
    }

    const slRows = await sql`
      SELECT id::text AS id, entry_no, container_number, container_type, loading_date, received_date, details, goods
      FROM public.sales_loading_records
      WHERE sales_order_id = ${params.entryId}::uuid
      ORDER BY loading_date ASC, entry_no ASC
    `.catch(() => [] as Row[]);

    const company = await resolveBranchBrandingServer(
      sql,
      {
        countryId: so.country_id ?? null,
        countryBranchId: so.country_branch_id ?? null,
        cityBranchId: so.city_branch_id ?? null,
        countryName: str(row.country_name),
        branchName: str(row.branch_name),
      },
      params.lang,
    );

    const fd = parseJsonish(so.form_data) ?? {};
    const form = parseJsonish(fd.form) ?? {};
    const gLines: Row[] = Array.isArray(fd.goodsEntries)
      ? fd.goodsEntries
      : Array.isArray(fd.items)
        ? fd.items
        : [];
    const leadSl = slRows[0];
    const slDetails = parseJsonish(leadSl?.details) ?? {};
    const slParties = parseJsonish(slDetails.parties) ?? {};

    const containers: PsContainerItem[] = slRows.map((sl: Row, idx: number) => {
      const det = parseJsonish(sl.details) ?? {};
      const gArr = Array.isArray(parseJsonish(sl.goods)) ? parseJsonish(sl.goods) : [];
      const qtySum = gArr.reduce((acc: number, g: Row) => acc + num(g.quantity || g.qty), 0);
      const grossSum = gArr.reduce((acc: number, g: Row) => acc + num(g.gross_weight || g.grossKg), 0);
      const netSum = gArr.reduce((acc: number, g: Row) => acc + num(g.net_weight || g.netKg), 0);
      return {
        no: idx + 1,
        containerNo: cleanReal(sl.container_number || det.containerNo) || "—",
        seal: cleanReal(det.seal || det.seal_number || det.sealNo) || "—",
        size: cleanReal(sl.container_type || det.containerSize || det.size) || "—",
        qty: q4(qtySum || num(det.quantity)),
        unit: cleanReal(gArr[0]?.unit || gLines[0]?.unit || "BOX").toUpperCase(),
        grossKg: q4(grossSum || num(det.grossWeight)),
        netKg: q4(netSum || num(det.netWeight)),
      };
    });

    const items = (gLines.length > 0 ? gLines : [{ goodsName: so.product_summary, qty: so.quantity, netWeight: so.total_weight }]).map(
      (l: Row, idx: number) => {
        const qty = num(l.qty || l.quantity || so.quantity);
        const rate = canViewFinancials ? num(l.price || l.unitPrice || l.rate) : 0;
        return {
          srNo: idx + 1,
          description: [cleanReal(l.goodsName || l.goods || so.product_summary), cleanReal(l.brand), cleanReal(l.size)]
            .filter(Boolean)
            .join(" · ") || "Goods",
          hsCode: cleanReal(l.hsCode || l.hs_code) || "—",
          rate,
          quantity: qty,
          units: cleanReal(l.unit || "BOX").toUpperCase(),
          amount: canViewFinancials ? q2(num(l.amount) || qty * rate || num(so.order_total)) : 0,
          netWeight: num(l.netWeight || l.netKg || so.total_weight),
          grossWeight: num(l.grossWeight || l.grossKg || so.total_weight),
        };
      },
    );

    const loadingNo = leadSl?.entry_no ? `LE-${String(leadSl.entry_no).padStart(6, "0")}` : cleanReal(form.loadingNo);

    return {
      entryKind: "sales_order" as const,
      txnKind: "sales" as const,
      source: "sales_order" as const,
      record: redactSalesFx(so, canViewFinancials),
      scope: {
        countryId: so.country_id ?? null,
        countryBranchId: so.country_branch_id ?? null,
        cityBranchId: so.city_branch_id ?? null,
        countryName: str(row.country_name),
        branchName: str(row.branch_name),
      },
      loadingSlip: {
        companyName: company.companyName,
        companyAddress: company.address,
        companyPhone: company.phone,
        companyEmail: company.email,
        companyWebsite: company.website,
        companyLogoUrl: company.logoUrl,
        invoiceNo: cleanReal(loadingNo || so.sales_order_no),
        invoiceDate: formatStatementDate(dateIso(leadSl?.loading_date || so.order_date)),
        referenceNo: cleanReal(so.sales_order_no),
        referenceDate: formatStatementDate(dateIso(so.order_date)),
        exporterName: cleanReal(slParties.shipper?.name || company.companyName) || "—",
        exporterAddress: cleanReal(slParties.shipper?.address || company.address),
        consigneeName: cleanReal(slParties.consignee?.name || so.customer_name || form.customerName) || "—",
        consigneeAddress: cleanReal(slParties.consignee?.address || form.customerAddress),
        notifyParty: cleanReal(slParties.notifyParty?.name || slDetails.notifyParty || form.notifyParty) || "",
        originCountry: cleanReal(slDetails.originCountry || form.originCountry || row.country_name) || "—",
        destinationCountry: cleanReal(slDetails.destinationCountry || form.destinationCountry) || "—",
        portOfLoading: cleanReal(slDetails.loadingPort || form.loadingPort) || "—",
        portOfDischarge: cleanReal(slDetails.dischargePort || form.dischargePort) || "—",
        finalDestination: cleanReal(slDetails.finalDestination || form.destinationCountry) || "—",
        containerNo: containers.map((c) => c.containerNo).filter((c) => c !== "—").join(", ") || "—",
        vesselFlightNo: cleanReal(slDetails.vesselName || form.shipType),
        items,
        totalQuantity: items.reduce((s, it) => s + it.quantity, 0),
        totalNetWeight: items.reduce((s, it) => s + (it.netWeight || 0), 0),
        totalGrossWeight: items.reduce((s, it) => s + (it.grossWeight || 0), 0),
        totalAmount: canViewFinancials ? items.reduce((s, it) => s + it.amount, 0) : 0,
        currency: canViewFinancials ? str(so.currency_code || company.baseCurrency) : "",
        amountInWords: "",
        remarks: cleanReal(slDetails.remarks || form.remarks),
        containers,
        blNo: cleanReal(slDetails.blNo || slDetails.bl_no || form.blNo) || "—",
        loadingNo: loadingNo || "—",
        loadingDate: formatStatementDate(dateIso(leadSl?.loading_date || so.order_date)),
        arrivalDate: formatStatementDate(dateIso(leadSl?.received_date)),
      },
    };
  });

  if (!out) {
    throw new ApiClientError("Database connection unavailable.", { status: 503, code: "DB_UNAVAILABLE" });
  }
  return out;
}
