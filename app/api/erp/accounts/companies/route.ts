import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { accountCompanies } from "@/lib/accounts/account-companies";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";

/**
 * GET ?code=<account number or code> — the companies linked to ONE account (account_companies, its own company and the
 * Account Setup links), for the pencil next to "Company" on the Purchase / Sales Booking account cards. Read only;
 * the account must be in the user's purchase or sales scope.
 */
export const dynamic = "force-dynamic";

const text = (v: unknown) => (v == null ? "" : String(v).trim());
function contactOf(contacts: unknown, keys: string[]): string {
  const list = Array.isArray(contacts) ? contacts : [];
  for (const c of list as Array<Record<string, unknown>>) {
    const kind = text(c?.type ?? c?.kind ?? c?.label).toLowerCase();
    if (keys.some((k) => kind.includes(k))) { const v = text(c?.value ?? c?.number ?? c?.email); if (v) return v; }
  }
  return "";
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const code = z.string().trim().min(1).max(120).parse(req.nextUrl.searchParams.get("code") ?? "");
    const lang = await getRequestLanguage(req.nextUrl.searchParams.get("lang"));
    const out = await withReadPg(async (sql) => {
      const [a] = await sql`
        select ea.id::text as id, ea.company_id::text as company_id, ea.country_id, ea.country_branch_id, ea.city_branch_id
        from public.enterprise_accounts ea
        where (ea.code = ${code} or ea.account_number = ${code}) and ea.deleted_at is null
        order by (ea.code = ${code}) desc, ea.created_at limit 1`;
      if (!a) throw new ApiClientError("Account not found.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
      const where = { countryId: a.country_id ?? undefined, countryBranchId: a.country_branch_id ?? undefined, cityBranchId: a.city_branch_id ?? null };
      try { authorizeApiScope(session, { resource: "purchases", action: "read", ...where }); }
      catch { authorizeApiScope(session, { resource: "sales", action: "read", ...where }); }
      const linked = (await accountCompanies(sql, [a.id]))[a.id] ?? [];
      if (!linked.length) return { companies: [], defaultCompanyId: null };
      const rows = await sql`select id::text as id, address, contacts from public.companies where id = any(${linked.map((c) => c.id)}::uuid[])`;
      const extra = new Map((rows as unknown as Array<{ id: string; address: unknown; contacts: unknown }>).map((r) => [r.id, r]));
      const named = await localizeRecordNames(linked.map((c) => ({ ...c })), "companies", "name", lang).catch(() => linked);
      const companies = named.map((c) => {
        const r = extra.get(c.id);
        return {
          id: c.id, name: c.name,
          address: [text(r?.address), c.city, c.country].filter(Boolean).reduce((line: string, part: string) => (line.toLowerCase().includes(part.toLowerCase()) ? line : line ? `${line}, ${part}` : part), ""),
          phone: contactOf(r?.contacts, ["mobile", "phone", "office", "whatsapp", "landline"]),
        };
      });
      const defaultCompanyId = a.company_id && companies.some((c) => c.id === a.company_id) ? a.company_id : companies[0]?.id ?? null;
      return { companies, defaultCompanyId };
    });
    if (!out) throw new ApiClientError("Database unavailable.", { status: 503, code: "DATABASE_UNAVAILABLE" });
    return apiOk(out, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
