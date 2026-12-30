import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { auditApiAction } from "@/lib/api/audit";
import { POST as createSingleAccount } from "@/app/api/erp/accounting/accounts/route";
import { POST as createAccountCategory } from "@/app/api/erp/account-categories/route";
import { withLocalPg } from "@/lib/db/local-postgres";
import { accountImportKey } from "@/lib/accounts/account-workbook-import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/erp/accounting/accounts/bulk-create
 *
 * Create MANY chart-of-accounts rows from a reviewed import (New Account -> Scan /
 * Upload Document). The user has already reviewed + edited every row on screen.
 *
 * Each row is created through the SAME single-account endpoint the manual form
 * uses (POST /api/erp/accounting/accounts) - so serial allocation, code
 * prefixing, scope authorisation, validation, RLS and audit are identical and
 * never duplicated here. A row whose code already exists in scope is SKIPPED
 * (counted, not surfaced as an error). Re-running the same import creates no
 * duplicates. Opening balance is always 0 - no journal entry is posted.
 *
 * A row of a structured account list also carries its own branch, category, old account number
 * (manual reference), contacts and five names. The branch decides the country, the currency and
 * Business / Shipping; a category that is missing in that section is added through the same
 * endpoint as the form's "Add Category".
 */

const KINDS = ["asset", "liability", "equity", "income", "expense"] as const;

const rowSchema = z.object({
  code: z.string().trim().min(1).max(120),
  name: z.string().trim().min(2).max(200),
  kind: z.enum(KINDS).default("asset"),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).default("USD"),
  cityBranchId: z.string().uuid().optional().nullable(),
  manualReferenceNumber: z.string().trim().max(120).optional().nullable(),
  categoryCode: z.string().trim().max(50).optional().nullable(),
  categoryName: z.string().trim().max(200).optional().nullable(),
  contacts: z.array(z.object({ type: z.string().max(30), value: z.string().max(200) })).max(10).optional(),
  names: z.object({ en: z.string().max(200), ur: z.string().max(200), ar: z.string().max(200), fa: z.string().max(200), ps: z.string().max(200) }).partial().optional(),
});

const bodySchema = z.object({
  scope: z.enum(["super_admin", "country", "main_branch", "city_branch"]),
  countryId: z.string().uuid().optional().nullable(),
  countryBranchId: z.string().uuid().optional().nullable(),
  cityBranchId: z.string().uuid().optional().nullable(),
  accounts: z.array(rowSchema).min(1).max(500),
});

type ImportRow = z.infer<typeof rowSchema>;
type BranchTarget = { id: string; countryId: string; countryBranchId: string | null; currency: string; domain: "business" | "shipping"; linkedCountries: string[]; existing: Set<string> };

/** Branch master values of a structured row, with the accounts that already carry a manual reference there. */
async function loadBranchTarget(cityBranchId: string): Promise<BranchTarget> {
  const target = await withLocalPg(async (sql) => {
    const rows = await sql`
      select id, country_id, country_branch_id, local_currency, operational_domain
      from public.city_branches where id = ${cityBranchId}::uuid and deleted_at is null limit 1`;
    const branch = rows[0] as any;
    if (!branch) return null;
    const accounts = await sql`
      select manual_reference_number, name from public.enterprise_accounts
      where deleted_at is null and city_branch_id = ${cityBranchId}::uuid and manual_reference_number is not null`;
    const domain = branch.operational_domain === "shipping" ? ("shipping" as const) : ("business" as const);
    // the form links a Shipping account to the operating countries; keep the same default here
    const countries = domain === "shipping"
      ? await sql`select distinct c.id from public.countries c join public.city_branches b on b.country_id = c.id and b.deleted_at is null where c.deleted_at is null`
      : [];
    return {
      id: branch.id as string,
      countryId: branch.country_id as string,
      countryBranchId: (branch.country_branch_id as string | null) ?? null,
      currency: String(branch.local_currency || "").toUpperCase(),
      domain,
      linkedCountries: (countries as any[]).map((c) => String(c.id)),
      existing: new Set((accounts as any[]).map((a) => accountImportKey(cityBranchId, a.manual_reference_number, a.name)))
    };
  });
  if (!target) throw new Error("The branch of this row was not found.");
  if (target.currency.length !== 3) throw new Error("The branch has no local currency.");
  return target;
}

async function ensureCategory(domain: "business" | "shipping", code: string, name: string): Promise<{ id: string; code: string }> {
  const rows = await withLocalPg(async (sql) => sql`
    select id, code from public.account_categories
    where deleted_at is null and is_active and operational_domain = ${domain}
      and (upper(code) = ${code.toUpperCase()} or lower(name) = ${name.toLowerCase()})
    order by (upper(code) = ${code.toUpperCase()}) desc limit 1`);
  const found = (rows as any)?.[0];
  if (found) return { id: found.id, code: found.code };
  const res = await createAccountCategory(new NextRequest("http://internal/api/erp/account-categories", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, code, operationalDomain: domain })
  }));
  const json: any = await res.json().catch(() => ({}));
  const category = json?.data?.category;
  if (!res.ok || !category?.id) throw new Error(json?.error?.message || "The account category could not be added.");
  return { id: category.id, code: category.code };
}

