import { NextRequest } from "next/server";
import { apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { locationsRepository } from "@/lib/repositories/locations-repository";
import { linkEmailAccount } from "@/lib/api/email-link";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import { withLocalPg } from "@/lib/db/local-postgres";
import { lookupCountryIso, lookupCountryIsoByName } from "@/lib/geo/country-iso";

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams.get("q");
    const withBranchesOnly = request.nextUrl.searchParams.get("withBranchesOnly") === "true";
    let countries = await locationsRepository.listCountries({ query: q, limit: 500 });

    if (withBranchesOnly) {
      const branchCountryIds = await withLocalPg(async (sql) => {
        const rows = await sql`
          select distinct country_id from public.country_branches where deleted_at is null and country_id is not null
          union
          select distinct country_id from public.city_branches where deleted_at is null and country_id is not null
        `;
        return rows.map((r: any) => String(r.country_id));
      });
      if (branchCountryIds && branchCountryIds.length > 0) {
        const branchCountrySet = new Set(branchCountryIds);
        countries = countries.filter((c) => branchCountrySet.has(c.id));
      }
    }

    let session = null;
    try {
      session = await requireErpSession();
    } catch {
      // Unauthenticated public access for login form dropdowns
    }

    const bypassScope = request.nextUrl.searchParams.get("all") === "true";
    if (session && !session.isSuperAdmin && !bypassScope && session.countryIds?.length > 0) {
      const allowed = new Set(session.countryIds);
      const filtered = countries.filter((c) => allowed.has(c.id));
      if (filtered.length > 0) countries = filtered;
    }

    // Dropdown/report labels follow the active language; iso codes/emails/technical
    // fields are left untouched (only `name` is a registered translatable field).
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang") || request.nextUrl.searchParams.get("language"));
    countries = await localizeRecordNames(countries, "countries", "name", lang);

    return apiOk({ countries });
  } catch (error) {
    return handleApiError(error);
  }
}

function getCountryDetails(code: string) {
  const c = code.trim().toUpperCase();
  const known = lookupCountryIso(c);
  if (known) {
    const tld = known.iso2.toLowerCase();
    return {
      iso2: known.iso2,
      iso3: known.iso3,
      currency: known.currency,
      phoneCode: known.phoneCode,
      officialEmail: `official@dgt.${tld}`,
      adminEmail: `admin@dgt.${tld}`
    };
  }
  if (c === "PK" || c === "PAK") {
    return { iso2: "PK", iso3: "PAK", currency: "PKR", phoneCode: "+92", officialEmail: "official@dgt.pk", adminEmail: "admin@dgt.pk" };
  } else if (c === "IN" || c === "IND") {
    return { iso2: "IN", iso3: "IND", currency: "INR", phoneCode: "+91", officialEmail: "official@dgt.in", adminEmail: "admin@dgt.in" };
  } else if (c === "AE" || c === "ARE" || c === "UAE") {
    return { iso2: "AE", iso3: "ARE", currency: "AED", phoneCode: "+971", officialEmail: "official@dgt.ae", adminEmail: "admin@dgt.ae" };
  } else if (c === "IR" || c === "IRN") {
    return { iso2: "IR", iso3: "IRN", currency: "IRR", phoneCode: "+98", officialEmail: "official@dgt.ir", adminEmail: "admin@dgt.ir" };
  } else if (c === "AF" || c === "AFG") {
    return { iso2: "AF", iso3: "AFG", currency: "AFN", phoneCode: "+93", officialEmail: "official@dgt.af", adminEmail: "admin@dgt.af" };
  }
  return {
    iso2: c.slice(0, 2),
    iso3: c.length === 3 ? c : c.slice(0, 3) + "X",
    currency: "USD",
    phoneCode: null,
    officialEmail: `official@dgt.${c.toLowerCase()}`,
    adminEmail: `admin@dgt.${c.toLowerCase()}`
  };
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) {
      throw new Error("Only Super Admin can create countries.");
    }

    const body = (await request.json()) as {
      name: string;
      iso2: string;
      iso3?: string | null;
      currencyCode?: string | null;
      defaultLanguageCode?: string | null;
      officialEmail?: string | null;
      adminEmail?: string | null;
      whatsappNumber?: string | null;
    };

    if (!body.name?.trim() || !body.iso2?.trim()) {
      throw new Error("Country Name and Country Code (ISO2) are required");
    }

    // A real ISO country typed by name (e.g. "Kyrgyzstan") gets its true ISO2/ISO3/currency/phone code,
    // never the first-letters guess a form may send; unknown names keep the submitted values.
    const byName = lookupCountryIsoByName(body.name);
    const details = getCountryDetails(byName?.iso2 ?? body.iso2);

    const country = await locationsRepository.createCountry({
      name: body.name,
      iso2: details.iso2,
      iso3: byName ? details.iso3 : body.iso3 || details.iso3,
      currencyCode: byName ? details.currency : body.currencyCode || details.currency,
      defaultLanguageCode: body.defaultLanguageCode || "en",
      phoneCode: details.phoneCode,
      officialEmail: byName ? details.officialEmail : body.officialEmail || details.officialEmail,
      adminEmail: byName ? details.adminEmail : body.adminEmail || details.adminEmail,
      whatsappNumber: body.whatsappNumber || null,
      originalLanguage: session.preferredLanguage ?? "en"
    });

    const mailboxLink = await linkEmailAccount({
      countryId: country.id,
      scope: "country",
      displayName: `${country.name} Official`,
      emailAddress: country.official_email,
      adminEmail: country.admin_email
    });

    return apiCreated({ country, mailboxLink });
  } catch (error) {
    return handleApiError(error);
  }
}
