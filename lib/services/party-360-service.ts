import { withLocalPg } from "@/lib/db/local-postgres";
import { recordInHierarchyScope } from "@/lib/api/scope-middleware";
import type { ErpSession } from "@/lib/auth/session";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { transliterateProperNoun } from "@/lib/i18n/transliteration";
import { localizeRecordNames, localizeRecordFields, translationMatchSet } from "@/lib/i18n/localize-records";
import { nameMatches } from "@/lib/utils/person-duplicate-match";
import { isAuthorizedNameTranslation, resolveCustomerName } from "@/lib/i18n/customer-name";

export type PartyAffiliationSummary = {
  customerId?: string;
  customerCode?: string;
  customerName: string;
  /** The name to show in the selected language: an authorized translation, otherwise the saved (legal) name. */
  customerDisplayName?: string;
  /** The name exactly as it was saved — searchable in every language, never shown in place of the display name. */
  savedCustomerName?: string;
  fatherName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  gender?: string | null;
  mobile?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address?: string | null;
  countryName?: string | null;
  stateName?: string | null;
  cityName?: string | null;
  partyType?: string | null;
  
  // Cross-system affiliations
  companies: Array<{
    id: string;
    name: string;
    legalName?: string;
    businessType?: string;
    cityName?: string;
    countryName?: string;
    ownerName?: string;
  }>;
  
  employees: Array<{
    id: string;
    employeeCode: string;
    fullName: string;
    fatherName?: string;
    jobTitle?: string;
    department?: string;
    branchName?: string;
    status?: string;
  }>;
  
  banks: Array<{
    id: string;
    bankName: string;
    accountTitle?: string;
    accountNumber?: string;
    branchCode?: string;
    currency?: string;
    accountStatus?: string;
  }>;

  warehouses: Array<{
    id: string;
    warehouseName: string;
    warehouseCode?: string | null;
    warehouseType?: string | null;
    role: "Owner" | "Responsible Person" | "Owner & Responsible Person";
  }>;

  trucks: Array<{
    id: string;
    truckNumber: string;
    truckSerial?: string | null;
    role: "Owner" | "Driver" | "Owner & Driver";
  }>;

  clearingAgents: Array<{
    id: string;
    name: string;
    clearingAgentCode?: string | null;
  }>;

  accounts: Array<{
    id: string;
    code: string;
    name: string;
    currency: string;
    currentBalance: number;
    domain: string;
    scope: string;
    status?: string | null;
    countryName?: string;
    branchName?: string;
  }>;

  transactionsSummary: {
    totalEntries: number;
    latestEntryDate?: string | null;
  };
};

/** Customers are country master data: Super Admin and global reports see all, everyone else the customers of their countries. */
function mySessionCountry(session: ErpSession, countryId: string | null | undefined): boolean {
  return Boolean(session.isSuperAdmin || session.roles?.includes("super_admin_reports") || (countryId && session.countryIds.includes(countryId)));
}

