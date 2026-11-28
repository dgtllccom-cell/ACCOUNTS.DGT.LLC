import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { allocateFormSerials } from "@/lib/services/form-serials";
import { withLocalPg, withReadPg, getDbUrl } from "@/lib/db/local-postgres";
import { nameMatches } from "@/lib/utils/person-duplicate-match";
import { searchRecordIdsByTranslation } from "@/lib/i18n/localize-records";
import { isAuthorizedNameTranslation } from "@/lib/i18n/customer-name";

export type CustomerRow = {
  id: string;
  country_id: string;
  address_country_id?: string | null;
  address_country_name?: string | null;
  state_province_id: string | null;
  district_id: string | null;
  city_id: string | null;
  area_location_id: string | null;
  country_name?: string | null;
  state_province_name?: string | null;
  district_name?: string | null;
  city_name?: string | null;
  created_by_name?: string | null;
  customer_name: string;
  first_name: string | null;
  last_name: string | null;
  father_name: string | null;
  gender: string | null;
  photo_url: string | null;
  person_code: string | null;
  company_name: string | null;
  contact_person: string | null;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  original_language_code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  employee_code?: string | null;
  employee_designation?: string | null;
  employee_department?: string | null;
  is_employee?: boolean;
  is_truck_owner?: boolean;
  is_truck_driver?: boolean;
  accounts_count?: number;
  banks_count?: number;
  is_clearing_agent?: boolean;
  companies_count?: number;
  linked_companies?: CustomerLinkedCompany[];
  branches_count?: number;
  linked_branches?: CustomerLinkedBranch[];
  original_customer_name?: string | null;
  customer_name_en?: string | null;
  customer_name_ur?: string | null;
  customer_name_ar?: string | null;
  customer_name_fa?: string | null;
  customer_name_ps?: string | null;
  native_customer_name?: string | null;
  /** The stored translations of customer_name are an authorized version (see lib/i18n/customer-name.ts). */
  name_translation_authorized?: boolean;
};

export type CustomerLinkedCompany = {
  id: string;
  name: string;
  code?: string | null;
  legal_name?: string | null;
  country_id?: string | null;
};

export type CustomerLinkedBranch = {
  id: string;
  name: string;
  code?: string | null;
  type: string;
  country_id?: string | null;
  country_name?: string | null;
  company_id?: string | null;
  company_name?: string | null;
};

export type CustomerContactRow = {
  id: string;
  customer_id: string;
  contact_type: string;
  contact_value: string;
  is_primary: boolean;
  created_at: string;
};

export type CustomerRegistrationRow = {
  id: string;
  customer_id: string;
  registration_type: string;
  registration_value: string;
  created_at: string;
};

const CUSTOMER_COLUMNS = [
  "id", "country_id", "address_country_id", "state_province_id", "district_id", "city_id", "area_location_id",
  "customer_name", "first_name", "last_name", "father_name", "gender", "photo_url", "person_code",
  "company_name", "contact_person", "mobile", "whatsapp", "email", "address",
  "notes", "original_language_code", "is_active", "created_at", "updated_at"
];

/** Turns the raw record_translations metadata columns into the single `name_translation_authorized` flag the UI relies on. */
function withNameAuthorization<T extends Record<string, any>>(row: T): T {
  const { name_trans_source, name_trans_status, name_trans_engine, name_trans_human, ...rest } = row as any;
  return {
    ...rest,
    name_translation_authorized: isAuthorizedNameTranslation({
      source: name_trans_source,
      translation_status: name_trans_status,
      translated_by_engine: name_trans_engine,
      human_corrected: Boolean(name_trans_human)
    })
  } as T;
}

