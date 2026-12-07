import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiCreated, apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { companiesService } from "@/lib/services/companies-service";
import { documentScope } from "@/lib/sales/loading-sql";
import { parseJsonish } from "@/lib/stock-journal/model";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/**
 * Sales Loading — bill parties (brief §2): the DR company (under the purchase / DR account), the CR company (under the
 * sales / CR account), the notify parties, and the branch company for the Bill of Loading header. Changing a company here
 * changes only THIS bill, never the account. Operational only — no ledger, no money.
 *   GET  ?orderId=…                → parties + DR / CR accounts with their companies + branch company
 *   GET  ?orderId=…&accountQuery=… → customer accounts (number or name) for "Add notify party", with their companies
 *   PUT  { orderId, drCompanyId?, crCompanyId?, notify? }
 *   POST { orderId, accountId, name, countryId?, cityName? } → new company under that account (duplicates blocked), returned for selection
 */
export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const notifySchema = z.object({
  accountId: uuid, accountNo: z.string().trim().max(80).default(""), accountName: z.string().trim().max(240).default(""),
  companyId: uuid, companyName: z.string().trim().max(240).default(""), location: z.string().trim().max(240).default(""),
});
const putSchema = z.object({
  orderId: uuid, drCompanyId: uuid.nullable().optional(), crCompanyId: uuid.nullable().optional(),
  notify: z.array(notifySchema).max(20).optional(),
}).superRefine((v, ctx) => {
  const ids = (v.notify ?? []).map((n) => n.companyId);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["notify"], message: "duplicate_notify_party" }); // the screen shows its own translated text (sld.e_notify_twice)
});
const postSchema = z.object({ orderId: uuid, accountId: uuid, name: z.string().trim().min(2).max(240), countryId: uuid.optional(), cityName: z.string().trim().max(160).optional() });
const notFound = () => new ApiClientError("This sales booking is not available.", { status: 404, code: "ORDER_NOT_FOUND" });
const noDb = () => new ApiClientError("Sales Loading storage is not configured.", { status: 503, code: "STORAGE_UNAVAILABLE" });
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

type Account = { id: string; no: string; name: string; branch: string; companyId: string | null };
type CompanyLite = { id: string; name: string; country: string; city: string };

async function scopedOrder(sql: any, orderId: string, scope: ReturnType<typeof sessionSqlScope>, lock = false) {
  const [row] = await sql`
    select o.id, o.sales_order_no, o.form_data, o.city_branch_id, o.country_branch_id
    from public.sales_orders o
    where o.id = ${orderId}::uuid and o.deleted_at is null and o.ledger_posting_status in ('posted', 'transferred')
      and (${sqlScopeCondition(sql, scope, "o")}) and (${documentScope(sql, "booking")})
    ${lock ? sql`for update of o` : sql``}`;
  return row as { id: string; sales_order_no: string; form_data: unknown; city_branch_id: string | null; country_branch_id: string | null } | undefined;
}

/** DR = the goods line's purchase account (else the form's), CR = the booking's sales account — as the register shows them. */
function billAccountNumbers(formData: unknown) {
  const data = parseJsonish(formData) || {};
  const form = data.form || {};
  const lines: any[] = Array.isArray(data.goodsEntries) ? data.goodsEntries : [];
  const dr = text(lines.find((g) => text(g?.purchaseAccountNo))?.purchaseAccountNo) || text(form.purchaseAccountNo);
  return { dr, cr: text(form.salesAccountNo) };
}

async function accountByNumber(sql: any, no: string): Promise<Account | null> {
  if (!no) return null;
  const [a] = await sql`
    select ea.id::text as id, coalesce(ea.account_number, ea.code, '') as no, ea.name, ea.company_id::text as company_id,
      coalesce(cb.name, mb.name, '') as branch
    from public.enterprise_accounts ea
    left join public.city_branches cb on cb.id = ea.city_branch_id
    left join public.country_branches mb on mb.id = ea.country_branch_id
    where (ea.account_number = ${no} or ea.code = ${no}) and ea.deleted_at is null
    order by ea.created_at limit 1`;
  return a ? { id: a.id, no, name: a.name, branch: a.branch, companyId: a.company_id } : null;
}

