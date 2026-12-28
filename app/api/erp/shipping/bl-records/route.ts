import { allocateFormSerials } from "@/lib/services/form-serials";
import { filterInvestmentRows } from "@/lib/investment/access";
import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { isShippingDomainOnly, shippingAccountingDenied } from "@/lib/permissions/shipping-explicit-gate";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { shippingBlRecordCreateSchema, shippingBlRecordUpdateSchema, uuidSchema } from "@/lib/api/erp-validation";
import { authorizeApiScope, enforceScopeFilter, postgrestHierarchyScope } from "@/lib/api/scope-middleware";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { keepHiddenMoney, redactFinancialFields } from "@/lib/purchases/loading-redaction";
import { canAccessOrder } from "@/lib/services/clearing-customer-order-scope";
import { getCustomerOrderById } from "@/lib/services/clearing-customer-order-service";
import { canTouchEntry, ownersForWrite } from "@/lib/shipping/entry-access";
import { calculateBlGoodsItem } from "@/lib/shipping/entry-goods";
import { ENTRY_MODES, MODES, isBusinessLinked, modeFilter, modeOf, totalsOf } from "@/lib/shipping/transport-entries";
import { requireSupabaseData, writeAuditLog } from "@/lib/api/supabase";
import { requireErpSession } from "@/lib/auth/session";
import { sessionRecordSides } from "@/lib/api/tracking-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { localizeRecordFields, localizeJoinedNames } from "@/lib/i18n/localize-records";

/** A BL that carries one of these belongs to a purchase, sale or loading of the Business side. */
const BUSINESS_LINKS = ["purchase_order_id", "sales_order_id", "loading_record_id"];

const querySchema = z.object({
  countryId: uuidSchema.optional(),
  countryBranchId: uuidSchema.optional(),
  cityBranchId: uuidSchema.optional(),
  q: z.string().trim().max(200).optional(),
  // one entry, opened from a handover
  id: uuidSchema.optional(),
  // one of the four registers (BL, Truck, Air, Train Entry); without it every way is returned, as before
  mode: z.enum(ENTRY_MODES).optional(),
  limit: z.coerce.number().int().min(1).max(300).default(100)
});

type Session = Awaited<ReturnType<typeof requireErpSession>>;

const refuse = (session: Session, status: number, key: string, english: string, fill = "") =>
  NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, key as never, english).replace("{no}", fill) } }, { status });

/** The customer order an entry is filled from, or null when this login may not open it. */
async function orderForEntry(session: Session, orderId: string) {
  const order = (await getCustomerOrderById(orderId)) as Record<string, any> | null;
  return order && canAccessOrder(session, order) ? order : null;
}

type QueryResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

