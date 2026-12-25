import { NextResponse } from "next/server";
import { isAssignedCountryChange } from "@/lib/locations/physical-address";
import { createCountryBranchSchema } from "@/features/branch-management/validation";
import { ErpAuthError, requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { auditApiAction } from "@/lib/api/audit";
import { allPermissionGroupKeys } from "@/lib/permissions/catalog";
import { linkEmailAccount } from "@/lib/api/email-link";
import { translateToUrdu, rethrowIfNextControlFlow } from "@/lib/api/response";
import { syncRecordTranslations } from "@/lib/i18n/record-translation-sync";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import { withLocalPg } from "@/lib/db/local-postgres";
import { parseJsonArray } from "@/lib/utils/parse-json-array";
import { locationsRepository } from "@/lib/repositories/locations-repository";
import { createBranchWarehouse } from "@/lib/branch-network/branch-warehouse";

function formatError(message: string, _isSuperAdmin?: boolean) {
  return message;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const countryBranchSelect =
  "id,country_id,operational_domain,parent_country_branch_id,name,code,local_currency,is_main,status,state_province_id,district_id,city_id,address,phone,email,whatsapp_number,company_id,owner_name,owner_customer_id,owner_profile_id,contacts,documents,permission_template,permission_grants,created_at,updated_at";

const countryBranchFallbackSelect =
  "id,country_id,operational_domain,parent_country_branch_id,name,code,local_currency,is_main,status,state_province_id,district_id,city_id,address,phone,email,whatsapp_number,company_id,owner_name,owner_customer_id,owner_profile_id,contacts,documents,created_at,updated_at";

function isMissingOptionalColumn(message: string) {
  return /permission_template|permission_grants/i.test(message);
}

function normalizeCountryBranchRows(rows: any[] | null | undefined) {
  // The normalised fields must come AFTER the spread: a raw row would otherwise overwrite
  // them, leaving double-encoded (string) jsonb values for the client to crash on.
  return (rows ?? []).map((row) => ({
    permission_template: row.permission_template ?? "country-standard",
    ...row,
    permission_grants: parseJsonArray(row.permission_grants),
    contacts: parseJsonArray(row.contacts),
    documents: parseJsonArray(row.documents),
  }));
}

function validatePermissionGroups(permissionGrants: string[]) {
  const allowed = new Set(allPermissionGroupKeys());
  const invalid = permissionGrants.filter((permission) => !allowed.has(permission));
  if (invalid.length) {
    throw new Error(`Invalid permission group(s): ${invalid.join(", ")}`);
  }
}

function buildCountryBranchQuery(
  supabase: any,
  selectColumns: string,
  id: string | null,
  countryId: string | null,
  session: Awaited<ReturnType<typeof requireErpSession>>,
  operationalDomain?: string | null
) {
  let query = supabase
    .from("country_branches")
    .select(selectColumns)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  if (id && isUuid(id)) {
    query = query.eq("id", id);
  }

  if (countryId) {
    if (!session.isSuperAdmin && !session.countryIds.includes(countryId)) {
      return null;
    }
    query = query.eq("country_id", countryId);
  } else if (!session.isSuperAdmin) {
    query = query.in(
      "country_id",
      session.countryIds.length ? session.countryIds : ["00000000-0000-0000-0000-000000000000"]
    );
  }

  if (operationalDomain) {
    if (operationalDomain === "business") {
      query = query.or("operational_domain.eq.business,operational_domain.is.null,is_main.eq.true");
    } else {
      query = query.or(`operational_domain.eq.${operationalDomain},is_main.eq.true`);
    }
  }

  return query;
}

export async function GET(request: Request) {
  try {
    const session = await requireErpSession();
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const countryIdRaw = url.searchParams.get("countryId");
    const countryId = countryIdRaw ? await locationsRepository.resolveCountryUuid(countryIdRaw) : null;
    const operationalDomain = url.searchParams.get("operationalDomain");

    // Root-cause bypass: country_branches_scope_read gates on is_super_admin()/
    // can_access_country(), both keyed off auth.uid(), which is always NULL under
    // the app's temp-session bootstrap login — so the "admin" Supabase client below
    // silently returns zero rows for every filtered branch lookup. Try a direct
    // Postgres read first (bypasses RLS via DATABASE_URL); fall back to the
    // Supabase-client path only when DATABASE_URL isn't configured.
    const viaPg = await withLocalPg(async (sql) => {
      if (id && !isUuid(id)) return { countryBranches: [] as any[] };
      if (countryId && !session.isSuperAdmin && session.countryIds.length > 0 && !session.countryIds.includes(countryId)) {
        return { countryBranches: [] as any[] };
      }
      if (!countryId && !session.isSuperAdmin && session.countryIds.length === 0) {
        return { countryBranches: [] as any[] };
      }
      const rows = await sql`
        select
          id, country_id, operational_domain, parent_country_branch_id, name, code, local_currency, is_main, status, state_province_id,
          district_id, city_id, address, phone, email, whatsapp_number, company_id, owner_name,
          owner_customer_id, owner_profile_id,
          contacts, documents, permission_template, permission_grants, created_at, updated_at
        from public.country_branches
        where deleted_at is null
          and (${id && isUuid(id) ? sql`id = ${id}` : sql`true`})
          and (${countryId ? sql`country_id = ${countryId}::uuid` : sql`true`})
          and (${!countryId && !session.isSuperAdmin ? sql`country_id = any(${session.countryIds})` : sql`true`})
          and (${operationalDomain ? sql`(coalesce(operational_domain, 'business') = ${operationalDomain} or is_main = true)` : sql`true`})
        order by created_at asc
      `;
      return { countryBranches: normalizeCountryBranchRows(rows as any[]) };
    });

    let countryBranches: any[];
    if (viaPg) {
      countryBranches = viaPg.countryBranches;
    } else {
      const supabase = createSupabaseAdminClient() as any;
      const query = buildCountryBranchQuery(supabase, countryBranchSelect, id, countryId, session, operationalDomain);
      if (!query) return NextResponse.json({ countryBranches: [] }, { status: 200 });

      let { data, error } = await query;
      if (error && isMissingOptionalColumn(error.message)) {
        const fallbackQuery = buildCountryBranchQuery(supabase, countryBranchFallbackSelect, id, countryId, session, operationalDomain);
        const fallbackResult = fallbackQuery ? await fallbackQuery : { data: [], error: null };
        data = fallbackResult.data;
        error = fallbackResult.error;
      }
      countryBranches = normalizeCountryBranchRows(data);
    }

    const lang = await getRequestLanguage();
    countryBranches = await localizeRecordNames(countryBranches, "country_branches", "name", lang);
    return NextResponse.json({ countryBranches }, { status: 200 });
  } catch (error) {
    rethrowIfNextControlFlow(error);
    if (error instanceof ErpAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Failed to load country branches.";
    return NextResponse.json({ error: message, countryBranches: [] }, { status: 500 });
  }
}
export async function POST(request: Request) {
  let session: Awaited<ReturnType<typeof requireErpSession>> | undefined;
  try {
    session = await requireErpSession();
    if (!session.isSuperAdmin) {
      return NextResponse.json({ error: "Only Super Admin can create country main branches." }, { status: 403 });
    }

    const parsed = createCountryBranchSchema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const supabase = createSupabaseAdminClient() as any;
    if (parsed.data.permissionGrants?.length) validatePermissionGroups(parsed.data.permissionGrants);

    const { data: country, error: countryError } = await supabase
      .from("countries")
      .select("currency_code")
      .eq("id", parsed.data.countryId)
      .is("deleted_at", null)
      .single();

    if (countryError || !country?.currency_code) {
      return NextResponse.json({ error: "Country not found." }, { status: 404 });
    }

    const domain = parsed.data.operationalDomain || "business";

    const existingMainBranch = await withLocalPg(async (sql) => {
      const rows = await sql`
        select id, country_id, name, code, local_currency, is_main, status
        from public.country_branches
        where country_id = ${parsed.data.countryId}::uuid
          and coalesce(operational_domain, 'business') = ${domain}
          and is_main = true
          and deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (existingMainBranch?.id) {
      return NextResponse.json(
        {
          error: `A main branch already exists for this country under the ${domain === "shipping" ? "Shipping Line & Clearing Agent" : "Business"} section. Select this existing main branch when creating city branches.`,
          existingBranch: existingMainBranch
        },
        { status: 409 }
      );
    }

    const payload = {
      country_id: parsed.data.countryId,
      operational_domain: domain,
      parent_country_branch_id: parsed.data.parentCountryBranchId ?? null,
      name: parsed.data.name.trim(),
      code: parsed.data.code.trim().toUpperCase(),
      local_currency: String(country.currency_code).trim().toUpperCase(),
      is_main: true,
      status: "active",
      state_province_id: parsed.data.stateProvinceId ?? null,
      district_id: parsed.data.districtId ?? null,
      city_id: parsed.data.cityId ?? null,
      address: parsed.data.address?.trim() ? parsed.data.address.trim() : null,
      phone: parsed.data.phone?.trim() ? parsed.data.phone.trim() : null,
      email: parsed.data.email ? parsed.data.email.trim().toLowerCase() : `${parsed.data.code.trim().toLowerCase()}@dgt.llc`,
      whatsapp_number: parsed.data.whatsappNumber?.trim() || null,
      company_id: parsed.data.companyId ?? null,
      owner_name: parsed.data.ownerName?.trim() ? parsed.data.ownerName.trim() : null,
      owner_customer_id: parsed.data.ownerCustomerId ?? null,
      owner_profile_id: parsed.data.ownerProfileId ?? null,
      contacts: parsed.data.contacts ?? [],
      documents: parsed.data.documents ?? [],
      permission_template: parsed.data.permissionTemplate ?? null,
      permission_grants: parsed.data.permissionGrants ?? [],
      created_by: isUuid(session.userId) ? session.userId : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    let insertedId: string | null = null;
    const viaPgInsert = await withLocalPg(async (sql) => {
      const rows = await sql`
        insert into public.country_branches (
          country_id, operational_domain, parent_country_branch_id, name, code, local_currency,
          is_main, status, state_province_id, district_id, city_id, address, phone, email,
          whatsapp_number, company_id, owner_name, owner_customer_id, owner_profile_id,
          contacts, documents, permission_template, permission_grants, created_by,
          created_at, updated_at
        ) values (
          ${payload.country_id}::uuid,
          ${payload.operational_domain},
          ${payload.parent_country_branch_id ? payload.parent_country_branch_id : null}::uuid,
          ${payload.name},
          ${payload.code},
          ${payload.local_currency},
          ${payload.is_main},
          ${payload.status},
          ${payload.state_province_id ? payload.state_province_id : null}::uuid,
          ${payload.district_id ? payload.district_id : null}::uuid,
          ${payload.city_id ? payload.city_id : null}::uuid,
          ${payload.address},
          ${payload.phone},
          ${payload.email},
          ${payload.whatsapp_number},
          ${payload.company_id ? payload.company_id : null}::uuid,
          ${payload.owner_name},
          ${payload.owner_customer_id ? payload.owner_customer_id : null}::uuid,
          ${payload.owner_profile_id ? payload.owner_profile_id : null}::uuid,
          ${sql.json((payload.contacts ?? []) as any)},
          ${sql.json((payload.documents ?? []) as any)},
          ${payload.permission_template},
          ${sql.json((payload.permission_grants ?? []) as any)},
          ${payload.created_by ? payload.created_by : null}::uuid,
          ${payload.created_at},
          ${payload.updated_at}
        )
        returning id
      `;
      return rows[0]?.id ?? null;
    });

    if (viaPgInsert) {
      insertedId = viaPgInsert;
    } else {
      const { data, error } = await supabase.from("country_branches").insert(payload).select("id").single();
      if (error) {
        return NextResponse.json({ error: formatError(error.message, session.isSuperAdmin) }, { status: 403 });
      }
      insertedId = data?.id;
    }

    if (!insertedId) {
      return NextResponse.json({ error: "Failed to create country branch record." }, { status: 500 });
    }

    void syncRecordTranslations({
      table: "country_branches",
      recordId: insertedId,
      record: payload,
      originalLanguage: session.preferredLanguage ?? "en",
      actorId: session.userId
    }).catch(() => {});

    // Link/Upsert central email account
    const mailboxLink = parsed.data.email
      ? await linkEmailAccount({
        countryId: parsed.data.countryId,
        countryBranchId: insertedId,
        scope: "country_branch",
        displayName: parsed.data.name.trim(),
        emailAddress: parsed.data.email
      })
      : { status: "not_requested" as const };

    await auditApiAction(request as any, {
      action: "country_branches.create.api",
      entityTable: "country_branches",
      entityId: insertedId,
      after: payload
    });

    // Every new Business main branch gets its own warehouse and warehouse account for the warehouse registers.
    // A failure is reported in the response; the branch itself is already saved and is not rolled back.
    const branchWarehouse = domain === "shipping"
      ? null
      : await createBranchWarehouse(request as Request, {
          countryId: parsed.data.countryId,
          countryBranchId: insertedId,
          cityBranchId: null,
          branchName: payload.name,
          branchCode: payload.code,
          currency: payload.local_currency,
          stateProvinceId: payload.state_province_id,
          districtId: payload.district_id,
          cityId: payload.city_id,
          address: payload.address,
          phone: payload.phone,
          actorId: payload.created_by
        }).catch((err) => ({ created: false as const, reason: err instanceof Error ? err.message : "" }));

    return NextResponse.json({ id: insertedId, warehouse: branchWarehouse, mailboxLink }, { status: 201 });
  } catch (error) {
    rethrowIfNextControlFlow(error);
    if (error instanceof ErpAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const isSuperAdmin = typeof session !== "undefined" && (session as any)?.isSuperAdmin;
    const msg = error instanceof Error ? error.message : "Server error";
    return NextResponse.json({ error: formatError(msg, isSuperAdmin) }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  let session: Awaited<ReturnType<typeof requireErpSession>> | undefined;
  try {
    session = await requireErpSession();
    if (!session.isSuperAdmin) {
      return NextResponse.json({ error: "Only Super Admin can update country main branches." }, { status: 403 });
    }

    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id : "";
    if (!isUuid(id)) {
      return NextResponse.json({ error: "Valid main branch id is required." }, { status: 400 });
    }

    const parsed = createCountryBranchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    // A branch's country is its identity (scope, permissions, currency, ledger). Editing the branch's
    // address must never move it to another country — refuse instead of silently re-scoping.
    let existingBranch = await withLocalPg(async (sql) => {
      const rows = await sql`select country_id from public.country_branches where id = ${id}::uuid and deleted_at is null limit 1`;
      return rows[0] ?? null;
    });
    if (!existingBranch) {
      const supabase = createSupabaseAdminClient() as any;
      const { data, error } = await supabase
        .from("country_branches")
        .select("country_id")
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ error: formatError(error.message, session.isSuperAdmin) }, { status: 500 });
      }
      existingBranch = data;
    }
    if (!existingBranch) {
      return NextResponse.json({ error: "Country main branch not found." }, { status: 404 });
    }
    if (isAssignedCountryChange(existingBranch.country_id, parsed.data.countryId)) {
      return NextResponse.json(
        { error: { code: "ASSIGNED_COUNTRY_LOCKED", message: "A branch's country cannot be changed from an address edit. Create a branch in the other country instead." } },
        { status: 409 }
      );
    }

    const supabase = createSupabaseAdminClient() as any;
    if (parsed.data.permissionGrants?.length) validatePermissionGroups(parsed.data.permissionGrants);

    const { data: country, error: countryError } = await supabase
      .from("countries")
      .select("currency_code")
      .eq("id", parsed.data.countryId)
      .is("deleted_at", null)
      .single();

    if (countryError || !country?.currency_code) {
      return NextResponse.json({ error: "Country not found." }, { status: 404 });
    }

    const domain = parsed.data.operationalDomain || "business";

    const duplicateMainBranch = await withLocalPg(async (sql) => {
      const rows = await sql`
        select id from public.country_branches
        where country_id = ${parsed.data.countryId}::uuid
          and coalesce(operational_domain, 'business') = ${domain}
          and is_main = true
          and id <> ${id}::uuid
          and deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (duplicateMainBranch?.id) {
      return NextResponse.json(
        { error: `A main branch already exists for this country under the ${domain === "shipping" ? "Shipping Line & Clearing Agent" : "Business"} section. Edit the existing main branch instead.` },
        { status: 409 }
      );
    }

    const payload = {
      operational_domain: domain,
      name: parsed.data.name.trim(),
      code: parsed.data.code.trim().toUpperCase(),
      local_currency: String(country.currency_code).trim().toUpperCase(),
      is_main: true,
      status: "active",
      state_province_id: parsed.data.stateProvinceId ?? null,
      district_id: parsed.data.districtId ?? null,
      city_id: parsed.data.cityId ?? null,
      address: parsed.data.address?.trim() ? parsed.data.address.trim() : null,
      phone: parsed.data.phone?.trim() ? parsed.data.phone.trim() : null,
      email: parsed.data.email ? parsed.data.email.trim().toLowerCase() : `${parsed.data.code.trim().toLowerCase()}@dgt.llc`,
      whatsapp_number: parsed.data.whatsappNumber?.trim() || null,
      company_id: parsed.data.companyId ?? null,
      owner_name: parsed.data.ownerName?.trim() ? parsed.data.ownerName.trim() : null,
      owner_customer_id: parsed.data.ownerCustomerId ?? null,
      owner_profile_id: parsed.data.ownerProfileId ?? null,
      contacts: parsed.data.contacts ?? [],
      documents: parsed.data.documents ?? [],
      permission_template: parsed.data.permissionTemplate ?? null,
      permission_grants: parsed.data.permissionGrants ?? [],
      updated_at: new Date().toISOString()
    };

    let updatedId: string | null = null;
    const viaPgUpdate = await withLocalPg(async (sql) => {
      const rows = await sql`
        update public.country_branches
        set
          operational_domain = ${payload.operational_domain},
          name = ${payload.name},
          code = ${payload.code},
          local_currency = ${payload.local_currency},
          is_main = ${payload.is_main},
          status = ${payload.status},
          state_province_id = ${payload.state_province_id ? payload.state_province_id : null}::uuid,
          district_id = ${payload.district_id ? payload.district_id : null}::uuid,
          city_id = ${payload.city_id ? payload.city_id : null}::uuid,
          address = ${payload.address},
          phone = ${payload.phone},
          email = ${payload.email},
          whatsapp_number = ${payload.whatsapp_number},
          company_id = ${payload.company_id ? payload.company_id : null}::uuid,
          owner_name = ${payload.owner_name},
          owner_customer_id = ${payload.owner_customer_id ? payload.owner_customer_id : null}::uuid,
          owner_profile_id = ${payload.owner_profile_id ? payload.owner_profile_id : null}::uuid,
          contacts = ${sql.json((payload.contacts ?? []) as any)},
          documents = ${sql.json((payload.documents ?? []) as any)},
          permission_template = ${payload.permission_template},
          permission_grants = ${sql.json((payload.permission_grants ?? []) as any)},
          updated_at = ${payload.updated_at}
        where id = ${id}::uuid and deleted_at is null
        returning id
      `;
      return rows[0]?.id ?? null;
    });

    if (viaPgUpdate) {
      updatedId = viaPgUpdate;
    } else {
      const { data, error } = await supabase
        .from("country_branches")
        .update(payload)
        .eq("id", id)
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) {
        return NextResponse.json({ error: formatError(error.message, session.isSuperAdmin) }, { status: 403 });
      }
      updatedId = data?.id;
    }

    if (updatedId) {
      void syncRecordTranslations({
        table: "country_branches",
        recordId: updatedId,
        record: payload,
        originalLanguage: session.preferredLanguage ?? "en",
        actorId: session.userId
      }).catch(() => {});
    }

    // Link/Upsert central email account
    const mailboxLink = parsed.data.email
      ? await linkEmailAccount({
        countryId: parsed.data.countryId,
        countryBranchId: id,
        scope: "country_branch",
        displayName: parsed.data.name.trim(),
        emailAddress: parsed.data.email
      })
      : { status: "not_requested" as const };

    await auditApiAction(request as any, {
      action: "country_branches.update.api",
      entityTable: "country_branches",
      entityId: id,
      after: payload
    });

    return NextResponse.json({ id, mailboxLink }, { status: 200 });
  } catch (error) {
    rethrowIfNextControlFlow(error);
    if (error instanceof ErpAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const isSuperAdmin = typeof session !== "undefined" && (session as any)?.isSuperAdmin;
    const msg = error instanceof Error ? error.message : "Server error";
    return NextResponse.json({ error: formatError(msg, isSuperAdmin) }, { status: 500 });
  }
}
