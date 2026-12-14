/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Public API: /api/public/account-kyc/[token]
 *
 * No authentication required — opened by external customers via a secure link.
 *
 * GET  → Validate token, return account display fields for pre-population
 * POST → Accept per-section KYC data, link to the account, update submitted_sections
 */

import { NextRequest, NextResponse } from "next/server";
import { withLocalPg } from "@/lib/db/local-postgres";
import { KYC_SECTIONS, KycInputError, cleanKycData, saveKycSection, attachSubmittedCustomer, customerFormToken, type KycSection } from "@/lib/services/account-kyc-submission";

export const dynamic = "force-dynamic";

function ok(data: unknown, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}
function err(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

async function resolveKycLink(token: string) {
  return withLocalPg(async (sql) => {
    const rows = await sql<any[]>`
      select * from external_form_links
      where token = ${token}
        and form_type = 'account_kyc'
      limit 1
    `;
    if (!rows.length) return null;
    const link = rows[0];

    if (
      link.status === "active" &&
      link.expires_at &&
      new Date(link.expires_at) < new Date()
    ) {
      await sql`
        update external_form_links
        set status = 'expired', updated_at = now()
        where token = ${token}
      `;
      link.status = "expired";
    }
    return link;
  });
}

// ─── GET ──────────────────────────────────────────────────────────────────────

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token) return err("Missing token", 400);

    const link = await resolveKycLink(token);
    if (!link) return err("Link not found", 404);
    if (link.status === "revoked") return err("This link has been revoked", 410);
    if (link.status === "expired") return err("This link has expired", 410);
    if (link.status !== "active") return err("This link is no longer active", 410);
    if (!link.account_id) return err("Invalid KYC link: no account associated", 400);

    const account = await withLocalPg(async (sql) => {
      const rows = await sql<any[]>`
        select ea.id, ea.code, ea.name, ea.category, ea.currency, ea.customer_id
        from enterprise_accounts ea
        where ea.id = ${link.account_id}::uuid
          and ea.deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (!account) return err("Account not found", 404);

    // the customer may just have come back from the full Customer form
    const attached = await withLocalPg(async (sql) => sql.begin((tx: any) => attachSubmittedCustomer(tx, token)));
    const fresh = attached ? await resolveKycLink(token) : link;

    return ok({
      token: link.token,
      status: link.status,
      kycSections: link.kyc_sections ?? ["customer", "bank", "company", "warehouse"],
      submittedSections: fresh?.submitted_sections ?? {},
      account: {
        id: account.id,
        accountNumber: account.code,
        accountCode: account.code,
        category: account.category,
        currency: account.currency,
        name: account.name,
        // without a customer on the account, the full Customer form is offered
        hasCustomer: Boolean(account.customer_id) && !link.submission_data?.customerFormToken,
      },
      createdByName: link.created_by_name ?? null,
      expiresAt: link.expires_at ?? null,
    });
  } catch (e: any) {
    console.error("[Account KYC GET]", e);
    return err("Server error", 500);
  }
}

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token) return err("Missing token", 400);

    const link = await resolveKycLink(token);
    if (!link) return err("Link not found", 404);
    if (link.status === "revoked") return err("This link has been revoked", 410);
    if (link.status === "expired") return err("This link has expired", 410);
    if (link.status !== "active") return err("This link is no longer active", 410);
    if (!link.account_id) return err("Invalid KYC link: no account associated", 400);

    const body = await request.json().catch(() => null);
    if (!body) return err("Invalid request body", 400);

    if (body.action === "customer_form") {
      const child = await withLocalPg(async (sql) => sql.begin((tx: any) => customerFormToken(tx, token)));
      if (!child) return err("Saving is not available right now", 503);
      return ok({ url: `/ext/form/${child}?back=/ext/kyc/${token}` }, 200);
    }

    const section = body.section as KycSection;
    if (!KYC_SECTIONS.includes(section)) return err("Invalid section", 400);
    const allowedSections: string[] = link.kyc_sections ?? [...KYC_SECTIONS];
    if (!allowedSections.includes(section)) return err("This section is not enabled for this link", 403);

    const data = cleanKycData(section, body.data);
    const saved = await withLocalPg(async (sql) => sql.begin((tx: any) => saveKycSection(tx, token, section, data)));
    if (!saved) return err("Saving is not available right now", 503);

    return ok({ section, saved: true }, 200);
  } catch (e: any) {
    if (e instanceof KycInputError) return err("missing_fields", 422);
    console.error("[Account KYC POST]", e);
    // the visitor is anonymous: database details stay in the server log
    return err("save_failed", 500);
  }
}
