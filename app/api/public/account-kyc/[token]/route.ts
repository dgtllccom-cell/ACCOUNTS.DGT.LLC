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
        select
          ea.id,
          ea.code,
          ea.name,
          ea.category,
          ea.currency,
          ea.linked_companies,
          ea.linked_banks,
          ea.linked_warehouses,
          ea.linked_customers
        from enterprise_accounts ea
        where ea.id = ${link.account_id}::uuid
          and ea.deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (!account) return err("Account not found", 404);

    return ok({
      token: link.token,
      status: link.status,
      kycSections: link.kyc_sections ?? ["company", "bank", "customer", "warehouse", "contract"],
      submittedSections: link.submitted_sections ?? {},
      account: {
        id: account.id,
        accountNumber: account.code,
        accountCode: account.code,
        category: account.category,
        currency: account.currency,
        name: account.name,
        linkedCompanies: account.linked_companies ?? [],
        linkedBanks: account.linked_banks ?? [],
        linkedWarehouses: account.linked_warehouses ?? [],
        linkedCustomers: account.linked_customers ?? [],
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

type KycSection = "company" | "bank" | "customer" | "warehouse" | "contract";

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

    const section = body.section as KycSection;
    const data = body.data ?? {};

    const validSections: KycSection[] = ["company", "bank", "customer", "warehouse", "contract"];
    if (!validSections.includes(section)) {
      return err(`Invalid section. Must be one of: ${validSections.join(", ")}`, 400);
    }

    const allowedSections: string[] = link.kyc_sections ?? validSections;
    if (!allowedSections.includes(section)) {
      return err(`Section "${section}" is not enabled for this link`, 403);
    }

    await withLocalPg(async (sql) => {
      const accountId = link.account_id;

      if (section === "company") {
        // Insert company and link to account
        const [company] = await sql<any[]>`
          insert into companies (
            name, legal_name, business_type, address,
            country_id, city_id, created_at, updated_at
          ) values (
            ${data.name ?? data.companyName ?? "Unknown"},
            ${data.legalName ?? null},
            ${data.businessType ?? null},
            ${data.address ?? null},
            ${data.countryId ?? null},
            ${data.cityId ?? null},
            now(), now()
          )
          returning id
        `.catch(async () => {
          // Fallback: minimal insert
          return sql<any[]>`
            insert into companies (name, created_at, updated_at)
            values (${data.name ?? data.companyName ?? "Unknown"}, now(), now())
            returning id
          `;
        });
        if (company?.id) {
          await sql`
            update enterprise_accounts
            set linked_companies = coalesce(linked_companies, '[]'::jsonb) || ${JSON.stringify([{ id: company.id, name: data.name ?? data.companyName }])}::jsonb,
                updated_at = now()
            where id = ${accountId}::uuid
          `.catch(() => null);
        }

      } else if (section === "bank") {
        const [bank] = await sql<any[]>`
          insert into banks (
            name, branch_name, account_title, account_number,
            iban, swift_code, created_at, updated_at
          ) values (
            ${data.bankName ?? data.name ?? "Unknown"},
            ${data.branchName ?? null},
            ${data.accountTitle ?? null},
            ${data.accountNumber ?? null},
            ${data.iban ?? null},
            ${data.swiftCode ?? null},
            now(), now()
          )
          returning id
        `.catch(async () => {
          return sql<any[]>`
            insert into banks (name, created_at, updated_at)
            values (${data.bankName ?? data.name ?? "Unknown"}, now(), now())
            returning id
          `;
        });
        if (bank?.id) {
          await sql`
            update enterprise_accounts
            set linked_banks = coalesce(linked_banks, '[]'::jsonb) || ${JSON.stringify([{ id: bank.id, name: data.bankName ?? data.name }])}::jsonb,
                updated_at = now()
            where id = ${accountId}::uuid
          `.catch(() => null);
        }

      } else if (section === "customer") {
        // Store raw submission data against the account
        await sql`
          update enterprise_accounts
          set linked_customers = coalesce(linked_customers, '[]'::jsonb) || ${JSON.stringify([{
            source: "kyc_self_service",
            submittedAt: new Date().toISOString(),
            name: data.customerName ?? data.fullName ?? null,
            mobile: data.mobile ?? null,
            email: data.email ?? null,
          }])}::jsonb,
              updated_at = now()
          where id = ${accountId}::uuid
        `.catch(() => null);

      } else if (section === "warehouse") {
        await sql`
          update enterprise_accounts
          set linked_warehouses = coalesce(linked_warehouses, '[]'::jsonb) || ${JSON.stringify([{
            source: "kyc_self_service",
            submittedAt: new Date().toISOString(),
            name: data.name ?? null,
            address: data.address ?? null,
            city: data.city ?? null,
          }])}::jsonb,
              updated_at = now()
          where id = ${accountId}::uuid
        `.catch(() => null);

      } else if (section === "contract") {
        // Store contract file reference in submission_data on the link
        await sql`
          update external_form_links
          set submission_data = coalesce(submission_data, '{}'::jsonb) || ${JSON.stringify({
            contract: {
              fileUrl: data.fileUrl ?? null,
              notes: data.notes ?? null,
              submittedAt: new Date().toISOString(),
            }
          })}::jsonb,
              updated_at = now()
          where token = ${token}
        `.catch(() => null);
      }

      // Update submitted_sections
      const currentSections = link.submitted_sections ?? {};
      currentSections[section] = new Date().toISOString();
      await sql`
        update external_form_links
        set submitted_sections = ${JSON.stringify(currentSections)}::jsonb,
            updated_at = now()
        where token = ${token}
      `;
    });

    return ok({ section, saved: true }, 200);
  } catch (e: any) {
    console.error("[Account KYC POST]", e);
    return err(e?.message ?? "Failed to save section. Please try again.", 500);
  }
}