async function withTimeout<T>(query: PromiseLike<QueryResult<T>>, label: string, ms = 7000): Promise<QueryResult<T>> {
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

function emptyShippingPayload(session: Session, message?: string) {
  return {
    records: [],
    filters: {
      countries: [],
      countryBranches: [],
      cityBranches: [],
      ledgers: []
    },
    setupRequired: Boolean(message),
    setupMessage: message,
    session: {
      isSuperAdmin: session.isSuperAdmin,
      userId: session.userId,
      fullName: session.fullName,
      roles: session.roles,
      countryIds: session.countryIds,
      countryBranchIds: session.countryBranchIds,
      cityBranchIds: session.cityBranchIds
    }
  };
}

async function resolveEffectiveScope(input: {
  session: Session;
  requested: { countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null };
}) {
  const { session, requested } = input;
  const effectiveCityBranchId = requested.cityBranchId || session.cityBranchIds[0] || null;
  
  if (effectiveCityBranchId) {
    const supabase = createSupabaseAdminClient() as any;
    const row = await requireSupabaseData(
      supabase
        .from("city_branches")
        .select("id, country_id, country_branch_id")
        .eq("id", effectiveCityBranchId)
        .is("deleted_at", null)
        .maybeSingle()
    );
    return {
      countryId: (row as any)?.country_id ?? requested.countryId ?? session.countryIds[0] ?? null,
      countryBranchId: (row as any)?.country_branch_id ?? requested.countryBranchId ?? session.countryBranchIds[0] ?? null,
      cityBranchId: effectiveCityBranchId
    };
  }

  const effectiveCountryBranchId = requested.countryBranchId || session.countryBranchIds[0] || null;
  if (effectiveCountryBranchId) {
    const supabase = createSupabaseAdminClient() as any;
    const row = await requireSupabaseData(
      supabase
        .from("country_branches")
        .select("id, country_id")
        .eq("id", effectiveCountryBranchId)
        .is("deleted_at", null)
        .maybeSingle()
    );
    return {
      countryId: (row as any)?.country_id ?? requested.countryId ?? session.countryIds[0] ?? null,
      countryBranchId: effectiveCountryBranchId,
      cityBranchId: null
    };
  }

  return {
    countryId: requested.countryId || session.countryIds[0] || null,
    countryBranchId: null,
    cityBranchId: null
  };
}

async function loadFilterOptions(session: Session) {
  let supabase: any;
  try {
    supabase = createSupabaseAdminClient() as any;
  } catch {
    return { countries: [], countryBranches: [], cityBranches: [], ledgers: [] };
  }

  let countriesQuery = supabase
    .from("countries")
    .select("id, name, iso2, iso3, currency_code")
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (!session.isSuperAdmin) countriesQuery = countriesQuery.in("id", session.countryIds.length ? session.countryIds : ["00000000-0000-0000-0000-000000000000"]);

  let countryBranchesQuery = supabase
    .from("country_branches")
    .select("id, country_id, name, code, local_currency, status")
    .is("deleted_at", null)
    .order("name", { ascending: true });
  // a branch login's dropdown lists only its own main branch(es), not every main branch of its country
  if (!session.isSuperAdmin && session.countryBranchIds.length && !session.roles.some((r) => r === "country_admin" || r === "country_user" || r === "country_operations_admin")) countryBranchesQuery = countryBranchesQuery.in("id", session.countryBranchIds);
  else if (!session.isSuperAdmin && session.countryIds.length) countryBranchesQuery = countryBranchesQuery.in("country_id", session.countryIds);

  let cityBranchesQuery = supabase
    .from("city_branches")
    .select("id, country_id, country_branch_id, city_name, name, code, local_currency, status")
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (!session.isSuperAdmin && session.cityBranchIds.length) cityBranchesQuery = cityBranchesQuery.in("id", session.cityBranchIds);
  else if (!session.isSuperAdmin && session.countryBranchIds.length) cityBranchesQuery = cityBranchesQuery.in("country_branch_id", session.countryBranchIds);
  else if (!session.isSuperAdmin && session.countryIds.length) cityBranchesQuery = cityBranchesQuery.in("country_id", session.countryIds);

  let ledgersQuery = supabase
    .from("ledgers")
    .select("id, scope, country_id, country_branch_id, city_branch_id, enterprise_account_id, code, name, currency, current_balance, is_active")
    .is("deleted_at", null)
    .order("code", { ascending: true });
  // Ledger options follow the hierarchy scope (own branch + parent-level ledgers, never a sibling branch's).
  { const h = postgrestHierarchyScope(session); if (h) ledgersQuery = ledgersQuery.or(h); }
  // ledger options carry balances: none for a login without financial field access
  if (!session.canViewFinancials) ledgersQuery = ledgersQuery.eq("id", "00000000-0000-0000-0000-000000000000");

  const [countries, countryBranches, cityBranches, ledgers] = await Promise.all([
    withTimeout<any>(countriesQuery.limit(20), "countries"),
    withTimeout<any>(countryBranchesQuery.limit(500), "country branches"),
    withTimeout<any>(cityBranchesQuery.limit(1000), "city branches"),
    withTimeout<any>(ledgersQuery.limit(500), "ledgers")
  ]);

  const ledgerRows = await filterInvestmentRows(session, "account", (ledgers.error ? [] : ledgers.data ?? []) as any[], (l: any) => l.enterprise_account_id);
  const accountIds = [
    ...new Set(
      ledgerRows
        .map((row: any) => row.enterprise_account_id)
        .filter((value: unknown): value is string => typeof value === "string" && value.length > 0)
    )
  ];
  const accountRes = accountIds.length
    ? await withTimeout<any>(
        supabase
          .from("enterprise_accounts")
          .select("id, operational_domain, account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number, name, currency, current_balance")
          .in("id", accountIds)
          .is("deleted_at", null),
        "ledger accounts"
      )
    : { data: [], error: null };
  const accountById = new Map(((accountRes.data ?? []) as any[]).map((row) => [row.id, row] as const));
  // A Shipping-only login only ever receives Shipping-domain accounts here, and a balance only
  // for accounts in its own city branch — never another branch's or a shared account's combined
  // Business+Shipping balance.
  const shippingOnlyLogin = isShippingDomainOnly(session);
  const visibleLedgerRows = shippingOnlyLogin
    ? ledgerRows.filter((row: any) => {
        const dom = row.enterprise_account_id ? accountById.get(row.enterprise_account_id)?.operational_domain : null;
        return dom === "shipping" || dom === "both";
      })
    : ledgerRows;
  const enrichedLedgers = visibleLedgerRows.map((row: any) => {
    const account = row.enterprise_account_id ? accountById.get(row.enterprise_account_id) : null;
    return {
      ...row,
      account_number: account?.account_number ?? row.code,
      manual_reference_number: account?.manual_reference_number ?? null,
      customer_number: account?.customer_number ?? null,
      country_serial_number: account?.country_serial_number ?? null,
      branch_serial_number: account?.branch_serial_number ?? null,
      account_name: account?.name ?? row.name,
      account_currency: account?.currency ?? row.currency,
      account_balance: account?.current_balance ?? row.current_balance,
      ...(shippingOnlyLogin && !((session.cityBranchIds ?? []).includes(row.city_branch_id)) || (shippingOnlyLogin && account?.operational_domain === "both")
        ? { current_balance: null, account_balance: null }
        : {})
    };
  });

  return {
    countries: countries.error ? [] : countries.data ?? [],
    countryBranches: countryBranches.error ? [] : countryBranches.data ?? [],
    cityBranches: cityBranches.error ? [] : cityBranches.data ?? [],
    ledgers: enrichedLedgers
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const query = querySchema.parse({
      countryId: request.nextUrl.searchParams.get("countryId") ?? undefined,
      countryBranchId: request.nextUrl.searchParams.get("countryBranchId") ?? undefined,
      cityBranchId: request.nextUrl.searchParams.get("cityBranchId") ?? undefined,
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      id: request.nextUrl.searchParams.get("id") ?? undefined,
      mode: request.nextUrl.searchParams.get("mode") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined
    });

    if (query.mode) {
      const denied = shippingAccountingDenied(session);
      if (denied) return denied;
    }
    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "read",
      countryId: query.countryId ?? null,
      countryBranchId: query.countryBranchId ?? null,
      cityBranchId: query.cityBranchId ?? null
    });

    let supabase: any;
    try {
      supabase = createSupabaseAdminClient() as any;
    } catch (error) {
      return apiOk(emptyShippingPayload(session, error instanceof Error ? error.message : t(session.preferredLanguage, "ble.err_data_source_unavailable", "Shipping data source unavailable")));
    }
    let recordsQuery = supabase
      .from("shipping_bl_records")
      .select(
        "id, country_id, country_branch_id, city_branch_id, shipping_line_name, shipping_line_id, clearing_agent_id, bl_number, container_number, vessel_name, voyage_number, loading_port, discharge_port, eta, etd, shipment_status, account_number, debit, credit, currency_code, purchase_order_id, sales_order_id, loading_record_id, roznamcha_entry_id, ledger_id, report_payload, created_at, countries(name, iso2, currency_code), country_branches(name, code), city_branches(name, code, city_name), ledgers(code, name, currency), profiles(full_name)"
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (session.isShippingScoped || isClearingMenu(session)) {
      // Shipping-only login: ONLY its own clearing agent's BL records (never country/branch-wide,
      // never untagged). Service-role bypasses RLS, so this API filter is the authoritative gate.
      const agentIds = session.clearingAgentIds.length
        ? session.clearingAgentIds
        : ["00000000-0000-0000-0000-000000000000"];
      recordsQuery = recordsQuery.in("clearing_agent_id", agentIds);
    } else {
      // the shared fail-closed scope (city branch for branch logins, country for country-level logins) — the old filter was
      // country-only, so a Deira login listed every UAE branch's BLs
      recordsQuery = enforceScopeFilter(recordsQuery, session, {
        countryId: query.countryId ?? undefined,
        countryBranchId: query.countryBranchId ?? undefined,
        cityBranchId: query.cityBranchId ?? undefined,
      });
    }
    if (isClearingMenu(session)) recordsQuery = enforceScopeFilter(recordsQuery, session, { countryId: query.countryId, countryBranchId: query.countryBranchId, cityBranchId: query.cityBranchId });
    // a Shipping Line login sees only the shipping line(s) it is bound to
    if (!isGlobalSession(session) && session.shippingLineIds?.length) {
      recordsQuery = recordsQuery.in("shipping_line_id", session.shippingLineIds);
    }
    if (query.mode) {
      recordsQuery = (recordsQuery as any).or(modeFilter(query.mode));
      // a purchase, sale or loading of the Business side never stands in a Shipping register
      for (const link of BUSINESS_LINKS) recordsQuery = recordsQuery.is(link, null);
    }
    else {
      // the shared read: a Business-only login gets the BLs of its purchases, sales and loadings; a Shipping-only login gets the rest
      // (and a business BL only when it was given to a clearing agent)
      const sides = sessionRecordSides(session);
      if (!sides.shipping) recordsQuery = (recordsQuery as any).or(BUSINESS_LINKS.map((c) => `${c}.not.is.null`).join(","));
      else if (!sides.business) recordsQuery = (recordsQuery as any).or(`and(${BUSINESS_LINKS.map((c) => `${c}.is.null`).join(",")}),clearing_agent_id.not.is.null`);
    }
    if (query.id) recordsQuery = recordsQuery.eq("id", query.id);
    // , ( ) " \ and the wildcards are part of the filter language: a search text must not change the filter
    const words = (query.q ?? "").replace(/[,()"\\%*]/g, " ").trim();
    if (words) {
      const like = `"%${words}%"`;
      const columns = [
        "shipping_line_name", "bl_number", "container_number", "vessel_name", "voyage_number", "loading_port", "discharge_port", "account_number",
        "report_payload->>orderNo", "report_payload->>importer", "report_payload->>exporter",
        ...["driverName", "driverPhone", "trailerNo", "hawbNo", "carriedContainer"].map((k) => `report_payload->transport->>${k}`)
      ];
      recordsQuery = (recordsQuery as any).or(columns.map((c) => `${c}.ilike.${like}`).join(","));
    }

    const [recordsResult, filters] = await Promise.all([withTimeout<any>(recordsQuery.limit(query.limit), "shipping records"), loadFilterOptions(session)]);

    if (recordsResult.error) {
      const message = recordsResult.error.message ?? "";
      if (message.includes("shipping_bl_records") && message.includes("schema cache")) {
        return apiOk({
          records: [],
          filters,
          setupRequired: true,
          setupMessage: "shipping_bl_records table is not available yet. Apply supabase/migrations/0017_shipping_bl_records.sql.",
          session: {
            isSuperAdmin: session.isSuperAdmin,
            userId: session.userId,
            fullName: session.fullName,
            roles: session.roles,
            countryIds: session.countryIds,
            countryBranchIds: session.countryBranchIds,
            cityBranchIds: session.cityBranchIds
          }
        });
      }
      return apiOk({
        ...emptyShippingPayload(session, message || "Shipping records are temporarily unavailable."),
        filters
      });
    }

    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    let localizedRecords: any[] = (recordsResult.data ?? []).filter((r: any) => !query.mode || (modeOf(r) === query.mode && !isBusinessLinked(r)));
    try {
      localizedRecords = await localizeRecordFields<any>(localizedRecords, "shipping_bl_records", ["shipping_line_name", "vessel_name"], lang);
      const flat = localizedRecords.map((r: any) => ({
        country_id: r.country_id, countryNameFlat: r.countries?.name,
        country_branch_id: r.country_branch_id, countryBranchNameFlat: r.country_branches?.name,
        city_branch_id: r.city_branch_id, cityBranchNameFlat: r.city_branches?.name,
        ledger_id: r.ledger_id, ledgerNameFlat: r.ledgers?.name
      }));
      const localizedFlat = await localizeJoinedNames<any>(flat, lang, [
        { idField: "country_id", nameField: "countryNameFlat", table: "countries", field: "name" },
        { idField: "country_branch_id", nameField: "countryBranchNameFlat", table: "country_branches", field: "name" },
        { idField: "city_branch_id", nameField: "cityBranchNameFlat", table: "city_branches", field: "name" },
        { idField: "ledger_id", nameField: "ledgerNameFlat", table: "ledgers", field: "name" }
      ]);
      localizedRecords = localizedRecords.map((r: any, i: number) => ({
        ...r,
        countries: r.countries ? { ...r.countries, name: localizedFlat[i].countryNameFlat } : r.countries,
        country_branches: r.country_branches ? { ...r.country_branches, name: localizedFlat[i].countryBranchNameFlat } : r.country_branches,
        city_branches: r.city_branches ? { ...r.city_branches, name: localizedFlat[i].cityBranchNameFlat } : r.city_branches,
        ledgers: r.ledgers ? { ...r.ledgers, name: localizedFlat[i].ledgerNameFlat } : r.ledgers
      }));
    } catch {
      // keep original names on failure
    }

    return apiOk({
      // amounts, ledger links and the posting account are financial: removed for a login without financial field access
      records: redactFinancialFields(localizedRecords, session.canViewFinancials, ["debit", "credit", "account_number", "ledger_id", "ledgers", "roznamcha_entry_id"], ["report_payload"]),
      filters,
      session: {
        isSuperAdmin: session.isSuperAdmin,
        userId: session.userId,
        fullName: session.fullName,
        roles: session.roles,
        countryIds: session.countryIds,
        countryBranchIds: session.countryBranchIds,
        cityBranchIds: session.cityBranchIds
      }
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingAccountingDenied(session);
    if (denied) return denied;
    const body = shippingBlRecordCreateSchema.parse(await request.json());
    if (body.purchaseOrderId || body.salesOrderId || body.loadingRecordId) {
      return refuse(session, 400, "tent.err_business", "Business purchase, sale and loading records do not belong in the Shipping registers.");
    }
    const order = body.orderId ? await orderForEntry(session, body.orderId) : null;
    if (body.orderId && !order) return refuse(session, 403, "tent.err_order", "This customer order cannot be opened by your login.");
    let scope = await resolveEffectiveScope({
      session,
      requested: {
        countryId: body.countryId ?? null,
        countryBranchId: body.countryBranchId ?? null,
        cityBranchId: body.cityBranchId ?? null
      }
    });
    // a login without a branch of its own (Super Admin): the entry belongs to the branch of its order
    if (order && !scope.countryId) scope = { countryId: order.country_id ?? null, countryBranchId: order.country_branch_id ?? null, cityBranchId: order.city_branch_id ?? null };
    const mode = body.transportMode ?? modeOf({ report_payload: body.reportPayload });
    const owners = ownersForWrite(session, { clearingAgentId: body.clearingAgentId, shippingLineId: body.shippingLineId });
    if (order && !owners.clearingAgentId) owners.clearingAgentId = order.clearing_agent_id ?? null;

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "create",
      countryId: scope.countryId,
      countryBranchId: scope.countryBranchId,
      cityBranchId: scope.cityBranchId
    });

    const supabase = createSupabaseAdminClient() as any;
    // an entry without a number of its own gets the next running serial of its branch, like every other bill
    const serials = body.autoNumber ? await allocateFormSerials(`transport_${mode}`, { prefix: MODES[mode].prefix, countryId: scope.countryId, branchKey: scope.cityBranchId ?? scope.countryBranchId }).catch(() => null) : null;
    const payload = {
      country_id: scope.countryId,
      country_branch_id: scope.countryBranchId,
      city_branch_id: scope.cityBranchId,
      // only a sea BL is the order's BL in shipment tracking; the other ways keep the order in report_payload
      order_id: mode === "sea" ? order?.id ?? null : null,
      roznamcha_entry_id: body.roznamchaEntryId ?? null,
      ledger_id: body.ledgerId ?? null,
      clearing_agent_id: owners.clearingAgentId,
      created_by: session.userId,
      shipping_line_name: body.shippingLineName,
      shipping_line_id: owners.shippingLineId,
      bl_number: serials?.branchSerial || body.blNumber,
      container_number: body.containerNumber ?? null,
      vessel_name: body.vesselName ?? null,
      voyage_number: body.voyageNumber ?? null,
      loading_port: body.loadingPort ?? null,
      discharge_port: body.dischargePort ?? null,
      eta: body.eta ?? null,
      etd: body.etd ?? null,
      shipment_status: body.shipmentStatus,
      account_number: body.accountNumber ?? null,
      debit: body.debit,
      credit: body.credit,
      currency_code: body.currencyCode,
      // No dedicated columns yet for importer/exporter/notify-party or the wizard's
      // goods/booking/container-loading details — persisted in report_payload instead
      // of leaving them silently discarded.
      report_payload: {
        ...(body.reportPayload ?? {}),
        // positions are written only through the tracking page, with their writer and time
        tracking: undefined,
        shippingType: MODES[mode].stored,
        orderId: order?.id ?? null,
        orderNo: order?.order_no ?? null,
        ...(serials?.branchSerial ? { serials: { superAdmin: serials.superAdminSerial, country: serials.countrySerial, branch: serials.branchSerial, entry: serials.entrySerial } } : {}),
        carrierRemarks: body.remarks ?? body.reportPayload?.carrierRemarks ?? null,
        importer: body.importer,
        exporter: body.exporter,
        notifyParty: body.notifyParty ?? null
      }
    };

    const { data: inserted, error: insertError } = await supabase.from("shipping_bl_records").insert(payload).select("id, bl_number").single();
    if (insertError?.code === "23505") return refuse(session, 409, "tent.err_number_used", "The number {no} is already used by another entry.", body.blNumber);
    if (insertError) throw new Error(insertError.message);

    void saveVerifiedEnterpriseRecordTranslations({
      recordTable: "shipping_bl_records",
      recordId: (inserted as any).id,
      originalLanguage: session.preferredLanguage ?? "en",
      fields: [
        { fieldName: "shipping_line_name", value: body.shippingLineName, mode: "transliterate" },
        { fieldName: "vessel_name", value: body.vesselName ?? "", mode: "transliterate" }
      ],
      actorId: session.userId,
      source: "auto"
    });

    await writeAuditLog({
      action: "shipping_bl_records.create",
      entityTable: "shipping_bl_records",
      entityId: (inserted as any).id ?? null,
      before: null,
      after: payload,
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiCreated({ recordId: (inserted as any).id, blNumber: (inserted as any).bl_number });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingAccountingDenied(session);
    if (denied) return denied;
    const raw = await request.json();
    const id = uuidSchema.safeParse(raw?.id).data;
    if (!id) return refuse(session, 400, "ble.err_record_id_required", "Record ID is required");

    const supabase = createSupabaseAdminClient() as any;

    // Fetch old record for audit
    const { data: before, error: fetchError } = await supabase
      .from("shipping_bl_records")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null)
      .single();

    if (fetchError || !before || !canTouchEntry(session, before)) return refuse(session, 404, "ble.err_record_not_found", "Record not found");

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "update",
      countryId: before.country_id,
      countryBranchId: before.country_branch_id,
      cityBranchId: before.city_branch_id
    });

    // a status of older days that is not in today's list may stay; only a changed one is checked
    if (raw.shipmentStatus === before.shipment_status) delete raw.shipmentStatus;
    const body = shippingBlRecordUpdateSchema.parse(raw);
    const { shippingLineName, blNumber, containerNumber, vesselName, voyageNumber, loadingPort, dischargePort, eta, etd, shipmentStatus, remarks } = body;
    const owners = ownersForWrite(session, {
      clearingAgentId: body.clearingAgentId !== undefined ? body.clearingAgentId : before.clearing_agent_id,
      shippingLineId: body.shippingLineId !== undefined ? body.shippingLineId : before.shipping_line_id
    });
    // the way of an entry never changes: it would move to another register
    const mode = modeOf(before);
    if (shippingLineName !== undefined && shippingLineName.length < 2 && (shipmentStatus ?? before.shipment_status) !== "draft") return refuse(session, 400, "tent.err_carrier", "Write the carrier before the entry leaves the draft.");
    const newOrderId = body.orderId && body.orderId !== before.report_payload?.orderId ? body.orderId : null;
    const order = newOrderId ? await orderForEntry(session, newOrderId) : null;
    if (newOrderId && !order) return refuse(session, 403, "tent.err_order", "This customer order cannot be opened by your login.");

    const reportPayload = before.report_payload || {};
    let incomingPayload: Record<string, any> = body.reportPayload || {};
    // a login that was not shown the money must not wipe or change it; the lines are worked out again from the kept prices
    if (!session.canViewFinancials && body.reportPayload) {
      incomingPayload = keepHiddenMoney(reportPayload, incomingPayload);
      if (Array.isArray(incomingPayload.goodsItems)) {
        incomingPayload.goodsItems = incomingPayload.goodsItems.map((g: any) => { const { tons: _tons, ...sums } = calculateBlGoodsItem(g); return { ...g, ...sums }; });
        incomingPayload.grandFinalAmount = totalsOf(incomingPayload.goodsItems).finalAmount;
      }
    }
    // the parts of the payload keep the fields this form does not know
    for (const part of ["booking", "containerLoading", "transport"]) {
      if (incomingPayload[part]) incomingPayload = { ...incomingPayload, [part]: { ...(reportPayload[part] ?? {}), ...incomingPayload[part] } };
    }
    const updatedReportPayload = {
      ...reportPayload,
      ...incomingPayload,
      // positions are written only through the tracking page, with their writer and time
      tracking: reportPayload.tracking,
      shippingType: reportPayload.shippingType ?? MODES[mode].stored,
      orderId: order?.id ?? reportPayload.orderId ?? null,
      orderNo: order?.order_no ?? reportPayload.orderNo ?? null,
      ...(body.importer !== undefined ? { importer: body.importer } : {}),
      ...(body.exporter !== undefined ? { exporter: body.exporter } : {}),
      ...(body.notifyParty !== undefined ? { notifyParty: body.notifyParty } : {}),
      carrierRemarks: remarks !== undefined ? remarks : (incomingPayload.carrierRemarks ?? reportPayload.carrierRemarks ?? null)
    };

    const effectiveEta = eta !== undefined ? eta : before.eta;
    const effectiveEtd = etd !== undefined ? etd : before.etd;

    if (effectiveEta && effectiveEtd && new Date(effectiveEta).getTime() < new Date(effectiveEtd).getTime()) {
      return refuse(session, 400, "ble.err_eta_etd", "ETA (Arrival Date) must be on or after ETD (Departure Date)");
    }

    const goodsAmount = !session.canViewFinancials && Array.isArray(body.reportPayload?.goodsItems) && incomingPayload.goodsItems.length ? incomingPayload.grandFinalAmount : undefined;
    const payload = {
      ...(order && mode === "sea" ? { order_id: order.id } : {}),
      ...(session.canViewFinancials
        ? {
            debit: body.debit ?? before.debit,
            credit: body.credit ?? before.credit,
            currency_code: body.currencyCode ?? before.currency_code,
            account_number: body.accountNumber !== undefined ? body.accountNumber : before.account_number,
            ledger_id: body.ledgerId !== undefined ? body.ledgerId : before.ledger_id
          }
        : goodsAmount !== undefined ? { debit: goodsAmount } : {}),
      shipping_line_name: shippingLineName !== undefined ? shippingLineName : before.shipping_line_name,
      shipping_line_id: owners.shippingLineId,
      clearing_agent_id: owners.clearingAgentId,
      bl_number: blNumber !== undefined ? blNumber : before.bl_number,
      container_number: containerNumber !== undefined ? containerNumber : before.container_number,
      vessel_name: vesselName !== undefined ? vesselName : before.vessel_name,
      voyage_number: voyageNumber !== undefined ? voyageNumber : before.voyage_number,
      loading_port: loadingPort !== undefined ? loadingPort : before.loading_port,
      discharge_port: dischargePort !== undefined ? dischargePort : before.discharge_port,
      eta: effectiveEta,
      etd: effectiveEtd,
      shipment_status: shipmentStatus !== undefined ? shipmentStatus : before.shipment_status,
      report_payload: updatedReportPayload,
      updated_at: new Date().toISOString()
    };

    const { data: updated, error: updateError } = await supabase
      .from("shipping_bl_records")
      .update(payload)
      .eq("id", id)
      .select()
      .single();

    if (updateError?.code === "23505") return refuse(session, 409, "tent.err_number_used", "The number {no} is already used by another entry.", blNumber ?? "");
    if (updateError) {
      return NextResponse.json({ ok: false, error: { message: updateError.message } }, { status: 400 });
    }

    if (shippingLineName !== undefined || vesselName !== undefined) {
      void saveVerifiedEnterpriseRecordTranslations({
        recordTable: "shipping_bl_records",
        recordId: id,
        originalLanguage: session.preferredLanguage ?? "en",
        fields: [
          { fieldName: "shipping_line_name", value: payload.shipping_line_name ?? "", mode: "transliterate" },
          { fieldName: "vessel_name", value: payload.vessel_name ?? "", mode: "transliterate" }
        ],
        actorId: session.userId,
        source: "auto"
      });
    }

    await writeAuditLog({
      action: "shipping_bl_records.update",
      entityTable: "shipping_bl_records",
      entityId: id,
      before,
      after: updated,
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    // Auto-sync with canonical shipment tracking
    const orderId = updated.order_id;
    if (orderId) {
      try {
        const { data: legs } = await supabase
          .from("clearing_customer_order_legs")
          .select("id, transport_mode")
          .eq("order_id", orderId)
          .is("deleted_at", null)
          .order("leg_no", { ascending: false });

        // the BL belongs to the order's sea leg, not to a truck leg that comes after it; what the BL leaves empty is not wiped there
        const targetLegId = updated.leg_id || (legs ?? []).find((l: any) => l.transport_mode === "by_sea")?.id || (legs?.length === 1 ? legs[0].id : null);
        if (targetLegId) {
          const known = Object.fromEntries(
            Object.entries({
              vessel_name: payload.vessel_name,
              voyage_number: payload.voyage_number,
              container_number: payload.container_number,
              eta: payload.eta,
              etd: payload.etd,
              port_of_loading: payload.loading_port,
              port_of_discharge: payload.discharge_port
            }).filter(([, v]) => v)
          );
          await supabase
            .from("clearing_customer_order_legs")
            .update({ ...known, updated_at: new Date().toISOString() })
            .eq("id", targetLegId);
        }

        if (before.shipment_status !== payload.shipment_status || before.eta !== payload.eta || before.vessel_name !== payload.vessel_name) {
          let eventCode = "vessel_voyage_change";
          let eventName = "Vessel/Voyage or Schedule Update";
          if (payload.shipment_status === "in_transit") {
            eventCode = "vessel_departed";
            eventName = "Vessel Departed";
          } else if (payload.shipment_status === "arrived") {
            eventCode = "arrived";
            eventName = "Arrived at Port";
          } else if (payload.shipment_status === "delivered") {
            eventCode = "closed";
            eventName = "Delivered & Closed";
          }

          await supabase
            .from("shipment_tracking_events")
            .insert({
              order_id: orderId,
              leg_id: targetLegId,
              event_code: eventCode,
              event_name: eventName,
              // a ship that left is at the port it left from; a changed date or vessel says nothing about where it is
              location_name: (eventCode === "vessel_departed" ? payload.loading_port : eventCode === "vessel_voyage_change" ? null : payload.discharge_port) || null,
              event_time: new Date().toISOString(),
              status: "completed",
              provider_name: payload.shipping_line_name || null,
              vessel_name: payload.vessel_name || null,
              voyage_number: payload.voyage_number || null,
              container_number: payload.container_number || null,
              eta: payload.eta || null,
              remarks: remarks || `Status updated to ${payload.shipment_status}`,
              created_by: session.userId
            });
        }
      } catch (syncErr) {
        console.error("Non-fatal tracking auto-sync error:", syncErr);
      }
    }

    return apiOk({ record: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingAccountingDenied(session);
    if (denied) return denied;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { ok: false, error: { message: t(session.preferredLanguage, "ble.err_record_id_required", "Record ID is required") } },
        { status: 400 }
      );
    }

    const supabase = createSupabaseAdminClient() as any;

    const { data: before, error: fetchError } = await supabase
      .from("shipping_bl_records")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null)
      .single();

    if (fetchError || !before || !canTouchEntry(session, before)) {
      return NextResponse.json(
        { ok: false, error: { message: t(session.preferredLanguage, "ble.err_record_not_found", "Record not found") } },
        { status: 404 }
      );
    }

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "delete",
      countryId: before.country_id,
      countryBranchId: before.country_branch_id,
      cityBranchId: before.city_branch_id
    });

    const now = new Date().toISOString();
    const { error: deleteError } = await supabase
      .from("shipping_bl_records")
      .update({ deleted_at: now, updated_at: now })
      .eq("id", id);

    if (deleteError) {
      return NextResponse.json({ ok: false, error: { message: deleteError.message } }, { status: 400 });
    }

    await writeAuditLog({
      action: "shipping_bl_records.delete",
      entityTable: "shipping_bl_records",
      entityId: id,
      before,
      after: { deleted_at: now },
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ id, deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}

