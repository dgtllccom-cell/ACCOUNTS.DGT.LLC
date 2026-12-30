/**
 * Global Search Service — ERP-wide search across all modules.
 *
 * Provides server-side full-text search across:
 * - Purchase orders (booking number, manual bill, supplier, buyer, product, container)
 * - Accounts (account name, account number, code)
 * - Ledger entries (voucher number, narration, account)
 * - Roznamcha entries (voucher number, narration)
 * - Customers (name, code, contacts)
 * - Products / Goods (name, code, origin)
 * - Shipping / BL records (BL number, vessel, container number)
 * - Countries, branches, cities
 * - Record translations (multilingual text search)
 *
 * All queries respect session scoping (country / branch / city).
 */

import { filterInvestmentRows } from "@/lib/investment/access";
import { createApiSupabaseClient } from "@/lib/api/supabase";
import type { ErpSession } from "@/lib/auth/session";
import { enforceScopeFilter } from "@/lib/api/scope-middleware";
import { hasRolePermission, isGlobalSession } from "@/lib/permissions/middleware";
import { searchRecordIdsByTranslation } from "@/lib/i18n/localize-records";
import { loadCenterRows } from "@/lib/reports/center-register";
import { CENTER_TYPES } from "@/lib/reports/center-totals";
import { sessionRecordSides } from "@/lib/api/tracking-access";
import { assertCenterRead, sessionReportDomains } from "@/lib/reports/report-access";

export type SearchResultItem = {
  entityType: string;
  entityId: string;
  title: string;
  subtitle: string;
  matchedField: string;
  matchedValue: string;
  link: string;
  /** dictionary key of the entity's label, so the screen shows it in the viewer's language */
  labelKey?: string;
  meta?: Record<string, string>;
};

export type GlobalSearchResult = {
  results: SearchResultItem[];
  total: number;
  query: string;
  modules: string[];
};

type ScopeFilter = {
  countryIds: string[];
  countryBranchIds: string[];
  cityBranchIds: string[];
  isSuperAdmin: boolean;
  session: ErpSession;
};

function buildScopeFilter(session: ErpSession): ScopeFilter {
  return {
    countryIds: session.countryIds || [],
    countryBranchIds: session.countryBranchIds || [],
    cityBranchIds: session.cityBranchIds || [],
    isSuperAdmin: isGlobalSession(session),
    session,
  };
}

function applyScopeToQuery(q: any, scope: ScopeFilter) {
  const out = enforceScopeFilter(q, scope.session);
  // a Shipping Line login only ever finds the shipping line(s) it is bound to
  return out;
}

const NIL = "00000000-0000-0000-0000-000000000000";

