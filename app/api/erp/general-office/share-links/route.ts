/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Internal authenticated API: /api/erp/general-office/share-links
 *
 * GET    → List all share links for the current user (or all, for admins)
 * POST   → Create a new share link
 * DELETE → Revoke a link by ID
 */

import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { rethrowIfNextControlFlow } from "@/lib/api/response";
import { hasHrRole, hrScopeFromSession } from "@/lib/services/hr-api";

export const dynamic = "force-dynamic";

const VALID_FORM_TYPES = ["customer", "employee", "company", "agent", "account_kyc"] as const;
const VALID_EXPIRY_HOURS = [24, 48, 72, 168, 336, 720, 0] as const; // 0 = never

function ok(data: unknown, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}
function err(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

// ─── GET ──────────────────────────────────────────────────────────────────────

export async function GET(_request: NextRequest) {
  try {
    const session = await requireErpSession();
    // Role-scoped list (the old ?all=true let any login list every link and its submitted data):
    //   Super Admin → every link · country roles → links of their countries · branch roles → their branch · others → their own links.
    const scope = hrScopeFromSession(session);
    const hrReader = hasHrRole(session, "read");

    const links = await withLocalPg(async (sql) => {
      const where = scope.countryIds === null
        ? sql`TRUE`
        : !hrReader
          ? sql`l.created_by = ${session.userId}`
          : scope.branchCityIds
            ? sql`(l.created_by = ${session.userId} OR l.city_branch_id = ANY(${scope.branchCityIds}))`
            : sql`(l.created_by = ${session.userId} OR l.country_id = ANY(${scope.countryIds}))`;
      return sql<any[]>`
        select l.*, co.name as country_name, coalesce(cb.name, mb.name) as branch_name
        from external_form_links l
        left join public.countries co on co.id = l.country_id
        left join public.city_branches cb on cb.id = l.city_branch_id
        left join public.country_branches mb on mb.id = l.country_branch_id
        where ${where}
        order by l.created_at desc
        limit 500
      `.catch((e: any) => { if (/external_form_links/.test(String(e?.message)) && /does not exist/.test(String(e?.message))) return []; throw e; });
    });

    // Auto-expire stale links without a separate job
    const now = new Date();
    const processed = (links ?? []).map((link) => {
      if (
        link.status === "active" &&
        link.expires_at &&
        new Date(link.expires_at) < now
      ) {
        return { ...link, status: "expired" };
      }
      return link;
    });

    return ok({ links: processed });
  } catch (e: any) {
    rethrowIfNextControlFlow(e);
    console.error("[Share Links GET]", e);
    return err(e?.message ?? "Server error", 500);
  }
}

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json().catch(() => null);
    if (!body) return err("Invalid request body", 400);

    const formType = body.formType as string;
    if (!VALID_FORM_TYPES.includes(formType as any)) {
      return err(`Invalid form type. Must be one of: ${VALID_FORM_TYPES.join(", ")}`, 400);
    }

    const expiryHours: number = typeof body.expiryHours === "number" ? body.expiryHours : 48; // 48 hours default

    const expiresAt: string | null =
      expiryHours > 0
        ? new Date(Date.now() + expiryHours * 3_600_000).toISOString()
        : null;

    const centralAddress = (formType === "customer" || formType === "employee") && session.countryIds.length === 1;

    // account_kyc requires accountId
    if (formType === "account_kyc" && !body.accountId) {
      return err("accountId is required for account_kyc form type", 400);
    }
    // a link lets its holder add to the account, so the maker must be able to reach that account
    if (formType === "account_kyc") {
      const account = await withLocalPg(async (sql) => {
        const [row] = await sql<any[]>`select country_id, country_branch_id, city_branch_id from public.enterprise_accounts where id = ${body.accountId} and deleted_at is null`;
        return row ?? null;
      });
      if (!account) return err("Account not found", 404);
      authorizeApiScope(session, {
        resource: "accounts",
        action: "create",
        countryId: account.country_id ?? undefined,
        countryBranchId: account.country_branch_id ?? undefined,
        cityBranchId: account.city_branch_id ?? undefined
      });
    }

    const link = await withLocalPg(async (sql) => {
      // Ensure table exists (idempotent — migration may not have run yet)
      await sql`
        create table if not exists external_form_links (
          id             uuid        primary key default gen_random_uuid(),
          token          text        unique not null default replace(gen_random_uuid()::text, '-', ''),
          form_type      text        not null,
          status         text        not null default 'active',
          created_by     uuid,
          created_by_name text,
          country_id     uuid,
          country_branch_id uuid,
          city_branch_id uuid,
          created_at     timestamptz not null default now(),
          expires_at     timestamptz,
          submitted_at   timestamptz,
          submitted_record_id uuid,
          submission_data jsonb,
          notes          text,
          central_address boolean not null default false,
          updated_at     timestamptz not null default now()
        )
      `.catch(() => null); // ignore if already exists
      // Self-heal: add columns if table existed before migration was applied
      await sql`
        alter table public.external_form_links
          add column if not exists central_address boolean not null default false
      `.catch(() => null);
      await sql`
        alter table public.external_form_links
          add column if not exists account_id uuid
      `.catch(() => null);
      await sql`
        alter table public.external_form_links
          add column if not exists kyc_sections jsonb
            default '["company","bank","customer","warehouse","contract"]'::jsonb
      `.catch(() => null);
      await sql`
        alter table public.external_form_links
          add column if not exists submitted_sections jsonb default '{}'::jsonb
      `.catch(() => null);

      const kycSections = formType === "account_kyc"
        ? (body.kycSections ?? ["customer", "bank", "company", "warehouse"])
        : null;

      const [row] = await sql<any[]>`
        insert into external_form_links
          (form_type, status, created_by, created_by_name,
           country_id, country_branch_id, city_branch_id, expires_at, notes, central_address,
           account_id, kyc_sections)
        values (
          ${formType}, 'active', ${session.userId}, ${(session as any).fullName ?? session.userId},
          ${session.countryIds?.[0] ?? null},
          ${session.countryBranchIds?.[0] ?? null},
          ${session.cityBranchIds?.[0] ?? null},
          ${expiresAt}, ${body.notes ?? null}, ${centralAddress},
          ${body.accountId ?? null},
          ${kycSections ? JSON.stringify(kycSections) : null}
        )
        returning *
      `;
      return row;
    });

    // Build the public URL using host and forwarded headers
    const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || request.nextUrl.host;
    const proto = request.headers.get("x-forwarded-proto") || (request.url.startsWith("https") ? "https" : "http");
    const host = `${proto}://${forwardedHost}`;
    const publicUrl = formType === "account_kyc"
      ? `${host}/ext/kyc/${link.token}`
      : `${host}/ext/form/${link.token}`;

    return ok({ link, publicUrl }, 201);
  } catch (e: any) {
    rethrowIfNextControlFlow(e);
    console.error("[Share Links POST]", e);
    return err(e?.message ?? "Failed to create link", 500);
  }
}

// ─── DELETE ───────────────────────────────────────────────────────────────────

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const { id } = await request.json().catch(() => ({ id: null }));
    if (!id) return err("Missing id", 400);

    await withLocalPg(async (sql) => {
      // Creator, Super Admin, or an HR maintainer for a link inside their own country / branch can revoke.
      if (session.isSuperAdmin) {
        await sql`update external_form_links set status = 'revoked', updated_at = now() where id = ${id}`;
        return;
      }
      const scope = hrScopeFromSession(session);
      const inScope = hasHrRole(session, "write") && scope.countryIds !== null
        ? (scope.branchCityIds ? sql`city_branch_id = ANY(${scope.branchCityIds})` : sql`country_id = ANY(${scope.countryIds})`)
        : sql`FALSE`;
      await sql`
        update external_form_links
        set status = 'revoked', updated_at = now()
        where id = ${id} and (created_by = ${session.userId} or ${inScope})
      `;
    });

    return ok({ revoked: true });
  } catch (e: any) {
    rethrowIfNextControlFlow(e);
    console.error("[Share Links DELETE]", e);
    return err(e?.message ?? "Failed to revoke link", 500);
  }
}