function cleanQuery(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export class CustomersRepository {
  async findDuplicateCandidates(name: string, countryId: string | null) {
    const normalizedName = cleanQuery(name);
    if (!normalizedName) return [];
    const pattern = `%${normalizedName.replace(/[\\%_]/g, "\\$&")}%`;
    type Candidate = Pick<CustomerRow, "id" | "customer_name" | "person_code" | "father_name" | "mobile" | "email">;
    const viaPg = await withReadPg((sql) => sql<Candidate[]>`
      SELECT id, customer_name, person_code, father_name, mobile, email
      FROM public.customers
      WHERE deleted_at IS NULL
        AND customer_name ILIKE ${pattern}
        AND (${countryId ? sql`country_id = ${countryId}::uuid` : sql`true`})
      ORDER BY customer_name, id
      LIMIT 10
    `);
    let candidates: Candidate[];
    if (viaPg !== null) {
      candidates = viaPg;
    } else {
      // The generated Supabase types predate the person_code column.
      const supabase = createSupabaseAdminClient() as any;
      let query = supabase.from("customers")
        .select("id, customer_name, person_code, father_name, mobile, email")
        .is("deleted_at", null)
        .ilike("customer_name", pattern)
        .order("customer_name").order("id");
      if (countryId) query = query.eq("country_id", countryId);
      const { data, error } = await query.limit(10);
      if (error) throw error;
      candidates = (data ?? []) as Candidate[];
    }
    return candidates.filter((candidate) => nameMatches(candidate.customer_name, name)).map((candidate) => ({
      id: candidate.id,
      personCode: candidate.person_code,
      name: candidate.customer_name,
      fatherName: candidate.father_name,
      mobile: candidate.mobile,
      email: candidate.email,
    }));
  }

  // `customers` has scoped RLS (customers_scope_read) and this app's Supabase client is not
  // guaranteed to carry a real service-role key that bypasses RLS on its own — confirmed live:
  // list search silently returned an empty array and getById threw "Cannot coerce the result
  // to a single JSON object" (PostgREST's 0-rows-under-RLS error for .single()). Reads go
  // through a direct Postgres connection (DATABASE_URL, via withLocalPg — same proven bypass
  // already used by companies-repository.ts) when available, falling back to the Supabase
  // client otherwise. See banks-repository.ts for the same pattern.
  async search(input: { query?: string | null; countryId?: string | null; limit?: number }) {
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 500);
    const q = cleanQuery(input.query ?? "");
    const like = q ? `%${q}%` : null;

    // Multilingual search: an approved transliteration of a customer/company name (never a
    // guess — see the master-data no-guess policy) should also match. Central resolver,
    // same as goods-repository.ts.
    const translatedMatchIds = q
      ? await searchRecordIdsByTranslation("customers", ["customer_name", "company_name", "contact_person"], q)
      : [];

    // read path → shared process-lifetime pool (no per-request connect/TLS cost)
    const viaPg = await withReadPg(async (sql) => {
      const rows = await sql`
        SELECT 
          c.id, c.country_id, c.address_country_id, c.state_province_id, c.district_id, c.city_id, c.area_location_id,
          c.customer_name,
          c.customer_name as original_customer_name,
          name_trans.english_text as customer_name_en,
          name_trans.urdu_text as customer_name_ur,
          name_trans.arabic_text as customer_name_ar,
          name_trans.persian_text as customer_name_fa,
          name_trans.pashto_text as customer_name_ps,
          name_trans.source as name_trans_source,
          name_trans.translation_status as name_trans_status,
          name_trans.translated_by_engine as name_trans_engine,
          (name_trans.corrected_by IS NOT NULL) as name_trans_human,
          COALESCE(
            NULLIF(name_trans.urdu_text, c.customer_name),
            NULLIF(name_trans.arabic_text, c.customer_name),
            NULLIF(name_trans.persian_text, c.customer_name),
            NULLIF(name_trans.pashto_text, c.customer_name)
          ) as native_customer_name,
          c.first_name, c.last_name, c.father_name, c.gender, c.photo_url, c.person_code,
          c.company_name, c.contact_person, c.mobile, c.whatsapp, c.email, c.address,
          c.notes, c.original_language_code, c.is_active, c.created_at, c.updated_at,
          cnt.name as country_name, addr_country.name as address_country_name,
          sp.name as state_province_name,
          di.name as district_name,
          ct.name as city_name,
          emp.employee_code,
          emp.designation as employee_designation,
          emp.department as employee_department,
          (emp.employee_code IS NOT NULL) as is_employee,
          COALESCE(trk.is_truck_owner, false) as is_truck_owner,
          COALESCE(trk.is_truck_driver, false) as is_truck_driver,
          COALESCE(act.accounts_count, 0) as accounts_count,
          COALESCE(bnk.banks_count, 0) as banks_count,
          (COALESCE(clr.clearing_count, 0) > 0) as is_clearing_agent,
          COALESCE(comps.companies_count, 0) as companies_count,
          comps.linked_companies,
          COALESCE(brs.branches_count, 0) as branches_count,
          brs.linked_branches
        FROM ${q ? sql`public.customers` : sql`(
          SELECT * FROM public.customers
          WHERE deleted_at IS NULL
            AND (${input.countryId ? sql`country_id = ${input.countryId}::uuid` : sql`true`})
          ORDER BY customer_name, id
          LIMIT ${limit}
        )`} c
        LEFT JOIN LATERAL (
          SELECT 
            rt.english_text,
            rt.urdu_text,
            rt.arabic_text,
            rt.persian_text,
            rt.pashto_text,
            rt.original_text,
            rt.original_language_code,
            rt.source,
            rt.translation_status,
            rt.translated_by_engine,
            rt.corrected_by
          FROM public.record_translations rt
          WHERE rt.record_table = 'customers' 
            AND rt.record_id = c.id 
            AND rt.field_name = 'customer_name'
            AND rt.deleted_at IS NULL
          LIMIT 1
        ) name_trans ON true
        LEFT JOIN public.countries cnt ON c.country_id = cnt.id
        LEFT JOIN public.countries addr_country ON c.address_country_id = addr_country.id
        LEFT JOIN public.states_provinces sp ON c.state_province_id = sp.id
        LEFT JOIN public.districts di ON c.district_id = di.id
        LEFT JOIN public.cities ct ON c.city_id = ct.id
        LEFT JOIN LATERAL (
          SELECT 
            COUNT(*)::int as companies_count,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', comp.id,
                  'name', comp.name,
                  'code', comp.company_code,
                  'legal_name', comp.legal_name,
                  'country_id', comp.country_id
                ) ORDER BY comp.created_at DESC
              ) FILTER (WHERE comp.id IS NOT NULL),
              '[]'::json
            ) as linked_companies
          FROM public.companies comp
          WHERE (comp.owner_person_id = c.id OR comp.owner_name ILIKE c.customer_name OR comp.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1))
            AND comp.deleted_at IS NULL
        ) comps ON true
        LEFT JOIN LATERAL (
          SELECT 
            COUNT(*)::int as branches_count,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', br.id,
                  'name', br.name,
                  'code', br.code,
                  'type', br.branch_type,
                  'country_id', br.country_id,
                  'country_name', br.country_name,
                  'company_id', br.company_id,
                  'company_name', br.company_name
                ) ORDER BY br.name ASC
              ) FILTER (WHERE br.id IS NOT NULL),
              '[]'::json
            ) as linked_branches
          FROM (
            SELECT cb.id, cb.name, cb.code, 'country' as branch_type, cb.country_id, cnt.name as country_name, cb.company_id, comp.name as company_name
            FROM public.country_branches cb
            LEFT JOIN public.countries cnt ON cnt.id = cb.country_id
            LEFT JOIN public.companies comp ON comp.id = cb.company_id
            WHERE (cb.owner_customer_id = c.id OR cb.owner_name ILIKE c.customer_name OR cb.owner_name ILIKE '%' || SPLIT_PART(c.customer_name, ' ', 1) || '%' OR cb.company_id IN (SELECT comp2.id FROM public.companies comp2 WHERE comp2.owner_person_id = c.id OR comp2.owner_name ILIKE c.customer_name OR comp2.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1)))
              AND cb.deleted_at IS NULL
            UNION ALL
            SELECT ctb.id, ctb.name, ctb.code, 'city' as branch_type, ctb.country_id, cnt.name as country_name, ctb.company_id, comp.name as company_name
            FROM public.city_branches ctb
            LEFT JOIN public.countries cnt ON cnt.id = ctb.country_id
            LEFT JOIN public.companies comp ON comp.id = ctb.company_id
            WHERE (ctb.owner_customer_id = c.id OR ctb.owner_name ILIKE c.customer_name OR ctb.owner_name ILIKE '%' || SPLIT_PART(c.customer_name, ' ', 1) || '%' OR ctb.company_id IN (SELECT comp3.id FROM public.companies comp3 WHERE comp3.owner_person_id = c.id OR comp3.owner_name ILIKE c.customer_name OR comp3.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1)))
              AND ctb.deleted_at IS NULL
          ) br
        ) brs ON true
        LEFT JOIN LATERAL (
          SELECT e.employee_code, e.designation, e.department
          FROM public.employees e
          WHERE e.person_master_id = c.id
          ORDER BY e.created_at DESC
          LIMIT 1
        ) emp ON true
        LEFT JOIN LATERAL (
          SELECT 
            bool_or(t.owner_person_id = c.id) as is_truck_owner,
            bool_or(t.driver_person_id = c.id) as is_truck_driver
          FROM public.trucks t
          WHERE t.owner_person_id = c.id OR t.driver_person_id = c.id
        ) trk ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int as accounts_count
          FROM public.enterprise_accounts ea
          WHERE ea.customer_id = c.id AND ea.deleted_at IS NULL
        ) act ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int as banks_count
          FROM public.banks b
          WHERE b.owner_person_id = c.id AND b.deleted_at IS NULL
        ) bnk ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int as clearing_count
          FROM public.clearing_agents ca
          WHERE ca.person_id = c.id AND ca.deleted_at IS NULL
        ) clr ON true
        WHERE c.deleted_at IS NULL
          AND (${input.countryId ? sql`c.country_id = ${input.countryId}::uuid` : sql`true`})
          AND (${
            like
              ? sql`(c.id::text ILIKE ${like} OR c.person_code ILIKE ${like} OR c.customer_name ILIKE ${like} OR c.first_name ILIKE ${like} OR c.last_name ILIKE ${like} OR c.father_name ILIKE ${like} OR c.company_name ILIKE ${like} OR c.contact_person ILIKE ${like} OR c.email ILIKE ${like} OR c.mobile ILIKE ${like} OR c.whatsapp ILIKE ${like} OR c.address ILIKE ${like} OR c.notes ILIKE ${like}
                  OR name_trans.english_text ILIKE ${like} OR name_trans.urdu_text ILIKE ${like} OR name_trans.arabic_text ILIKE ${like} OR name_trans.persian_text ILIKE ${like} OR name_trans.pashto_text ILIKE ${like}
                  OR emp.employee_code ILIKE ${like} OR emp.designation ILIKE ${like} OR emp.department ILIKE ${like}
                  OR EXISTS (SELECT 1 FROM public.customer_registrations cr WHERE cr.customer_id = c.id AND cr.deleted_at IS NULL AND cr.registration_value ILIKE ${like}) ${
                  translatedMatchIds.length > 0 ? sql`OR c.id = ANY(${translatedMatchIds}::uuid[])` : sql``
                })`
              : sql`true`
          })
        ORDER BY c.customer_name, c.id
        LIMIT ${limit}
      `;
      return { customers: (rows as unknown as CustomerRow[]).map(withNameAuthorization), limit };
    });
    if (viaPg) return viaPg;

    const supabase = createSupabaseAdminClient() as any;
    let query = supabase
      .from("customers")
      .select(CUSTOMER_COLUMNS.join(", "))
      .is("deleted_at", null)
      .order("customer_name", { ascending: true });

    if (input.countryId) query = query.eq("country_id", input.countryId);
    if (q) {
      query = query.or(
        [
          `customer_name.ilike.${like}`,
          `father_name.ilike.${like}`,
          `person_code.ilike.${like}`,
          `company_name.ilike.${like}`,
          `contact_person.ilike.${like}`,
          `email.ilike.${like}`,
          `mobile.ilike.${like}`,
          `whatsapp.ilike.${like}`
        ].join(",")
      );
    }

    const { data, error } = await query.limit(limit);
    if (error) {
      console.warn("Customers query fallback warning:", error.message);
      return { customers: [], limit };
    }
    return { customers: (data ?? []) as CustomerRow[], limit };
  }

  async getById(id: string): Promise<CustomerRow | null> {
    // When a direct DB URL is configured the pg read is AUTHORITATIVE: a `null` result
    // means "no such customer" (deleted / bad id / stale reference), NOT "pg unavailable".
    // Previously `if (viaPg) return viaPg` treated that null as a fall-through and hit the
    // Supabase `.single()` path, which throws "Cannot coerce the result to a single JSON
    // object" on 0 rows and surfaced as a 500. Only fall back to Supabase when there is
    // genuinely no DATABASE_URL.
    if (getDbUrl()) {
      return (await withReadPg(async (sql) => {
        const rows = await sql`
          SELECT
            c.id, c.country_id, c.address_country_id, c.state_province_id, c.district_id, c.city_id, c.area_location_id,
            c.customer_name,
            c.customer_name as original_customer_name,
            name_trans.english_text as customer_name_en,
            name_trans.urdu_text as customer_name_ur,
            name_trans.arabic_text as customer_name_ar,
            name_trans.persian_text as customer_name_fa,
            name_trans.pashto_text as customer_name_ps,
            name_trans.source as name_trans_source,
            name_trans.translation_status as name_trans_status,
            name_trans.translated_by_engine as name_trans_engine,
            (name_trans.corrected_by IS NOT NULL) as name_trans_human,
            COALESCE(
              NULLIF(name_trans.urdu_text, c.customer_name),
              NULLIF(name_trans.arabic_text, c.customer_name),
              NULLIF(name_trans.persian_text, c.customer_name),
              NULLIF(name_trans.pashto_text, c.customer_name)
            ) as native_customer_name,
            c.first_name, c.last_name, c.father_name, c.gender, c.photo_url, c.person_code,
            c.company_name, c.contact_person, c.mobile, c.whatsapp, c.email, c.address,
            c.notes, c.original_language_code, c.is_active, c.created_at, c.updated_at,
            cnt.name as country_name, addr_country.name as address_country_name,
            sp.name as state_province_name,
            di.name as district_name,
            ct.name as city_name,
            p.full_name as created_by_name,
            COALESCE(comps.companies_count, 0) as companies_count,
            comps.linked_companies,
            COALESCE(brs.branches_count, 0) as branches_count,
            brs.linked_branches
          FROM public.customers c
          LEFT JOIN LATERAL (
            SELECT 
              rt.english_text,
              rt.urdu_text,
              rt.arabic_text,
              rt.persian_text,
              rt.pashto_text,
              rt.original_text,
              rt.original_language_code,
              rt.source,
              rt.translation_status,
              rt.translated_by_engine,
              rt.corrected_by
            FROM public.record_translations rt
            WHERE rt.record_table = 'customers' 
              AND rt.record_id = c.id 
              AND rt.field_name = 'customer_name'
              AND rt.deleted_at IS NULL
            LIMIT 1
          ) name_trans ON true
          LEFT JOIN public.countries cnt ON c.country_id = cnt.id
          LEFT JOIN public.countries addr_country ON c.address_country_id = addr_country.id
          LEFT JOIN public.states_provinces sp ON c.state_province_id = sp.id
          LEFT JOIN public.districts di ON c.district_id = di.id
          LEFT JOIN public.cities ct ON c.city_id = ct.id
          LEFT JOIN public.profiles p ON c.created_by = p.id
          LEFT JOIN LATERAL (
            SELECT 
              COUNT(*)::int as companies_count,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', comp.id,
                    'name', comp.name,
                    'code', comp.company_code,
                    'legal_name', comp.legal_name,
                    'country_id', comp.country_id
                  ) ORDER BY comp.created_at DESC
                ) FILTER (WHERE comp.id IS NOT NULL),
                '[]'::json
              ) as linked_companies
            FROM public.companies comp
            WHERE (comp.owner_person_id = c.id OR comp.owner_name ILIKE c.customer_name OR comp.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1))
              AND comp.deleted_at IS NULL
          ) comps ON true
          LEFT JOIN LATERAL (
            SELECT 
              COUNT(*)::int as branches_count,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', br.id,
                    'name', br.name,
                    'code', br.code,
                    'type', br.branch_type,
                    'country_id', br.country_id,
                    'country_name', br.country_name,
                    'company_id', br.company_id,
                    'company_name', br.company_name
                  ) ORDER BY br.name ASC
                ) FILTER (WHERE br.id IS NOT NULL),
                '[]'::json
              ) as linked_branches
            FROM (
              SELECT cb.id, cb.name, cb.code, 'country' as branch_type, cb.country_id, cnt.name as country_name, cb.company_id, comp.name as company_name
              FROM public.country_branches cb
              LEFT JOIN public.countries cnt ON cnt.id = cb.country_id
              LEFT JOIN public.companies comp ON comp.id = cb.company_id
              WHERE (cb.owner_customer_id = c.id OR cb.owner_name ILIKE c.customer_name OR cb.owner_name ILIKE '%' || SPLIT_PART(c.customer_name, ' ', 1) || '%' OR cb.company_id IN (SELECT comp2.id FROM public.companies comp2 WHERE comp2.owner_person_id = c.id OR comp2.owner_name ILIKE c.customer_name OR comp2.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1)))
                AND cb.deleted_at IS NULL
              UNION ALL
              SELECT ctb.id, ctb.name, ctb.code, 'city' as branch_type, ctb.country_id, cnt.name as country_name, ctb.company_id, comp.name as company_name
              FROM public.city_branches ctb
              LEFT JOIN public.countries cnt ON cnt.id = ctb.country_id
              LEFT JOIN public.companies comp ON comp.id = ctb.company_id
              WHERE (ctb.owner_customer_id = c.id OR ctb.owner_name ILIKE c.customer_name OR ctb.owner_name ILIKE '%' || SPLIT_PART(c.customer_name, ' ', 1) || '%' OR ctb.company_id IN (SELECT comp3.id FROM public.companies comp3 WHERE comp3.owner_person_id = c.id OR comp3.owner_name ILIKE c.customer_name OR comp3.owner_name ILIKE SPLIT_PART(c.customer_name, ' ', 1)))
                AND ctb.deleted_at IS NULL
            ) br
          ) brs ON true
          WHERE c.id = ${id}::uuid AND c.deleted_at IS NULL LIMIT 1
        `;
        return rows[0] ? withNameAuthorization(rows[0] as unknown as CustomerRow) : null;
      }));
    }

    const supabase = createSupabaseAdminClient() as any;
    const { data, error } = await supabase
      .from("customers")
      .select(CUSTOMER_COLUMNS.join(", "))
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as CustomerRow) ?? null;
  }

  async getContacts(customerId: string) {
    const viaPg = await withReadPg(async (sql) => {
      const rows = await sql`
        SELECT id, customer_id, contact_type, contact_value, is_primary, created_at
        FROM public.customer_contacts
        WHERE customer_id = ${customerId}::uuid AND deleted_at IS NULL
        ORDER BY is_primary DESC, created_at ASC
      `;
      return rows as unknown as CustomerContactRow[];
    });
    if (viaPg) return viaPg;

    const supabase = createSupabaseAdminClient() as any;
    const { data, error } = await supabase
      .from("customer_contacts")
      .select("id, customer_id, contact_type, contact_value, is_primary, created_at")
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as CustomerContactRow[];
  }

  async getRegistrations(customerId: string) {
    const viaPg = await withReadPg(async (sql) => {
      const rows = await sql`
        SELECT id, customer_id, registration_type, registration_value, created_at
        FROM public.customer_registrations
        WHERE customer_id = ${customerId}::uuid AND deleted_at IS NULL
        ORDER BY created_at ASC
      `;
      return rows as unknown as CustomerRegistrationRow[];
    });
    if (viaPg) return viaPg;

    const supabase = createSupabaseAdminClient() as any;
    const { data, error } = await supabase
      .from("customer_registrations")
      .select("id, customer_id, registration_type, registration_value, created_at")
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as CustomerRegistrationRow[];
  }

  async create(input: {
    countryId?: string | null;
    addressCountryId?: string | null;
    stateProvinceId?: string | null;
    districtId?: string | null;
    cityId?: string | null;
    areaLocationId?: string | null;
    customerName: string;
    firstName?: string | null;
    lastName?: string | null;
    fatherName?: string | null;
    gender?: string | null;
    photoUrl?: string | null;
    companyName?: string | null;
    contactPerson?: string | null;
    mobile?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    address?: string | null;
    notes?: string | null;
    originalLanguageCode: string;
    actorId?: string | null;
  }) {
    const now = new Date().toISOString();

    const viaPg = await withLocalPg(async (sql) => {
      let resolvedCountryId: string | null = null;
      if (input.countryId) {
        const [c] = await sql`SELECT id FROM public.countries WHERE id = ${input.countryId}::uuid LIMIT 1`;
        if (c) resolvedCountryId = c.id;
      }
      if (!resolvedCountryId && input.addressCountryId !== undefined) {
        throw new Error("Assigned customer country is invalid.");
      }
      if (!resolvedCountryId) {
        const [c] = await sql`SELECT id FROM public.countries WHERE is_active = true ORDER BY name ASC LIMIT 1`;
        resolvedCountryId = c?.id ?? null;
      }

      let validStateId: string | null = null;
      if (input.stateProvinceId) {
        try {
          const [st] = await sql`SELECT id FROM public.states_provinces WHERE id = ${input.stateProvinceId}::uuid LIMIT 1`;
          if (st) validStateId = st.id;
        } catch {
          validStateId = null;
        }
      }

      let validDistrictId: string | null = null;
      if (input.districtId) {
        try {
          const [dst] = await sql`SELECT id FROM public.districts WHERE id = ${input.districtId}::uuid LIMIT 1`;
          if (dst) validDistrictId = dst.id;
        } catch {
          validDistrictId = null;
        }
      }

      let validCityId: string | null = null;
      if (input.cityId) {
        try {
          const [ct] = await sql`SELECT id FROM public.cities WHERE id = ${input.cityId}::uuid LIMIT 1`;
          if (ct) validCityId = ct.id;
        } catch {
          validCityId = null;
        }
      }

      let validAreaId: string | null = null;
      if (input.areaLocationId) {
        try {
          const [ar] = await sql`SELECT id FROM public.area_locations WHERE id = ${input.areaLocationId}::uuid LIMIT 1`;
          if (ar) validAreaId = ar.id;
        } catch {
          validAreaId = null;
        }
      }

      let validActorId: string | null = null;
      if (input.actorId) {
        try {
          const [prof] = await sql`SELECT id FROM public.users WHERE id = ${input.actorId}::uuid LIMIT 1`;
          if (prof) validActorId = prof.id;
        } catch {
          validActorId = null;
        }
      }

      // Names may repeat across customers, companies, branches and owners: the same person or name can be used in many places.
      // Each customer still gets its own person_code.

      const insertRow = {
        country_id: resolvedCountryId,
        address_country_id: input.addressCountryId ?? null,
        state_province_id: validStateId,
        district_id: validDistrictId,
        city_id: validCityId,
        area_location_id: validAreaId,
        customer_name: input.customerName.trim(),
        first_name: input.firstName?.trim() || null,
        last_name: input.lastName?.trim() || null,
        father_name: input.fatherName?.trim() || null,
        gender: input.gender ?? null,
        photo_url: input.photoUrl ?? null,
        company_name: input.companyName ?? null,
        contact_person: input.contactPerson ?? null,
        mobile: input.mobile ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        notes: input.notes ?? null,
        original_language_code: input.originalLanguageCode,
        is_active: true,
        created_by: validActorId,
        created_at: now,
        updated_at: now
      };

      const rows = await sql`INSERT INTO public.customers ${sql(insertRow)} RETURNING id`;
      const createdId = (rows[0] as any).id as string;

      try {
        const serials = await allocateFormSerials("customers", { countryId: resolvedCountryId, branchKey: !input.addressCountryId || input.addressCountryId === resolvedCountryId ? input.cityId ?? null : null });
        const serialPatch = {
          super_admin_serial: serials.superAdminSerial,
          country_serial: serials.countrySerial,
          branch_serial: serials.branchSerial,
          entry_serial: serials.entrySerial
        };
        await sql`UPDATE public.customers SET ${sql(serialPatch)} WHERE id = ${createdId}::uuid`;
      } catch { /* non-fatal */ }

      // Person Master identity code (PER-000001 style) — a single global sequence, distinct
      // from the 4-scope allocateFormSerials() engine above (that one is for transactional
      // forms; a person identity only needs one clean global number, not country/branch/entry
      // variants). Calls next_entity_serial() directly on the same connection rather than via
      // the Supabase admin client, matching this repository's established direct-Postgres
      // preference (see class-level comment).
      try {
        const [row] = await sql`SELECT next_entity_serial('global', 'GLOBAL', 'person', 'PER') AS code`;
        if (row?.code) {
          await sql`UPDATE public.customers SET person_code = ${row.code} WHERE id = ${createdId}::uuid AND person_code IS NULL`;
        }
      } catch { /* non-fatal */ }

      return createdId;
    });

    if (!viaPg) {
      throw new Error("Customer create requires DATABASE_URL connection.");
    }
    return viaPg as string;
  }

  async insertContacts(customerId: string, contacts: Array<{ type: string; value: string; isPrimary?: boolean }>) {
    if (!contacts.length) return;
    const rows = contacts.map((c) => ({
      customer_id: customerId,
      contact_type: c.type,
      contact_value: c.value,
      is_primary: Boolean(c.isPrimary)
    }));

    const viaPg = await withLocalPg(async (sql) => {
      await sql`INSERT INTO public.customer_contacts ${sql(rows)}`;
      return true;
    });
    if (viaPg) return;

    const supabase = createSupabaseAdminClient() as any;
    const { error } = await supabase.from("customer_contacts").insert(rows);
    if (error) throw new Error(error.message);
  }

  async insertRegistrations(
    customerId: string,
    regs: Array<{ type: string; value: string }>
  ) {
    if (!regs.length) return;
    const rows = regs.map((r) => ({
      customer_id: customerId,
      registration_type: r.type,
      registration_value: r.value
    }));

    const viaPg = await withLocalPg(async (sql) => {
      await sql`INSERT INTO public.customer_registrations ${sql(rows)}`;
      return true;
    });
    if (viaPg) return;

    const supabase = createSupabaseAdminClient() as any;
    const { error } = await supabase.from("customer_registrations").insert(rows);
    if (error) throw new Error(error.message);
  }

  async update(
    id: string,
    input: Partial<{
      addressCountryId: string | null;
      stateProvinceId: string | null;
      districtId: string | null;
      cityId: string | null;
      areaLocationId: string | null;
      customerName: string;
      firstName: string | null;
      lastName: string | null;
      fatherName: string | null;
      gender: string | null;
      photoUrl: string | null;
      companyName: string | null;
      contactPerson: string | null;
      mobile: string | null;
      whatsapp: string | null;
      email: string | null;
      address: string | null;
      notes: string | null;
      originalLanguageCode: string;
      isActive: boolean;
    }>
  ) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ("addressCountryId" in input) patch.address_country_id = input.addressCountryId;
    if ("stateProvinceId" in input) patch.state_province_id = input.stateProvinceId;
    if ("districtId" in input) patch.district_id = input.districtId;
    if ("cityId" in input) patch.city_id = input.cityId;
    if ("areaLocationId" in input) patch.area_location_id = input.areaLocationId;
    if ("customerName" in input) patch.customer_name = input.customerName;
    if ("firstName" in input) patch.first_name = input.firstName;
    if ("lastName" in input) patch.last_name = input.lastName;
    if ("fatherName" in input) patch.father_name = input.fatherName;
    if ("gender" in input) patch.gender = input.gender;
    if ("photoUrl" in input) patch.photo_url = input.photoUrl;
    if ("companyName" in input) patch.company_name = input.companyName;
    if ("contactPerson" in input) patch.contact_person = input.contactPerson;
    if ("mobile" in input) patch.mobile = input.mobile;
    if ("whatsapp" in input) patch.whatsapp = input.whatsapp;
    if ("email" in input) patch.email = input.email;
    if ("address" in input) patch.address = input.address;
    if ("notes" in input) patch.notes = input.notes;
    if ("originalLanguageCode" in input) patch.original_language_code = input.originalLanguageCode;
    if ("isActive" in input) patch.is_active = input.isActive;

    const viaPg = await withLocalPg(async (sql) => {
      await sql`UPDATE public.customers SET ${sql(patch)} WHERE id = ${id}::uuid AND deleted_at IS NULL`;
      return true;
    });
    if (!viaPg) {
      const supabase = createSupabaseAdminClient() as any;
      const { error } = await supabase.from("customers").update(patch).eq("id", id).is("deleted_at", null);
      if (error) throw new Error(error.message);
    }
    // Translation write stays the sole responsibility of customers-service.ts.update() — see
    // the note in create() above.
  }

  async softDelete(id: string) {
    const patch = { deleted_at: new Date().toISOString(), updated_at: new Date().toISOString(), is_active: false };
    const viaPg = await withLocalPg(async (sql) => {
      await sql`UPDATE public.customers SET ${sql(patch)} WHERE id = ${id}::uuid AND deleted_at IS NULL`;
      return true;
    });
    if (viaPg) return;

    const supabase = createSupabaseAdminClient() as any;
    const { error } = await supabase
      .from("customers")
      .update(patch)
      .eq("id", id)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
  }
}

export const customersRepository = new CustomersRepository();