export class Party360Service {
  /**
   * Get 360-degree cross-module linkage summary for a specific party or name
   */
  async getParty360Summary(params: {
    customerId?: string;
    name?: string;
    employeeId?: string;
    lang?: string;
    /** whose eyes: the person and every linked record outside this user's country / branch is left out */
    session: ErpSession;
  }): Promise<PartyAffiliationSummary | null> {
    const { customerId, name, employeeId, session } = params;
    const mine = (row: any) => recordInHierarchyScope(session, row);
    const lang = normalizeLanguage(params.lang, "en");

    return await withLocalPg(async (sql) => {
      // 1. Fetch customer profile if customerId or name provided
      let customerRow: any = null;
      if (customerId) {
        const rows = await sql`
          SELECT c.*, co.name AS country_name, st.name AS state_name, ci.name AS city_name
          FROM public.customers c
          LEFT JOIN public.countries co ON co.id = c.country_id
          LEFT JOIN public.states_provinces st ON st.id = c.state_province_id
          LEFT JOIN public.cities ci ON ci.id = c.city_id
          WHERE c.id = ${customerId}::uuid
          LIMIT 1
        `;
        customerRow = rows[0] || null;
      }

      // If no customerRow yet, try searching by name or employeeId
      if (!customerRow && name) {
        const rows = await sql`
          SELECT c.*, co.name AS country_name, st.name AS state_name, ci.name AS city_name
          FROM public.customers c
          LEFT JOIN public.countries co ON co.id = c.country_id
          LEFT JOIN public.states_provinces st ON st.id = c.state_province_id
          LEFT JOIN public.cities ci ON ci.id = c.city_id
          WHERE LOWER(c.customer_name) = LOWER(${name}) OR LOWER(c.first_name || ' ' || COALESCE(c.last_name, '')) = LOWER(${name})
          LIMIT 1
        `;
        customerRow = rows[0] || null;
      }

      // If still no customerRow and only an employeeId was given, resolve the Person Master
      // via employees.person_master_id (NOT NULL FK) — lets an "ERP Links" entry point that
      // only knows the employee record still resolve back to the same shared person.
      if (!customerRow && !customerId && employeeId) {
        const rows = await sql`
          SELECT c.*, co.name AS country_name, st.name AS state_name, ci.name AS city_name
          FROM public.employees e
          JOIN public.customers c ON c.id = e.person_master_id
          LEFT JOIN public.countries co ON co.id = c.country_id
          LEFT JOIN public.states_provinces st ON st.id = c.state_province_id
          LEFT JOIN public.cities ci ON ci.id = c.city_id
          WHERE e.id = ${employeeId}::uuid
          LIMIT 1
        `;
        customerRow = rows[0] || null;
      }

      // Same rule as GET /api/erp/customers/[id]: a person of another country is not shown.
      if (customerRow ? !mySessionCountry(session, customerRow.country_id) : Boolean(customerId)) return null;

      const resolvedCustomerId = customerId || customerRow?.id || null;
      const targetName = customerRow?.customer_name || name || "";

      // 2. Fetch all companies and match
      const allCompanies = await sql`
        SELECT c.id, c.name, c.legal_name, c.business_type, c.city_name, c.country_name, c.owner_name, c.owner_person_id,
               c.country_id, c.country_branch_id, c.city_branch_id
        FROM public.companies c
        ORDER BY c.name ASC
      `;

      const localizedCompanies = await localizeRecordNames<any>((allCompanies as any[]).filter(mine), "companies", "name", lang, { phraseFallback: true });
      const matchedCompanies = (localizedCompanies as any[]).filter((comp: any) => {
        if (resolvedCustomerId && comp.owner_person_id === resolvedCustomerId) return true;
        if (targetName && comp.owner_name && (nameMatches(comp.owner_name, targetName) || comp.owner_name.toLowerCase().includes(targetName.toLowerCase()) || targetName.toLowerCase().includes(comp.owner_name.toLowerCase()))) return true;
        return false;
      }).map((comp: any) => ({
        id: comp.id,
        name: comp.name || comp.legal_name || "Company",
        legalName: comp.legal_name,
        businessType: comp.business_type,
        cityName: comp.city_name,
        countryName: comp.country_name,
        ownerName: comp.owner_name
      }));

      // 3. Fetch all employees and match. person_master_id is NOT NULL on employees, so this
      // is always a reliable FK join — no fuzzy-name fallback needed for this entity type.
      const allEmployees = await sql`
        SELECT e.id, e.employee_code, e.person_master_id, e.designation, e.department, e.status, b.name AS branch_name,
               c.customer_name, c.first_name, c.last_name, c.father_name, e.country_id, e.country_branch_id, e.city_branch_id
        FROM public.employees e
        JOIN public.customers c ON c.id = e.person_master_id
        LEFT JOIN public.country_branches b ON b.id = e.country_branch_id
        WHERE e.deleted_at IS NULL
        ORDER BY e.employee_code ASC
      `;

      const localizedEmployees = await localizeRecordNames<any>((allEmployees as any[]).filter(mine), "employees", "customer_name", lang, { phraseFallback: true });
      const matchedEmployees = (localizedEmployees as any[]).filter((emp: any) => {
        if (employeeId && emp.id === employeeId) return true;
        if (resolvedCustomerId && emp.person_master_id === resolvedCustomerId) return true;
        return false;
      }).map((emp: any) => ({
        id: emp.id,
        employeeCode: emp.employee_code || "EMP",
        fullName: emp.customer_name || [emp.first_name, emp.last_name].filter(Boolean).join(" "),
        fatherName: emp.father_name,
        jobTitle: emp.designation,
        department: emp.department,
        branchName: emp.branch_name,
        status: emp.status
      }));

      // 4. Fetch all banks and match. FK-first now that banks.owner_person_id exists
      // (Person Master Phase 2) — fuzzy name matching is only a fallback for legacy
      // bank accounts registered before that column existed.
      const allBanks = await sql`
        SELECT b.id, b.bank_name, b.account_title, b.account_number, b.branch_code, b.currency, b.account_status, b.owner_person_id, b.country_id
        FROM public.banks b
        WHERE b.deleted_at IS NULL
        ORDER BY b.bank_name ASC
      `;

      const localizedBanks = await localizeRecordNames<any>((allBanks as any[]).filter(mine), "banks", "bank_name", lang, { phraseFallback: true });
      const matchedBanks = (localizedBanks as any[]).filter((bnk: any) => {
        if (resolvedCustomerId && bnk.owner_person_id === resolvedCustomerId) return true;
        if (!bnk.owner_person_id && targetName && (nameMatches(bnk.account_title, targetName) || nameMatches(bnk.bank_name, targetName))) return true;
        return false;
      }).map((bnk: any) => ({
        id: bnk.id,
        bankName: bnk.bank_name,
        accountTitle: bnk.account_title,
        accountNumber: bnk.account_number,
        branchCode: bnk.branch_code,
        currency: bnk.currency,
        accountStatus: bnk.account_status
      }));

      // 4b. Warehouses this person owns and/or is responsible for.
      const allWarehouses = await sql`
        SELECT id, warehouse_name, warehouse_code, warehouse_type, owner_person_id, responsible_person_id, country_id
        FROM public.warehouses
        WHERE deleted_at IS NULL
      `;
      const matchedWarehouses = (resolvedCustomerId ? allWarehouses.filter((w: any) =>
        mine(w) && (w.owner_person_id === resolvedCustomerId || w.responsible_person_id === resolvedCustomerId)
      ) : []).map((w: any) => {
        const isOwner = w.owner_person_id === resolvedCustomerId;
        const isResponsible = w.responsible_person_id === resolvedCustomerId;
        return {
          id: w.id,
          warehouseName: w.warehouse_name,
          warehouseCode: w.warehouse_code,
          warehouseType: w.warehouse_type,
          role: (isOwner && isResponsible ? "Owner & Responsible Person" : isOwner ? "Owner" : "Responsible Person") as "Owner" | "Responsible Person" | "Owner & Responsible Person"
        };
      });

      // 4c. Trucks this person owns and/or drives.
      const allTrucks = await sql`
        SELECT id, truck_number, truck_serial, owner_person_id, driver_person_id, country_id, country_branch_id, city_branch_id
        FROM public.trucks
        WHERE deleted_at IS NULL
      `;
      const matchedTrucks = (resolvedCustomerId ? allTrucks.filter((tr: any) =>
        mine(tr) && (tr.owner_person_id === resolvedCustomerId || tr.driver_person_id === resolvedCustomerId)
      ) : []).map((tr: any) => {
        const isOwner = tr.owner_person_id === resolvedCustomerId;
        const isDriver = tr.driver_person_id === resolvedCustomerId;
        return {
          id: tr.id,
          truckNumber: tr.truck_number,
          truckSerial: tr.truck_serial,
          role: (isOwner && isDriver ? "Owner & Driver" : isOwner ? "Owner" : "Driver") as "Owner" | "Driver" | "Owner & Driver"
        };
      });

      // 4d. Clearing agent records directly linked to this person
      const allClearingAgents = await sql`
        SELECT id, name, clearing_agent_code, person_id, head_office_country_id AS country_id
        FROM public.clearing_agents
        WHERE deleted_at IS NULL
      `;
      const matchedClearingAgents = (resolvedCustomerId ? allClearingAgents.filter((ca: any) => mine(ca) && ca.person_id === resolvedCustomerId) : [])
        .map((ca: any) => ({ id: ca.id, name: ca.name, clearingAgentCode: ca.clearing_agent_code }));

      // 4e. Accounts (Chart of Accounts / Enterprise Accounts) linked to this person
      const allAccounts = await sql`
        SELECT ea.id, ea.code, ea.name, ea.currency, ea.current_balance, ea.scope, ea.operational_domain, ea.status,
               ea.branch_code, ea.customer_id, ea.country_id, ea.country_branch_id, ea.city_branch_id, co.name AS country_name, cb.name AS branch_name
        FROM public.enterprise_accounts ea
        LEFT JOIN public.countries co ON co.id = ea.country_id
        LEFT JOIN public.country_branches cb ON cb.id = ea.country_branch_id
        WHERE ea.deleted_at IS NULL
          AND (${resolvedCustomerId ? sql`ea.customer_id = ${resolvedCustomerId}::uuid` : sql`false`}
               OR (${targetName ? sql`LOWER(btrim(ea.name)) = LOWER(btrim(${targetName}))` : sql`false`}))
        ORDER BY ea.code ASC
      `;
      const matchedAccounts = (allAccounts as any[]).filter(mine).map((ac: any) => ({
        id: ac.id,
        code: ac.code,
        name: ac.name,
        currency: ac.currency,
        currentBalance: Number(ac.current_balance || 0),
        domain: ac.operational_domain,
        scope: ac.scope,
        status: ac.status,
        countryName: ac.country_name,
        branchName: ac.branch_name || ac.branch_code
      }));

      // 5. Aggregate transaction counts if customerRow exists
      let totalEntries = 0;
      let latestEntryDate: string | null = null;
      if (customerRow?.id) {
        try {
          const entryCount = await sql`
            SELECT COUNT(*)::int AS count, MAX(created_at) AS max_date
            FROM public.daily_entries
            WHERE customer_id = ${customerRow.id}::uuid
          `;
          totalEntries = entryCount[0]?.count || 0;
          latestEntryDate = entryCount[0]?.max_date ? new Date(entryCount[0].max_date).toISOString() : null;
        } catch {}
      }

      // Display name in the selected language — authorized translation only, never an invented spelling.
      let customerDisplayName: string | undefined;
      if (customerRow?.id) {
        try {
          const tr = await sql`
            SELECT english_text, urdu_text, arabic_text, persian_text, pashto_text, source, translation_status, translated_by_engine,
                   (corrected_by IS NOT NULL) AS human
            FROM public.record_translations
            WHERE record_table = 'customers' AND record_id = ${customerRow.id}::uuid AND field_name = 'customer_name' AND deleted_at IS NULL
            LIMIT 1
          `;
          const row: any = tr[0];
          customerDisplayName = resolveCustomerName({
            customer_name: customerRow.customer_name,
            customer_name_en: row?.english_text, customer_name_ur: row?.urdu_text, customer_name_ar: row?.arabic_text,
            customer_name_fa: row?.persian_text, customer_name_ps: row?.pashto_text,
            name_translation_authorized: isAuthorizedNameTranslation({
              source: row?.source, translation_status: row?.translation_status, translated_by_engine: row?.translated_by_engine, human_corrected: Boolean(row?.human)
            })
          }, lang).primary;
        } catch { /* the saved name is shown */ }
      }

      return {
        customerId: customerRow?.id,
        customerCode: customerRow?.customer_code || customerRow?.person_code || (customerRow?.id ? `CUST-${customerRow.id.slice(0, 6).toUpperCase()}` : undefined),
        customerName: customerRow?.customer_name || targetName || "Unknown Party",
        customerDisplayName,
        fatherName: customerRow?.father_name || (matchedEmployees[0]?.fatherName) || null,
        firstName: customerRow?.first_name || null,
        lastName: customerRow?.last_name || null,
        gender: customerRow?.gender || null,
        mobile: customerRow?.mobile || null,
        phone: customerRow?.phone || null,
        whatsapp: customerRow?.whatsapp || null,
        email: customerRow?.email || null,
        address: customerRow?.address || null,
        countryName: customerRow?.country_name || null,
        stateName: customerRow?.state_name || null,
        cityName: customerRow?.city_name || null,
        partyType: customerRow?.party_type || (matchedCompanies.length > 0 ? "Owner" : matchedEmployees.length > 0 ? "Employee" : "Customer"),
        companies: matchedCompanies,
        employees: matchedEmployees,
        banks: matchedBanks,
        warehouses: matchedWarehouses,
        trucks: matchedTrucks,
        clearingAgents: matchedClearingAgents,
        accounts: matchedAccounts,
        transactionsSummary: {
          totalEntries,
          latestEntryDate
        }
      };
    });
  }

