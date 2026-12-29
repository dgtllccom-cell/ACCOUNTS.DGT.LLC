import { NextRequest } from "next/server";
import { applyNameTranslationsFromBody } from "@/lib/services/name-dictionary-service";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { customerUpdateSchema } from "@/lib/api/erp-validation";
import { customersService } from "@/lib/services/customers-service";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields, localizeJoinedNames, wantsRawRecord } from "@/lib/i18n/localize-records";
import { resolveCustomerName } from "@/lib/i18n/customer-name";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;

    // Note: customer scope is enforced by countryId in API calls that link customers later.
    authorizeApiScope(session, {
      resource: "customers",
      action: "read",
      countryId: request.nextUrl.searchParams.get("countryId")
    });

    const data = await customersService.getById(id);
    if (!data?.customer) {
      throw new ApiClientError("Customer not found", { status: 404, code: "NOT_FOUND" });
    }
    // Object-level scope = list scope: customers are country master data, so a non-global
    // caller may open only customers of its own country(ies).
    if (!session.isSuperAdmin && !session.roles?.includes("super_admin_reports")) {
      const cid = (data.customer as any).country_id as string | null;
      if (!cid || !session.countryIds.includes(cid)) {
        throw new ApiClientError("Customer not found", { status: 404, code: "NOT_FOUND" });
      }
    }
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    // Always resolve — even when lang === "en" — because the base column holds whatever
    // script the record was originally typed in. If that was Urdu/Arabic/etc, skipping
    // resolution for English would leak the raw source-language text into the English view
    // (the exact bug reported: "English selected but Urdu name shows").
    // EXCEPT `?raw=1` — an edit form must load the untranslated original so saving it
    // back never overwrites the source text with a display translation.
    if (data?.customer && !wantsRawRecord(request)) {
      // Customer-name rule (lib/i18n/customer-name.ts): authorized translation for this language, otherwise the saved
      // legal name — decided BEFORE the generic field resolver, which may render an unapproved display spelling.
      const nameView = resolveCustomerName(data.customer as any, lang);
      let [row] = await localizeRecordFields(
        [data.customer as any],
        "customers",
        ["customer_name", "company_name", "contact_person"],
        lang,
      );
      [row] = await localizeJoinedNames([row], lang, [
        { idField: "country_id", nameField: "country_name", table: "countries" },
        { idField: "address_country_id", nameField: "address_country_name", table: "countries" },
        { idField: "state_province_id", nameField: "state_province_name", table: "states_provinces" },
        { idField: "district_id", nameField: "district_name", table: "districts" },
        { idField: "city_id", nameField: "city_name", table: "cities" },
      ]);
      (data as any).customer = { ...row, customer_name: nameView.primary, original_customer_name: nameView.savedName };
    }
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    const rawBody = await request.json();
    const body = customerUpdateSchema.parse(rawBody);

    authorizeApiScope(session, {
      resource: "customers",
      action: "update",
      countryId: body.countryId,
      countryBranchId: body.countryBranchId,
      cityBranchId: body.cityBranchId
    });

    // Physical geography is not authority to edit a Person Master record.
    if (body.addressCountryId !== undefined) {
      const { customer } = await customersService.getById(id);
      if (!customer) throw new ApiClientError("Customer not found", { status: 404 });
      authorizeApiScope(session, { resource: "customers", action: "update", countryId: customer.country_id });
    }

    // Scope selectors are for authorization only, not fields on the person patch.
    // Omitted keys must stay omitted: HR can update a person's name without erasing
    // their Location Management IDs, address, or contact details.
    const {
      countryId: _countryId, countryBranchId: _countryBranchId, cityBranchId: _cityBranchId,
      contacts: _contacts, registrations: _registrations, ...personPatch
    } = body;
    await customersService.update(id, personPatch, session.userId);

    if (typeof (body as any).customerName === "string" && (body as any).customerName.trim()) {
      await applyNameTranslationsFromBody((rawBody as any)?.nameTranslations, {
        table: "customers", recordId: id, field: "customer_name", originalText: (body as any).customerName, actorId: session.userId
      });
    }

    await auditApiAction(request, {
      action: "customer.update.api",
      entityTable: "customers",
      entityId: id,
      after: body
    });

    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;

    authorizeApiScope(session, {
      resource: "customers",
      action: "delete",
      countryId: request.nextUrl.searchParams.get("countryId")
    });

    await customersService.softDelete(id, session.userId);

    await auditApiAction(request, {
      action: "customer.delete.api",
      entityTable: "customers",
      entityId: id
    });

    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