async function accountCompanies(sql: any, accountIds: string[]): Promise<Record<string, CompanyLite[]>> {
  if (!accountIds.length) return {};
  const rows = await sql`
    select x.account_id::text as account_id, c.id::text as id, coalesce(c.legal_name, c.name) as name,
      coalesce(c.country_name, '') as country, coalesce(c.city_name, '') as city
    from (
      select ac.account_id, ac.company_id, ac.created_at from public.account_companies ac where ac.account_id = any(${accountIds}::uuid[])
      union
      select ea.id, ea.company_id, ea.created_at from public.enterprise_accounts ea where ea.id = any(${accountIds}::uuid[]) and ea.company_id is not null
    ) x join public.companies c on c.id = x.company_id and c.deleted_at is null
    order by x.created_at nulls last, name`;
  const out: Record<string, CompanyLite[]> = {};
  for (const r of rows) {
    const list = (out[r.account_id] ??= []);
    if (!list.some((c) => c.id === r.id)) list.push({ id: r.id, name: r.name, country: r.country, city: r.city });
  }
  return out;
}

async function branchCompany(sql: any, cityBranchId: string | null, countryBranchId: string | null) {
  const [row] = await sql`
    select coalesce(c.legal_name, c.name) as name, coalesce(c.address, cb.address, '') as address, c.contacts,
      coalesce(c.tax_number, c.registration_number, '') as trn, coalesce(cb.phone, '') as branch_phone, coalesce(cb.email, '') as branch_email,
      coalesce(c.city_name, '') as city, coalesce(c.country_name, '') as country
    from (select 1) one
    left join public.city_branches cb on cb.id = ${cityBranchId}::uuid
    left join public.country_branches mb on mb.id = ${countryBranchId}::uuid
    left join public.companies c on c.id = coalesce(cb.company_id, mb.company_id) and c.deleted_at is null`;
  if (!row?.name) return null;
  const contacts: Array<{ type?: string; value?: string }> = Array.isArray(row.contacts) ? row.contacts : [];
  const find = (re: RegExp) => text(contacts.find((c) => re.test(String(c?.type ?? "")))?.value);
  return {
    name: row.name, address: [row.address, row.city, row.country].filter(Boolean).join(", "), trn: row.trn,
    phone: find(/phone|mobile|tel|whatsapp/i) || row.branch_phone, email: find(/mail/i) || row.branch_email,
  };
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "read" });
    const orderId = uuid.parse(req.nextUrl.searchParams.get("orderId"));
    const accountQuery = (req.nextUrl.searchParams.get("accountQuery") ?? "").trim().slice(0, 80);
    // Company and account names follow the viewer's ERP language (multilingual contract); codes and numbers stay as stored.
    const lang = (await getRequestLanguage(z.enum(["en", "ur", "ar", "fa", "ps"]).optional().catch(undefined).parse(req.nextUrl.searchParams.get("lang") ?? undefined))) as SupportedLanguage;
    const locCompanies = (list: CompanyLite[]) => localizeRecordNames(list, "companies", "name", lang);
    const locAccounts = <T extends { id: string; name: string }>(list: T[]) => localizeRecordNames(list, "enterprise_accounts", "name", lang);
    const scope = sessionSqlScope(session);
    const result = await withReadPg(async (sql) => {
      const order = await scopedOrder(sql, orderId, scope);
      if (!order) throw notFound();
      if (accountQuery) {
        const like = `%${accountQuery.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
        const accounts = await sql`
          select ea.id::text as id, coalesce(ea.account_number, ea.code, '') as no, ea.name
          from public.enterprise_accounts ea
          where ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")})
            and (ea.account_number ilike ${like} or ea.code ilike ${like} or ea.name ilike ${like})
          order by ea.name limit 12`;
        const companies = await accountCompanies(sql, accounts.map((a: any) => a.id));
        const named = await locAccounts(accounts.map((a: any) => ({ id: String(a.id), no: String(a.no), name: String(a.name ?? "") })));
        return { accounts: await Promise.all(named.map(async (a) => ({ ...a, companies: await locCompanies(companies[a.id] ?? []) }))) };
      }
      const numbers = billAccountNumbers(order.form_data);
      const [dr, cr] = await Promise.all([accountByNumber(sql, numbers.dr), accountByNumber(sql, numbers.cr)]);
      const companies = await accountCompanies(sql, [dr?.id, cr?.id].filter(Boolean) as string[]);
      const [parties] = await sql`select dr_company_id::text as dr_company_id, cr_company_id::text as cr_company_id, notify_parties
        from public.sales_loading_bill_parties where sales_order_id = ${orderId}::uuid`;
      const pick = (account: Account | null, chosen: string | null | undefined) => {
        const list = account ? companies[account.id] ?? [] : [];
        return chosen && list.some((c) => c.id === chosen) ? chosen : account?.companyId && list.some((c) => c.id === account.companyId) ? account.companyId : list[0]?.id ?? null;
      };
      const side = async (account: Account | null, chosen: string | null | undefined) => {
        if (!account) return null;
        const [named] = await locAccounts([{ ...account }]);
        return { account: named, companies: await locCompanies(companies[account.id] ?? []), companyId: pick(account, chosen) };
      };
      return {
        dr: await side(dr, parties?.dr_company_id),
        cr: await side(cr, parties?.cr_company_id),
        notify: Array.isArray(parties?.notify_parties) ? parties.notify_parties : [],
        branchCompany: await branchCompany(sql, order.city_branch_id, order.country_branch_id),
      };
    });
    if (!result) throw noDb();
    return apiOk(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return handleApiError(error); }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "update" });
    const body = putSchema.parse(await req.json());
    const scope = sessionSqlScope(session);
    const result = await withLocalPg((sql) => sql.begin(async (tx) => {
      const order = await scopedOrder(tx, body.orderId, scope, true);
      if (!order) throw notFound();
      const numbers = billAccountNumbers(order.form_data);
      const [dr, cr] = await Promise.all([accountByNumber(tx, numbers.dr), accountByNumber(tx, numbers.cr)]);
      const ids = [dr?.id, cr?.id, ...(body.notify ?? []).map((n) => n.accountId)].filter(Boolean) as string[];
      const companies = await accountCompanies(tx, [...new Set(ids)]);
      const belongs = (accountId: string | undefined, companyId: string) => Boolean(accountId && (companies[accountId] ?? []).some((c) => c.id === companyId));
      if (body.drCompanyId && !belongs(dr?.id, body.drCompanyId)) throw new ApiClientError("The DR company must belong to the DR account.", { status: 400, code: "COMPANY_NOT_IN_ACCOUNT" });
      if (body.crCompanyId && !belongs(cr?.id, body.crCompanyId)) throw new ApiClientError("The CR company must belong to the CR account.", { status: 400, code: "COMPANY_NOT_IN_ACCOUNT" });
      for (const n of body.notify ?? []) if (!belongs(n.accountId, n.companyId)) throw new ApiClientError("A notify party company must belong to its account.", { status: 400, code: "COMPANY_NOT_IN_ACCOUNT" });
      const [before] = await tx`select dr_company_id, cr_company_id, notify_parties from public.sales_loading_bill_parties where sales_order_id = ${body.orderId}::uuid for update`;
      const next = {
        dr: body.drCompanyId !== undefined ? body.drCompanyId : before?.dr_company_id ?? null,
        cr: body.crCompanyId !== undefined ? body.crCompanyId : before?.cr_company_id ?? null,
        notify: body.notify ?? before?.notify_parties ?? [],
      };
      await tx`
        insert into public.sales_loading_bill_parties (sales_order_id, dr_company_id, cr_company_id, notify_parties, updated_by, updated_by_name)
        values (${body.orderId}::uuid, ${next.dr}::uuid, ${next.cr}::uuid, ${tx.json(next.notify as never)}, ${session.userId}::uuid, ${session.fullName || session.email || null})
        on conflict (sales_order_id) do update set dr_company_id = excluded.dr_company_id, cr_company_id = excluded.cr_company_id,
          notify_parties = excluded.notify_parties, updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, updated_at = now()`;
      await tx`insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
        values (${session.userId}::uuid, 'sales_loading.bill_parties', 'sales_orders', ${body.orderId}::uuid, ${tx.json((before ?? null) as never)},
          ${tx.json({ dr_company_id: next.dr, cr_company_id: next.cr, notify_parties: next.notify, cityBranchId: order.city_branch_id } as never)})`;
      return { drCompanyId: next.dr, crCompanyId: next.cr, notify: next.notify };
    }));
    if (!result) throw noDb();
    return apiOk(result);
  } catch (error) { return handleApiError(error); }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "update" });
    const body = postSchema.parse(await req.json());
    const scope = sessionSqlScope(session);
    // Check the booking and the account first (and block a duplicate name under the account), then create + link.
    const checked = await withReadPg(async (sql) => {
      if (!(await scopedOrder(sql, body.orderId, scope))) throw notFound();
      const [account] = await sql`select ea.id::text as id, ea.currency as currency_code, ea.country_id::text as country_id, ea.country_branch_id::text as country_branch_id, ea.city_branch_id::text as city_branch_id
        from public.enterprise_accounts ea where ea.id = ${body.accountId}::uuid and ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")})`;
      if (!account) throw new ApiClientError("This account is not available.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
      const existing = (await accountCompanies(sql, [account.id]))[account.id] ?? [];
      if (existing.some((c) => c.name.trim().toLowerCase() === body.name.toLowerCase())) {
        throw new ApiClientError("A company with this name already exists under this account.", { status: 409, code: "DUPLICATE_COMPANY" });
      }
      return account as { id: string; currency_code: string | null; country_id: string | null; country_branch_id: string | null; city_branch_id: string | null };
    });
    if (!checked) throw noDb();
    const companyId = await companiesService.create({
      name: body.name, legalName: null, baseCurrency: (checked.currency_code || "USD").slice(0, 3).toUpperCase(), originalLanguage: "en",
      ownerName: null, ownerPersonId: null, managerPersonId: null, businessType: null,
      countryId: checked.country_id, countryBranchId: checked.country_branch_id, cityBranchId: checked.city_branch_id, isBranchOperative: false,
      addressCountryId: body.countryId ?? null, stateProvinceId: null, districtId: null, cityId: null, areaLocationId: null,
      countryName: null, stateName: null, districtName: null, cityName: body.cityName || null, areaName: null, zipCode: null, address: null,
      contacts: [], registrations: [], contracts: [], ownerIds: [], companyType: "customer", companyStatus: "active",
    } as never, session.userId);
    const linked = await withLocalPg(async (sql) => {
      await sql`insert into public.account_companies (account_id, company_id, created_at) values (${checked.id}::uuid, ${companyId}::uuid, now())`;
      await sql`insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
        values (${session.userId}::uuid, 'sales_loading.company_create', 'companies', ${companyId}::uuid, null,
          ${sql.json({ name: body.name, accountId: checked.id, salesOrderId: body.orderId } as never)})`;
      const [c] = await sql`select id::text as id, coalesce(legal_name, name) as name, coalesce(country_name, '') as country, coalesce(city_name, '') as city from public.companies where id = ${companyId}::uuid`;
      return c as CompanyLite;
    });
    if (!linked) throw noDb();
    return apiCreated({ company: linked });
  } catch (error) { return handleApiError(error); }
}