  /**
   * Get Universal Directory of all parties with cross-system linkage counts
   */
  async getUniversalPartiesDirectory(params: {
    query?: string;
    limit?: number;
    offset?: number;
    lang?: string;
    session: ErpSession;
  }): Promise<{
    parties: PartyAffiliationSummary[];
    total: number;
  }> {
    const { query = "", limit = 100, offset = 0, session } = params;
    const mine = (row: any) => recordInHierarchyScope(session, row);
    const everyCountry = session.isSuperAdmin || Boolean(session.roles?.includes("super_admin_reports"));
    const lang = normalizeLanguage(params.lang, "en");

    const result = await withLocalPg(async (sql) => {
      // 1. Load all active customers
      const customers = await sql`
        SELECT c.*, co.name AS country_name, st.name AS state_name, ci.name AS city_name
        FROM public.customers c
        LEFT JOIN public.countries co ON co.id = c.country_id
        LEFT JOIN public.states_provinces st ON st.id = c.state_province_id
        LEFT JOIN public.cities ci ON ci.id = c.city_id
        WHERE ${everyCountry} OR c.country_id = ANY(${session.countryIds}::uuid[])
        ORDER BY c.created_at DESC
        LIMIT 500
      `;

      // 2. Load all companies
      const companies = (await sql`
        SELECT c.id, c.name, c.legal_name, c.business_type, c.city_name, c.country_name, c.owner_name, c.owner_person_id,
               c.country_id, c.country_branch_id, c.city_branch_id
        FROM public.companies c
      `).filter(mine);

      // 3. Load all employees (person_master_id is NOT NULL — reliable FK join, no fuzzy fallback)
      const employees = (await sql`
        SELECT e.id, e.employee_code, e.person_master_id, e.designation, e.department, e.status, b.name AS branch_name,
               c.customer_name, c.first_name, c.last_name, c.father_name, e.country_id, e.country_branch_id, e.city_branch_id
        FROM public.employees e
        JOIN public.customers c ON c.id = e.person_master_id
        LEFT JOIN public.country_branches b ON b.id = e.country_branch_id
        WHERE e.deleted_at IS NULL
      `).filter(mine);

      // 4. Load all banks
      const banks = (await sql`
        SELECT b.id, b.bank_name, b.account_title, b.account_number, b.branch_code, b.currency, b.account_status, b.country_id
        FROM public.banks b
        WHERE b.deleted_at IS NULL
      `).filter(mine);

      // The saved names, kept for the search: a person must find a party by the name as it was entered, whatever the
      // selected language shows (an approved variant in that language, else the saved name).
      const savedCustomerNames = new Map<string, string>((customers as any[]).map((c: any) => [c.id, c.customer_name || [c.first_name, c.last_name].filter(Boolean).join(" ")]));
      const savedCompanyNames = new Map<string, string>((companies as any[]).map((c: any) => [c.id, [c.name, c.legal_name].filter(Boolean).join(" ")]));

      // Build unified parties list
      // the name (approved variant, else saved), the father's name and the address (an approved version when one exists)
      const localizedCustomers = await localizeRecordFields<any>(customers as any[], "customers", ["customer_name", "father_name", "address"], lang, { phraseFallback: true });
      const localizedCompanies = await localizeRecordNames<any>(companies as any[], "companies", "name", lang, { phraseFallback: true });
      // an employee is a person: the name comes from the person record (its approved variants), as on the party row itself
      const localizedEmployees = (
        await localizeRecordNames<any>((employees as any[]).map((e: any) => ({ ...e, id: e.person_master_id, employee_id: e.id })), "customers", "customer_name", lang, { phraseFallback: true })
      ).map((e: any) => ({ ...e, id: e.employee_id }));
      const localizedBanks = await localizeRecordNames<any>(banks as any[], "banks", "bank_name", lang, { phraseFallback: true });

      const parties: PartyAffiliationSummary[] = [];

      for (const cust of localizedCustomers as any[]) {
        const cName = cust.customer_name || [cust.first_name, cust.last_name].filter(Boolean).join(" ");
        
        const matchedCompanies = (localizedCompanies as any[]).filter((comp: any) => {
          if (comp.owner_person_id && comp.owner_person_id === cust.id) return true;
          return false;
        }).map((comp: any) => ({
          id: comp.id,
          name: comp.name || comp.legal_name || "Company",
          legalName: comp.legal_name,
          businessType: comp.business_type,
          cityName: comp.city_name,
          countryName: comp.country_name,
          ownerName: comp.owner_name
        }));

        const matchedEmployees = (localizedEmployees as any[]).filter((emp: any) => {
          if (emp.person_master_id && emp.person_master_id === cust.id) return true;
          return false;
        }).map((emp: any) => ({
          id: emp.id,
          employeeCode: emp.employee_code || "EMP",
          fullName: emp.customer_name || [emp.first_name, emp.last_name].filter(Boolean).join(" "),
          fatherName: emp.father_name,
          jobTitle: emp.designation,
          department: emp.department,
          branchName: emp.branch_name,
          status: emp.status
        }));

        const matchedBanks = (localizedBanks as any[]).filter((bnk: any) => {
          if (cName && (nameMatches(bnk.account_title, cName) || nameMatches(bnk.bank_name, cName))) return true;
          return false;
        }).map((bnk: any) => ({
          id: bnk.id,
          bankName: bnk.bank_name,
          accountTitle: bnk.account_title,
          accountNumber: bnk.account_number,
          branchCode: bnk.branch_code,
          currency: bnk.currency,
          accountStatus: bnk.account_status
        }));

        parties.push({
          customerId: cust.id,
          customerCode: cust.customer_code || cust.person_code || `CUST-${cust.id.slice(0, 6).toUpperCase()}`,
          customerName: cName,
          savedCustomerName: savedCustomerNames.get(cust.id) || cName,
          fatherName: cust.father_name || matchedEmployees[0]?.fatherName || null,
          firstName: cust.first_name || null,
          lastName: cust.last_name || null,
          gender: cust.gender || null,
          mobile: cust.mobile || null,
          phone: cust.phone || null,
          whatsapp: cust.whatsapp || null,
          email: cust.email || null,
          address: cust.address || null,
          countryName: cust.country_name || null,
          stateName: cust.state_name || null,
          cityName: cust.city_name || null,
          partyType: cust.party_type || (matchedCompanies.length > 0 ? "Owner" : matchedEmployees.length > 0 ? "Employee" : "Customer"),
          companies: matchedCompanies,
          employees: matchedEmployees,
          banks: matchedBanks,
          // Not matched in the bulk directory (Phase 2 scope) — the single-party lookup
          // (getParty360Summary above) resolves these via FK for a specific person.
          warehouses: [],
          trucks: [],
          clearingAgents: [],
          accounts: [],
          transactionsSummary: {
            totalEntries: 0
          }
        });
      }

      // Filter by query
      let filtered = parties;
      if (query.trim()) {
        const q = query.toLowerCase().trim();
        // Names typed in any of the five languages (or the original entry) also match, by record id.
        const [customerNameIds, companyNameIds] = await Promise.all([
          translationMatchSet("customers", ["customer_name", "company_name", "contact_person"], query),
          translationMatchSet("companies", ["name", "legal_name", "owner_name"], query)
        ]);
        filtered = parties.filter((p) => {
          if (p.customerId && customerNameIds?.has(p.customerId)) return true;
          if (companyNameIds && p.companies.some((c) => c.id && companyNameIds.has(c.id))) return true;
          const haystack = [
            p.customerName,
            p.savedCustomerName || "",
            ...p.companies.map(c => (c.id && savedCompanyNames.get(c.id)) || ""),
            p.customerCode || "",
            p.fatherName || "",
            p.mobile || "",
            p.email || "",
            p.cityName || "",
            p.countryName || "",
            ...p.companies.map(c => c.name),
            ...p.employees.map(e => e.employeeCode)
          ].join(" ").toLowerCase();
          return haystack.includes(q);
        });
      }

      const paged = filtered.slice(offset, offset + limit);

      return {
        parties: paged,
        total: filtered.length
      };
    });

    return result ?? { parties: [], total: 0 };
  }
}

export const party360Service = new Party360Service();