/** Body of the single-account endpoint for a structured row, or null when the account is already there. */
async function structuredBody(
  acc: ImportRow & { cityBranchId: string },
  branches: Map<string, BranchTarget>,
  categories: Map<string, { id: string; code: string }>
) {
  let branch = branches.get(acc.cityBranchId);
  if (!branch) { branch = await loadBranchTarget(acc.cityBranchId); branches.set(acc.cityBranchId, branch); }
  const rowKey = accountImportKey(branch.id, acc.manualReferenceNumber, acc.name);
  if (acc.manualReferenceNumber && branch.existing.has(rowKey)) return null;
  let category: { id: string; code: string } | null = null;
  if (acc.categoryCode) {
    const categoryKey = `${branch.domain}|${acc.categoryCode.toUpperCase()}`;
    category = categories.get(categoryKey) ?? null;
    if (!category) { category = await ensureCategory(branch.domain, acc.categoryCode, acc.categoryName || acc.categoryCode); categories.set(categoryKey, category); }
  }
  const names = acc.names ?? {};
  return {
    rowKey,
    branch,
    body: {
      scope: "city_branch",
      operationalDomain: branch.domain,
      countryId: branch.countryId,
      countryBranchId: branch.countryBranchId ?? undefined,
      cityBranchId: branch.id,
      code: "AUTO",
      name: acc.name,
      nameTranslations: Object.keys(names).length ? { values: names, verified: true } : undefined,
      manualReferenceNumber: acc.manualReferenceNumber || null,
      category: category?.code ?? null,
      categoryId: category?.id ?? null,
      kind: acc.kind,
      currency: branch.currency,
      openingBalance: 0,
      isControlAccount: category?.code === "B",
      contacts: acc.contacts ?? [],
      linkedCountries: branch.linkedCountries
    }
  };
}

function isDuplicateError(msg: string): boolean {
  return /duplicate|already exist|unique|23505/i.test(msg);
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const input = await request.json();
    const body = bodySchema.parse(input);

    authorizeApiScope(session, {
      resource: "accounts",
      action: "create",
      countryId: body.countryId ?? undefined,
      countryBranchId: body.countryBranchId ?? undefined,
      cityBranchId: body.cityBranchId ?? undefined,
    });

    const allStructured = body.accounts.every((a) => a.cityBranchId);
    const scopeOk = allStructured ||
      (body.scope === "super_admin" && !body.countryId && !body.countryBranchId && !body.cityBranchId) ||
      (body.scope === "country" && !!body.countryId && !body.countryBranchId && !body.cityBranchId) ||
      (body.scope === "main_branch" && !!body.countryBranchId && !body.cityBranchId) ||
      (body.scope === "city_branch" && !!body.cityBranchId);
    if (!scopeOk) return apiError("VALIDATION", "The selected scope does not match the country / branch fields.", 400);

    const created: Array<{ code: string; name: string; issuedCode?: string }> = [];
    const skipped: Array<{ code: string; name: string; reason: string }> = [];
    const failed: Array<{ code: string; name: string; error: string }> = [];
    const seen = new Set<string>();
    const branches = new Map<string, BranchTarget>();
    const categories = new Map<string, { id: string; code: string }>();

    for (const acc of body.accounts) {
      const key = `${acc.cityBranchId ?? ""}|${acc.code.toLowerCase()}|${acc.name.toLowerCase()}`;
      if (seen.has(key)) { skipped.push({ code: acc.code, name: acc.name, reason: "duplicate row in this import" }); continue; }
      seen.add(key);

      let structured: Awaited<ReturnType<typeof structuredBody>> = null;
      if (acc.cityBranchId) {
        try {
          structured = await structuredBody({ ...acc, cityBranchId: acc.cityBranchId }, branches, categories);
        } catch (e) {
          failed.push({ code: acc.code, name: acc.name, error: (e as Error).message });
          continue;
        }
        if (!structured) { skipped.push({ code: acc.code, name: acc.name, reason: "already exists in this branch" }); continue; }
      }

      const singleBody = structured?.body ?? {
        scope: body.scope,
        countryId: body.countryId ?? undefined,
        countryBranchId: body.countryBranchId ?? undefined,
        cityBranchId: body.cityBranchId ?? undefined,
        code: acc.code,
        name: acc.name,
        kind: acc.kind,
        currency: acc.currency,
        openingBalance: 0,
        isControlAccount: false,
      };

      try {
        const subReq = new NextRequest("http://internal/api/erp/accounting/accounts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(singleBody),
        });
        const res = await createSingleAccount(subReq);
        const json: any = await res.json().catch(() => ({}));
        if (res.ok) {
          const acct = json?.data?.account ?? json?.data ?? {};
          created.push({ code: acc.code, name: acc.name, issuedCode: acct.accountCode ?? acct.code ?? acct.issuedCode });
          structured?.branch.existing.add(structured.rowKey);
        } else {
          const msg = json?.error?.message || json?.error || ("HTTP " + res.status);
          if (isDuplicateError(String(msg))) skipped.push({ code: acc.code, name: acc.name, reason: structured ? String(msg) : "already exists in this scope" });
          else failed.push({ code: acc.code, name: acc.name, error: String(msg) });
        }
      } catch (e) {
        const msg = (e as Error).message;
        if (isDuplicateError(msg)) skipped.push({ code: acc.code, name: acc.name, reason: "already exists in this scope" });
        else failed.push({ code: acc.code, name: acc.name, error: msg });
      }
    }

    await auditApiAction(request, {
      action: "accounts.bulk_create",
      entityTable: "enterprise_accounts",
      after: {
        scope: body.scope,
        countryId: body.countryId,
        countryBranchId: body.countryBranchId,
        cityBranchId: body.cityBranchId,
        requested: body.accounts.length,
        created: created.length,
        skipped: skipped.length,
        failed: failed.length,
      },
    }).catch(() => {});

    return apiOk({
      requested: body.accounts.length,
      createdCount: created.length,
      skippedCount: skipped.length,
      failedCount: failed.length,
      created,
      skipped,
      failed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