function matchesNeedle(value: unknown, needle: string): boolean {
  return String(value ?? "").toLowerCase().includes(needle);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Widen a PostgREST `.or()` filter with the ids whose stored translation (any of the five
 * languages, or the original entry) matches the term, so a name typed in Urdu/Arabic/Farsi/
 * Pashto finds a record saved in English and vice versa. The scope / soft-delete filters are
 * separate AND conditions on the same query, so this can never widen past the caller's scope.
 */
async function orWithTranslatedIds(base: string, table: string, fields: string[], needle: string): Promise<string> {
  const ids = (await searchRecordIdsByTranslation(table, fields, needle, 50)).filter((id) => UUID_RE.test(id));
  return ids.length ? `${base},id.in.(${ids.join(",")})` : base;
}

async function searchPurchaseOrders(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  let q = supabase
    .from("purchase_orders")
    .select("id, purchase_order_no, payment_status, form_data, country_id, country_branch_id, city_branch_id, created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit * 3); // Over-fetch for client filtering

  q = applyScopeToQuery(q, scope);

  const { data, error } = await q;
  if (error || !data) return [];

  const results: SearchResultItem[] = [];
  for (const row of data) {
    const form = row.form_data || {};
    const searchFields: Record<string, string> = {
      "Booking Number": String(row.purchase_order_no || ""),
      "Manual Bill #": String(form.manualBillNo || form.manual_bill_no || ""),
      "Invoice #": String(form.invoiceNo || form.invoice_no || ""),
      "Supplier": String(form.supplierName || form.supplier_name || ""),
      "Buyer": String(form.buyerName || form.buyer_name || ""),
      "Product": String(form.goodsName || form.goods_name || form.productName || ""),
      "Purchase Account": String(form.purchaseAccountName || form.purchase_account_name || ""),
      "Sales Account": String(form.salesAccountName || form.sales_account_name || ""),
      "Status": String(row.payment_status || ""),
      "Container": String(form.containerNo || form.container_no || ""),
    };

    for (const [field, value] of Object.entries(searchFields)) {
      if (value && matchesNeedle(value, needle)) {
        results.push({
          entityType: "purchase_order",
          entityId: row.id,
          title: `PO ${row.purchase_order_no || "—"}`,
          subtitle: `${searchFields["Supplier"] || "Unknown Supplier"} • ${searchFields["Product"] || ""}`.trim(),
          matchedField: field,
          matchedValue: value,
          link: `/dashboard/purchase/purchase-booking-journal-report?id=${row.id}`,
          meta: {
            status: row.payment_status || "",
            date: row.created_at || "",
          },
        });
        break; // One result per entity
      }
    }

    if (results.length >= limit) break;
  }

  return results.slice(0, limit);
}

/**
 * Saved Business and Shipping records through the Reports Center register: orders, local purchases, sales, payments, vouchers, BLs, shipping orders
 * and bills, by number, party, goods, lot, BL, container, truck, vessel, port or GD number. The register applies the login's own country / branch /
 * shipping-line scope and domain, so the search can never show more than the reports do. A result opens that record's document.
 */
async function searchReportRecords(session: ErpSession, needle: string, limit: number): Promise<SearchResultItem[]> {
  const domains = sessionReportDomains(session);
  const found = await Promise.all(
    (["business", "shipping"] as const).filter((d) => domains[d]).map(async (domain) => {
      try { assertCenterRead(session, domain); } catch { return []; } // no report permission: nothing from this domain
      return (await loadCenterRows(session, { domain, search: needle, limit })).rows.slice(0, limit);
    })
  );
  return found.flat().map((r) => {
    const type = CENTER_TYPES.find((t) => t.key === r.type);
    return {
      entityType: r.type, entityId: r.source.id, labelKey: type?.labelKey, title: r.entryNo || r.referenceNo || "—",
      subtitle: [r.party, r.blNumber !== r.entryNo ? r.blNumber : "", r.container, r.truck, r.date].filter(Boolean).join(" • "),
      matchedField: "", matchedValue: "", link: `/dashboard/reports?view=${r.source.table}:${r.source.id}`, meta: { status: r.status, date: r.date }
    };
  });
}

async function searchAccounts(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  let q = supabase
    .from("enterprise_accounts")
    .select("id, name, code, kind, scope, country_id, country_branch_id, city_branch_id")
    .is("deleted_at", null)
    .or(await orWithTranslatedIds(`name.ilike.%${needle}%,code.ilike.%${needle}%`, "enterprise_accounts", ["name"], needle))
    .order("name")
    .limit(limit);

  q = applyScopeToQuery(q, scope);

  const { data, error } = await q;
  if (error || !data) return [];

  return (await filterInvestmentRows(scope.session, "account", data as any[], (r: any) => r.id)).map((row: any) => {
    let matchedField = "Name";
    let matchedValue = row.name || "";
    if (matchesNeedle(row.code, needle)) {
      matchedField = "Code";
      matchedValue = row.code;
    }

    return {
      entityType: "account",
      entityId: row.id,
      title: row.name || "Unnamed Account",
      subtitle: `${row.code || ""} • ${row.kind || ""}`.trim(),
      matchedField,
      matchedValue,
      link: `/dashboard/accounts?id=${row.id}`,
      meta: { scope: row.scope || "", type: row.kind || "" },
    };
  });
}

async function searchCustomers(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  let q = supabase
    .from("customers")
    .select("id, customer_name, company_name, mobile, email, country_id")
    .is("deleted_at", null)
    .or(await orWithTranslatedIds(`customer_name.ilike.%${needle}%,company_name.ilike.%${needle}%,mobile.ilike.%${needle}%,email.ilike.%${needle}%`, "customers", ["customer_name", "company_name", "contact_person"], needle))
    .order("customer_name")
    .limit(limit);

  // Manual scope for customers (only country_id exists)
  if (!scope.isSuperAdmin) {
    const s0 = scope.session;
    const assignedOnly = s0.isShippingScoped || (s0.roles.length > 0 && s0.roles.every((r) => ["agent_user", "shipping_line_user", "staff_user"].includes(r)));
    if (assignedOnly) {
      // customers are a country master with no branch column: an agent / shipping-line / restricted login sees only the customers
      // of orders that are inside ITS OWN scope (its clearing agent or its branch)
      let oq = supabase.from("clearing_customer_orders").select("customer_id").is("deleted_at", null).not("customer_id", "is", null).limit(2000);
      oq = enforceScopeFilter(oq, s0);
      const { data: orderRows } = await oq;
      const ids = [...new Set((orderRows ?? []).map((r: any) => r.customer_id).filter(Boolean))];
      q = q.in("id", ids.length ? ids : [NIL]);
    } else if (scope.countryIds.length > 0) {
      q = q.in("country_id", scope.countryIds);
    } else {
      q = q.eq("id", NIL);
    }
  }

  const { data, error } = await q;
  if (error || !data) return [];

  return data.map((row: any) => ({
    entityType: "customer",
    entityId: row.id,
    title: row.customer_name || "Unnamed Customer",
    subtitle: `${row.company_name || ""} • ${row.mobile || row.email || ""}`.trim(),
    matchedField: matchesNeedle(row.customer_name, needle) ? "Name" : matchesNeedle(row.company_name, needle) ? "Company" : "Contact",
    matchedValue: matchesNeedle(row.customer_name, needle) ? row.customer_name : matchesNeedle(row.company_name, needle) ? row.company_name : (row.mobile || row.email || ""),
    link: `/dashboard/customers?id=${row.id}`,
  }));
}

async function searchShipping(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  let q = supabase
    .from("shipping_bl_records")
    .select("id, bl_number, vessel_name, container_number, loading_port, discharge_port, country_id, country_branch_id, city_branch_id, created_at")
    .is("deleted_at", null)
    .or(`bl_number.ilike.%${needle}%,vessel_name.ilike.%${needle}%,container_number.ilike.%${needle}%`)
    .order("created_at", { ascending: false })
    .limit(limit);

  q = applyScopeToQuery(q, scope);
  if (!scope.isSuperAdmin && scope.session.shippingLineIds?.length) q = q.in("shipping_line_id", scope.session.shippingLineIds);

  const { data, error } = await q;
  if (error || !data) return [];

  return data.map((row: any) => ({
    entityType: "shipping",
    entityId: row.id,
    title: `BL ${row.bl_number || "—"}`,
    subtitle: `${row.vessel_name || ""} • ${row.container_number || ""}`.trim(),
    matchedField: matchesNeedle(row.bl_number, needle) ? "BL Number" : matchesNeedle(row.container_number, needle) ? "Container" : "Vessel",
    matchedValue: matchesNeedle(row.bl_number, needle) ? row.bl_number : matchesNeedle(row.container_number, needle) ? row.container_number : row.vessel_name,
    link: `/dashboard/shipping-line/shipment-report?id=${row.id}`,
  }));
}

async function searchLocations(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  const results: SearchResultItem[] = [];
  const inList = (ids: string[]) => (ids.length ? ids : [NIL]);

  // Search countries
  let countryQ = supabase
    .from("countries")
    .select("id, name, iso2, iso3, currency_code")
    .is("deleted_at", null)
    .or(`name.ilike.%${needle}%,iso2.ilike.%${needle}%,iso3.ilike.%${needle}%`)
    .limit(limit);
  if (!scope.isSuperAdmin) countryQ = countryQ.in("id", inList(scope.countryIds));
  const { data: countries } = await countryQ;

  if (countries) {
    for (const row of countries) {
      results.push({
        entityType: "country",
        entityId: row.id,
        title: row.name || "",
        subtitle: `${row.iso2 || row.iso3 || ""} • ${row.currency_code || ""}`,
        matchedField: matchesNeedle(row.name, needle) ? "Name" : "Code",
        matchedValue: matchesNeedle(row.name, needle) ? row.name : (row.iso2 || row.iso3 || ""),
        link: `/dashboard/branch-management/country/${row.id}`,
      });
    }
  }

  // Search country branches
  let branchQ = supabase
    .from("country_branches")
    .select("id, name, code, country_id")
    .is("deleted_at", null)
    .or(`name.ilike.%${needle}%,code.ilike.%${needle}%`)
    .limit(limit);
  if (!scope.isSuperAdmin) branchQ = branchQ.in("id", inList(scope.countryBranchIds));
  const { data: branches } = await branchQ;

  if (branches) {
    for (const row of branches) {
      results.push({
        entityType: "country_branch",
        entityId: row.id,
        title: row.name || "",
        subtitle: `Branch • ${row.code || ""}`,
        matchedField: matchesNeedle(row.name, needle) ? "Name" : "Code",
        matchedValue: matchesNeedle(row.name, needle) ? row.name : row.code,
        link: row.country_id ? `/dashboard/branch-management/country/${row.country_id}` : "/dashboard/branch-management",
      });
    }
  }

  // Search city branches
  let cityQ = supabase
    .from("city_branches")
    .select("id, name, code, country_branch_id")
    .is("deleted_at", null)
    .or(`name.ilike.%${needle}%,code.ilike.%${needle}%`)
    .limit(limit);
  if (!scope.isSuperAdmin) cityQ = cityQ.in("id", inList(scope.cityBranchIds));
  const { data: cities } = await cityQ;

  if (cities) {
    for (const row of cities) {
      results.push({
        entityType: "city_branch",
        entityId: row.id,
        title: row.name || "",
        subtitle: `City Branch • ${row.code || ""}`,
        matchedField: matchesNeedle(row.name, needle) ? "Name" : "Code",
        matchedValue: matchesNeedle(row.name, needle) ? row.name : row.code,
        link: `/dashboard/branch-management/branch/${row.id}`,
      });
    }
  }

  return results.slice(0, limit);
}

async function searchProducts(
  supabase: any,
  needle: string,
  _scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  const { data, error } = await supabase
    .from("goods")
    .select("id, goods_name, chs_code")
    .is("deleted_at", null)
    .or(await orWithTranslatedIds(`goods_name.ilike.%${needle}%,chs_code.ilike.%${needle}%`, "goods", ["goods_name"], needle))
    .limit(limit);

  if (error || !data) return [];

  return data.map((row: any) => ({
    entityType: "product",
    entityId: row.id,
    title: row.goods_name || "Unnamed Product",
    subtitle: `${row.chs_code || ""}`.trim(),
    matchedField: matchesNeedle(row.goods_name, needle) ? "Name" : "Code",
    matchedValue: matchesNeedle(row.goods_name, needle) ? row.goods_name : row.chs_code,
    link: `/dashboard/new-entry/goods-master?id=${row.id}`,
  }));
}

async function searchRoznamcha(
  supabase: any,
  needle: string,
  scope: ScopeFilter,
  limit: number
): Promise<SearchResultItem[]> {
  let q = supabase
    .from("roznamcha_entries")
    .select("id, voucher_no, narration, type, country_id, country_branch_id, city_branch_id, created_at")
    .is("deleted_at", null)
    .or(`voucher_no.ilike.%${needle}%,narration.ilike.%${needle}%`)
    .order("created_at", { ascending: false })
    .limit(limit);

  q = applyScopeToQuery(q, scope);

  const { data, error } = await q;
  if (error || !data) return [];

  return (await filterInvestmentRows(scope.session, "entry", data as any[], (r: any) => r.id)).map((row: any) => ({
    entityType: "roznamcha",
    entityId: row.id,
    title: `Voucher ${row.voucher_no || "—"}`,
    subtitle: (row.narration || "").substring(0, 80),
    matchedField: matchesNeedle(row.voucher_no, needle) ? "Voucher Number" : "Narration",
    matchedValue: matchesNeedle(row.voucher_no, needle) ? row.voucher_no : row.narration,
    link: `/dashboard/roznamcha?id=${row.id}`,
    meta: { scope: row.type || "" },
  }));
}

// Module list for filtering
const MODULE_MAP: Record<string, string> = {
  purchase_order: "Purchase Orders",
  account: "Accounts",
  customer: "Customers",
  shipping: "Shipping / BL",
  country: "Countries",
  country_branch: "Branches",
  city_branch: "City Branches",
  product: "Products / Goods",
  roznamcha: "Roznamcha / Cash",
  records: "Orders, Bills & Shipments",
};

export async function globalSearch(
  session: ErpSession,
  query: string,
  options: {
    modules?: string[];
    limit?: number;
  } = {}
): Promise<GlobalSearchResult> {
  const needle = query.trim().toLowerCase();
  if (!needle || needle.length < 2) {
    return { results: [], total: 0, query, modules: Object.keys(MODULE_MAP) };
  }

  const supabase = await createApiSupabaseClient();
  const scope = buildScopeFilter(session);
  const perModuleLimit = options.limit || 10;
  const selectedModules = options.modules || Object.keys(MODULE_MAP);

  const searchPromises: Promise<SearchResultItem[]>[] = [];
  // A record of the other side (Business / Shipping) contributes nothing either, whatever permission the role carries.
  const sides = sessionRecordSides(session);
  // A module the login holds no permission for contributes nothing — not even a title (search must not outrun the menu).
  const can = (resource: string) => hasRolePermission(session, resource, "read");

  const readsReports = (domain: "business" | "shipping") => {
    if (!selectedModules.includes("records") || !sessionReportDomains(session)[domain]) return false;
    try { assertCenterRead(session, domain); return true; } catch { return false; }
  };
  // the register already covers purchase orders and BLs; the narrower searches serve a login without report access
  if (selectedModules.includes("purchase_order") && sides.business && can("purchases") && !readsReports("business")) {
    searchPromises.push(searchPurchaseOrders(supabase, needle, scope, perModuleLimit));
  }
  if (selectedModules.includes("records")) {
    searchPromises.push(searchReportRecords(session, needle, perModuleLimit));
  }
  if (selectedModules.includes("account") && can("accounts")) {
    searchPromises.push(searchAccounts(supabase, needle, scope, perModuleLimit));
  }
  if (selectedModules.includes("customer") && can("customers")) {
    searchPromises.push(searchCustomers(supabase, needle, scope, perModuleLimit));
  }
  if (selectedModules.includes("shipping") && sides.shipping && can("shipping_records") && !readsReports("shipping")) {
    searchPromises.push(searchShipping(supabase, needle, scope, perModuleLimit));
  }
  if ((selectedModules.includes("country") || selectedModules.includes("country_branch") || selectedModules.includes("city_branch")) && (can("countries") || can("country_branches") || can("city_branches"))) {
    searchPromises.push(searchLocations(supabase, needle, scope, perModuleLimit));
  }
  if (selectedModules.includes("product") && can("products")) {
    searchPromises.push(searchProducts(supabase, needle, scope, perModuleLimit));
  }
  if (selectedModules.includes("roznamcha") && can("roznamcha")) {
    searchPromises.push(searchRoznamcha(supabase, needle, scope, perModuleLimit));
  }

  const allResults = (await Promise.allSettled(searchPromises))
    .filter((r): r is PromiseFulfilledResult<SearchResultItem[]> => r.status === "fulfilled")
    .flatMap((r) => r.value);

  return {
    results: allResults.slice(0, perModuleLimit * 5),
    total: allResults.length,
    query,
    modules: Object.keys(MODULE_MAP).filter((m) => {
      const resource = ({ purchase_order: "purchases", account: "accounts", customer: "customers", shipping: "shipping_records", country: "countries", country_branch: "country_branches", city_branch: "city_branches", product: "products", roznamcha: "roznamcha" } as Record<string, string>)[m];
      return !resource || can(resource);
    }),
  };
}

export { MODULE_MAP };
