"use client";

/**
 * Company Master — create / edit one legal company in the ONE `companies` master.
 *
 * Two flows on the same master:
 *   • Customer Company  — a registered company owned by an existing Customer / Owner (sister
 *     companies of the same owner stay separate records with their own registration & TRN).
 *   • Internal / Branch Company — our own legal entity; the branches that operate under it are
 *     linked through the existing city_branches.company_id / country_branches.company_id.
 *
 * This form never creates bank accounts, ledgers or postings (Bank Master → New Account →
 * Roznamcha/Journal). Duplicates are never silent: the API answers 409 with candidates and the
 * user decides. An AI Document Intake draft (Scan / Upload) only pre-fills — the user saves.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Building2, Link2, Loader2, Plus, Minus, ShieldCheck, Trash2, UserRound, AlertTriangle, FileText, ScanLine } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { LocationHierarchySelect } from "@/features/locations/components/location-hierarchy-select";
import { CustomerPicker } from "@/features/customers/components/customer-picker";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { CompanyDuplicateWarningModal, type CompanyDuplicateCandidate } from "@/components/erp/company-duplicate-warning-modal";
import {
  COMPANY_TYPES,
  LEGAL_STRUCTURE_OPTIONS,
  REGISTRATION_TYPE_OPTIONS,
  COMPANY_STATUS_OPTIONS,
} from "@/features/companies/company-labels";
import { cn } from "@/lib/utils";

// A contact is a repeatable contact METHOD: a Type (Person/Phone/WhatsApp/Email/Website…) + its Value.
export type CompanyContactItem = {
  id: string;
  type: string;
  value: string;
};

export type CompanyRegistrationEntry = { type: string; value: string };

export type CompanyIncorporationData = {
  id?: string;
  ownerName: string;
  companyName: string;
  businessName: string;
  businessType?: string;
  registrationType?: string;
  licenseNumber?: string;
  natureOfBusiness?: string;
  countryId?: string;
  countryBranchId?: string;
  cityBranchId?: string;
  isBranchOperative?: boolean;
  country: string;
  state: string;
  city: string;
  address: string;
};

type OwnerOption = { id: string; name: string; code: string | null; mobile: string | null; email: string | null; address?: string | null };
type AccountOption = {
  id: string;
  accountNumber: string | null;
  name: string | null;
  status: string | null;
  kind: string | null;
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
  companyId: string | null;
};
type SisterCompany = { id: string; name: string; company_code: string | null; registration_number: string | null; country_name: string | null };
type BranchOption = { id: string; name: string; code: string | null; city_name?: string | null; company_id: string | null };
type DupCandidate = CompanyDuplicateCandidate & { reasons?: string[]; registrationNumber?: string | null; taxNumber?: string | null };

const CURRENCIES = ["AED", "PKR", "AFN", "INR", "CNY", "USD", "EUR", "GBP", "SAR", "IRR", "TRY", "OMR", "QAR"];
// Contact METHODS — repeatable Type + Value. Only the value input for the chosen type is shown.
const CONTACT_METHOD_TYPES: Array<{ value: string; key: string; en: string; input: string; ph: string }> = [
  { value: "person", key: "cmethod_person", en: "Contact Person", input: "text", ph: "Full name" },
  { value: "designation", key: "cmethod_designation", en: "Designation", input: "text", ph: "e.g. Manager" },
  { value: "mobile", key: "cmethod_mobile", en: "Mobile", input: "tel", ph: "+00 000 000000" },
  { value: "phone", key: "cmethod_phone", en: "Phone", input: "tel", ph: "+00 000 000000" },
  { value: "whatsapp", key: "cmethod_whatsapp", en: "WhatsApp", input: "tel", ph: "+00 000 000000" },
  { value: "email", key: "cmethod_email", en: "Email", input: "email", ph: "name@example.com" },
  { value: "website", key: "cmethod_website", en: "Website", input: "url", ph: "https://example.com" },
  { value: "fax", key: "cmethod_fax", en: "Fax", input: "tel", ph: "+00 000 000000" },
  { value: "other", key: "cmethod_other", en: "Other", input: "text", ph: "Value" },
];

// Repeatable tax & legal registration types (NTN / Sales Tax / TRN / License / VAT / GST / Other)
const TAX_TYPE_OPTIONS: Array<{ value: string; key: string; en: string }> = [
  { value: "ntn", key: "taxtype_ntn", en: "NTN (National Tax No.)" },
  { value: "sales_tax", key: "taxtype_sales_tax", en: "Sales Tax / STRN" },
  { value: "trn", key: "taxtype_trn", en: "TRN (Tax Registration No.)" },
  { value: "license", key: "taxtype_license", en: "License / Registration No." },
  { value: "vat", key: "taxtype_vat", en: "VAT" },
  { value: "gst", key: "taxtype_gst", en: "GST" },
  { value: "other", key: "taxtype_other", en: "Other Registration" },
];
type TaxRegItem = { id: string; type: string; value: string };
const newTaxRegId = () => `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;



const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const label = "mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300";
const card = "rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5";

function newContact(type = "mobile"): CompanyContactItem {
  return { id: `c-${Math.random().toString(36).slice(2, 9)}`, type, value: "" };
}
// Expand a stored contact (new {type,value} or legacy {name,phone,email,whatsapp,…}) into method rows,
// so no previously-saved contact information is lost on edit.
function contactToRows(x: any): CompanyContactItem[] {
  const rows: CompanyContactItem[] = [];
  const push = (type: string, value: unknown) => {
    const v = String(value ?? "").trim();
    if (v) rows.push({ id: `c-${Math.random().toString(36).slice(2, 9)}`, type, value: v });
  };
  if (x && typeof x === "object") {
    if (x.value && (x.type === "person" || x.type === "designation" || !x.name)) push(x.type || "other", x.value);
    push("person", x.name);
    push("designation", x.designation);
    push("mobile", x.mobile);
    push("phone", x.phone);
    push("whatsapp", x.whatsapp);
    push("email", x.email);
    push("website", x.website);
    // a bare {type,value} already captured above when no legacy person fields exist
    if (rows.length === 0 && x.value) push(x.type || "other", x.value);
  }
  return rows;
}

export function CompanyIncorporationForm({
  mode = "standalone",
  initialCompanyId,
  initialOwnerPersonId,
  showAccountLink = true,
  onSave,
  onClose,
}: {
  mode?: "standalone" | "embedded";
  initialCompanyId?: string;
  initialOwnerPersonId?: string;
  showAccountLink?: boolean;
  onSave?: (data: CompanyIncorporationData) => void;
  onClose?: () => void;
}) {
  const router = useRouter();
  const s = useErpScreen("cmf");
  const tt = s.tGlobal;
  const intake = useIntakeDraft("companies");

  const [loading, setLoading] = useState(Boolean(initialCompanyId));
  const [companyType, setCompanyType] = useState<"customer" | "internal">("customer");
  // owner (customer company)
  const [owner, setOwner] = useState<OwnerOption | null>(null);
  const [sisters, setSisters] = useState<SisterCompany[]>([]);
  // accounts of the selected customer (reference: pick the correct one if several)
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountId, setAccountId] = useState("");
  const [accountsLoading, setAccountsLoading] = useState(false);
  // responsive: on phones/tablets switch between Form and Live Report; desktop shows both side by side
  const [mobileView, setMobileView] = useState<"form" | "report">("form");
  /** Owner brief p.6–8: Type & Identity → Location & Contacts → Review & Save. Steps only group the existing sections. */
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // legal identity
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [legalStructure, setLegalStructure] = useState("");
  const [natureOfBusiness, setNatureOfBusiness] = useState("");
  const [registrationType, setRegistrationType] = useState("trade_license");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  // Repeatable tax and legal registrations (NTN / Sales Tax / TRN / License / VAT / GST / Other)
  const [taxRegs, setTaxRegs] = useState<TaxRegItem[]>([{ id: newTaxRegId(), type: "ntn", value: "" }]);

  const [incorporationDate, setIncorporationDate] = useState("");
  const [licenseExpiryDate, setLicenseExpiryDate] = useState("");
  const [companyStatus, setCompanyStatus] = useState("active");
  const [baseCurrency, setBaseCurrency] = useState("");
  // location
  const [countries, setCountries] = useState<Array<{ id: string; name: string; currency_code?: string | null }>>([]);
  const [countryId, setCountryId] = useState("");
  const [addressCountryId, setAddressCountryId] = useState("");
  const [addressCountryName, setAddressCountryName] = useState("");
  const [addressLocationEdited, setAddressLocationEdited] = useState(false);
  const [districtName, setDistrictName] = useState("");
  const [areaName, setAreaName] = useState("");
  const [areaId, setAreaId] = useState("");
  const [stateName, setStateName] = useState("");
  const [cityName, setCityName] = useState("");
  // Location Management master ids (Country → State → District → City). Names above are kept for display/back-compat + dedup.
  const [stateProvinceId, setStateProvinceId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [cityId, setCityId] = useState("");
  const [address, setAddress] = useState("");
  const [zipCode, setZipCode] = useState("");
  // internal company → branches
  const [mainBranches, setMainBranches] = useState<BranchOption[]>([]);
  const [cityBranches, setCityBranches] = useState<BranchOption[]>([]);
  const [linkedMain, setLinkedMain] = useState<string[]>([]);
  const [linkedCity, setLinkedCity] = useState<string[]>([]);
  const [branchLinksEdited, setBranchLinksEdited] = useState(false);
  // contacts
  const [contacts, setContacts] = useState<CompanyContactItem[]>([]);
  // save / duplicates
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(initialCompanyId ?? null);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [liveDups, setLiveDups] = useState<DupCandidate[]>([]);
  const [dupModal, setDupModal] = useState<DupCandidate[] | null>(null);
  const prefilled = useRef(false);

  const reasonLabel = useCallback(
    (r: string) =>
      ({
        same_name: s.t("dup_same_name", "Same company name"),
        same_registration_number: s.t("dup_same_reg", "Same registration / license number"),
        same_tax_number: s.t("dup_same_trn", "Same TRN / tax number"),
        same_owner_same_name: s.t("dup_same_owner", "Same owner and same name"),
      })[r] ?? r,
    [s]
  );

  // ── reference data ─────────────────────────────────────────────────────────
  useEffect(() => {
    apiGet<any>("/api/branch-management/countries")
      .then((r) => setCountries((r?.countries ?? []).map((c: any) => ({ id: c.id, name: c.name, currency_code: c.currency_code ?? null }))))
      .catch(() => setCountries([]));
  }, []);

  useEffect(() => {
    if (!countryId) {
      setMainBranches([]);
      setCityBranches([]);
      return;
    }
    const q = encodeURIComponent(countryId);
    Promise.all([
      apiGet<any>(`/api/branch-management/country-branches?countryId=${q}`).catch(() => null),
      apiGet<any>(`/api/branch-management/city-branches?countryId=${q}`).catch(() => null),
    ]).then(([m, c]) => {
      const mb: BranchOption[] = (m?.countryBranches ?? []).map((b: any) => ({ id: b.id, name: b.name, code: b.code ?? null, company_id: b.company_id ?? null }));
      const cb: BranchOption[] = (c?.cityBranches ?? []).map((b: any) => ({ id: b.id, name: b.name, code: b.code ?? null, city_name: b.city_name ?? null, company_id: b.company_id ?? null }));
      setMainBranches(mb);
      setCityBranches(cb);
      if (savedId) {
        setLinkedMain(mb.filter((b) => b.company_id === savedId).map((b) => b.id));
        setLinkedCity(cb.filter((b) => b.company_id === savedId).map((b) => b.id));
      }
    });
  }, [countryId, savedId]);

  useEffect(() => {
    if (!baseCurrency && countryId) {
      const c = countries.find((x) => x.id === countryId);
      if (c?.currency_code) setBaseCurrency(c.currency_code);
    }
  }, [countryId, countries, baseCurrency]);



  const loadOwner = useCallback(async (id: string) => {
    try {
      const r = await apiGet<any>(`/api/erp/customers/${encodeURIComponent(id)}`);
      const c = r?.customer ?? r;
      if (c?.id) {
        const addr =
          c.address ||
          [c.address_line1 || c.street, c.city || c.city_name, c.state || c.state_name, c.country || c.country_name].filter(Boolean).join(", ") ||
          null;
        const o = { id: c.id, name: c.customer_name || c.company_name || "—", code: c.person_code || c.customer_code || null, mobile: c.mobile || null, email: c.email || null, address: addr };
        setOwner(o);
      }
    } catch {
      /* owner outside scope or removed — leave unselected */
    }
  }, []);

  useEffect(() => {
    if (!owner) {
      setSisters([]);
      return;
    }
    apiGet<any>(`/api/erp/companies?ownerPersonId=${encodeURIComponent(owner.id)}&limit=50&lang=${s.lang}`)
      .then((r) =>
        setSisters(
          (r?.companies ?? [])
            .filter((c: any) => c.id !== savedId)
            .map((c: any) => ({ id: c.id, name: c.name, company_code: c.company_code ?? null, registration_number: c.registration_number ?? null, country_name: c.country_name ?? null }))
        )
      )
      .catch(() => setSisters([]));
  }, [owner, savedId, s.lang]);

  // Load the selected customer's accounts (session-scoped list, filtered to this customer).
  // One account auto-selects; several → the user picks. `selectNewest` is used after returning
  // from "+ New Account" to auto-select a newly-created account.
  const loadAccounts = useCallback(
    async (ownerId: string, selectNewest = false) => {
      if (!showAccountLink) return;
      setAccountsLoading(true);
      try {
        const r = await apiGet<any>(`/api/erp/accounting/accounts?limit=500&lang=${s.lang}`);
        const list: AccountOption[] = (r?.accounts ?? [])
          .filter((a: any) => a.customer_id && String(a.customer_id) === String(ownerId))
          .map((a: any) => ({
            id: a.id,
            accountNumber: a.account_number ?? a.customer_number ?? a.code ?? null,
            name: a.name ?? null,
            status: a.status ?? null,
            kind: a.kind ?? a.category ?? null,
            countryId: a.country_id ?? null,
            countryBranchId: a.country_branch_id ?? null,
            cityBranchId: a.city_branch_id ?? null,
            companyId: a.company_id ?? null,
          }));
        setAccounts((prev) => {
          if (selectNewest) {
            const added = list.find((a) => !prev.some((p) => p.id === a.id));
            if (added) setAccountId(added.id);
          }
          return list;
        });
        setAccountId((prev) => (prev && list.some((a) => a.id === prev) ? prev : list.length === 1 ? list[0].id : prev));
      } catch {
        setAccounts([]);
      } finally {
        setAccountsLoading(false);
      }
    },
    [s.lang, showAccountLink],
  );

  useEffect(() => {
    if (!owner) {
      setAccounts([]);
      setAccountId("");
      return;
    }
    void loadAccounts(owner.id);
  }, [owner, loadAccounts]);

  // Re-fetch accounts when the window regains focus — picks up accounts created in the New Account tab.
  const awaitingNewAccount = useRef(false);
  useEffect(() => {
    const onFocus = () => {
      if (owner) void loadAccounts(owner.id, awaitingNewAccount.current);
      awaitingNewAccount.current = false;
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [owner, loadAccounts]);

  useEffect(() => {
    if (initialOwnerPersonId && !initialCompanyId) void loadOwner(initialOwnerPersonId);
  }, [initialOwnerPersonId, initialCompanyId, loadOwner]);

  // ── edit: load the existing company (raw, untranslated source values) ─────
  useEffect(() => {
    if (!initialCompanyId) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiGet<any>(`/api/erp/companies/${encodeURIComponent(initialCompanyId)}?raw=1`);
        const c = r?.company;
        if (!alive || !c) return;
        setCompanyType((c.company_type || c.effective_company_type || "customer") as "customer" | "internal");
        setLegalName(c.legal_name || c.name || "");
        setTradeName(c.trade_name || "");
        setLegalStructure(c.legal_structure || "");
        setNatureOfBusiness(c.nature_of_business || (!c.legal_structure ? c.business_type || "" : ""));
        setRegistrationType(c.registration_type || "trade_license");
        setRegistrationNumber(c.registration_number || "");
        setTaxNumber(c.tax_number || "");
        // Hydrate all registrations into the repeatable list
        {
          const existingRegs: TaxRegItem[] = Array.isArray(c.registrations)
            ? c.registrations
                .filter((r: any) => r && r.value && String(r.value).trim())
                .map((r: any) => ({
                  id: newTaxRegId(),
                  type: String(r.type || "other").toLowerCase(),
                  value: String(r.value).trim(),
                }))
            : [];
          const primaryReg = String(c.registration_number || "").trim();
          const primaryTrn = String(c.tax_number || "").trim();
          if (primaryReg && !existingRegs.some((r) => r.value === primaryReg)) {
            existingRegs.unshift({ id: newTaxRegId(), type: "license", value: primaryReg });
          }
          if (primaryTrn && !existingRegs.some((r) => r.value === primaryTrn)) {
            existingRegs.unshift({ id: newTaxRegId(), type: "ntn", value: primaryTrn });
          }
          setTaxRegs(existingRegs.length > 0 ? existingRegs : [{ id: newTaxRegId(), type: "ntn", value: "" }]);
        }

        setIncorporationDate(c.incorporation_date || "");
        setLicenseExpiryDate(c.license_expiry_date || "");
        setCompanyStatus(c.company_status || "active");
        setBaseCurrency(c.base_currency || "");
        setCountryId(c.country_id || "");
        // Older records used the operational country for the address hierarchy.
        const legacyGeo = c.state_province_id || c.district_id || c.city_id || c.area_location_id || c.country_name;
        setAddressCountryId(c.address_country_id || (legacyGeo ? c.country_id : "") || "");
        setAddressCountryName(c.country_name || "");
        setAddressLocationEdited(false);
        setDistrictName(c.district_name || "");
        setAreaName(c.area_name || "");
        setAreaId(c.area_location_id || "");
        setStateName(c.state_name || "");
        setCityName(c.city_name || "");
        setStateProvinceId(c.state_province_id || "");
        setDistrictId(c.district_id || "");
        setCityId(c.city_id || "");
        setAddress(c.address || "");
        setZipCode(c.zip_code || "");
        setSavedCode(c.company_code || null);
        setContacts((Array.isArray(c.contacts) ? c.contacts : []).flatMap((x: any) => contactToRows(x)));
        if (c.owner_person_id) await loadOwner(c.owner_person_id);
      } catch (e: any) {
        if (alive) setError(e?.message || s.t("load_failed", "The company could not be loaded."));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCompanyId, loadOwner]);

  // ── AI Document Intake draft → pre-fill only (the user reviews and saves) ─
  useEffect(() => {
    if (prefilled.current || !intake.draft) return;
    prefilled.current = true;
    const p = intake.payload || {};
    if (p.companyName) setLegalName(String(p.companyName));
    if (p.legalStructure) {
      const v = String(p.legalStructure).toLowerCase();
      const hit = LEGAL_STRUCTURE_OPTIONS.find((o) => v.includes(o.value.replace(/_/g, " ")) || v.includes(o.value));
      if (hit) setLegalStructure(hit.value);
    }
    if (p.natureOfBusiness) setNatureOfBusiness(String(p.natureOfBusiness));
    if (p.registrationNumber) setRegistrationNumber(String(p.registrationNumber));
    if (p.taxRegistrationNumber) setTaxNumber(String(p.taxRegistrationNumber));
    if (p.incorporationDate && /^\d{4}-\d{2}-\d{2}/.test(String(p.incorporationDate))) setIncorporationDate(String(p.incorporationDate).slice(0, 10));
    if (p.licenseExpiryDate && /^\d{4}-\d{2}-\d{2}/.test(String(p.licenseExpiryDate))) setLicenseExpiryDate(String(p.licenseExpiryDate).slice(0, 10));
    if (p.address) setAddress(String(p.address));
    if (p.baseCurrency && /^[A-Z]{3}$/.test(String(p.baseCurrency))) setBaseCurrency(String(p.baseCurrency));
    if (p.phone || p.email) setContacts((prev) => (prev.length ? prev : [{ ...newContact(), name: String(p.ownerName || ""), phone: String(p.phone || ""), email: String(p.email || "") }]));
  }, [intake.draft, intake.payload]);

  // ── live duplicate check (same rule the API enforces) ──────────────────────
  useEffect(() => {
    const name = legalName.trim();
    const primaryReg =
      taxRegs.find((r) => ["license", "registration", "trade_license"].includes(r.type))?.value?.trim() || "";
    const primaryTax =
      taxRegs.find((r) => ["ntn", "sales_tax", "trn", "vat", "gst"].includes(r.type))?.value?.trim() || "";
    if (name.length < 3 && !primaryReg && !primaryTax) {
      setLiveDups([]);
      return;
    }
    const h = setTimeout(() => {
      const qp = new URLSearchParams();
      if (name) qp.set("legalName", name);
      if (primaryReg) qp.set("registrationNumber", primaryReg);
      if (primaryTax) qp.set("taxNumber", primaryTax);
      if (owner?.id) qp.set("ownerPersonId", owner.id);
      if (countryId) qp.set("countryId", countryId);
      if (savedId) qp.set("excludeId", savedId);
      apiGet<any>(`/api/erp/companies/duplicates?${qp.toString()}`)
        .then((r) => setLiveDups(r?.candidates ?? []))
        .catch(() => setLiveDups([]));
    }, 450);
    return () => clearTimeout(h);
  }, [legalName, taxRegs, owner, countryId, savedId]);

  const validation = useMemo(() => {
    const issues: string[] = [];
    if (legalName.trim().length < 2) issues.push(s.t("v_legal_name", "Company legal name is required."));
    if (companyType === "customer" && !owner) issues.push(s.t("v_owner", "Select the existing Customer / Owner of this company."));
    if (!countryId) issues.push(s.t("v_country", "Country is required."));
    if (!baseCurrency) issues.push(s.t("v_currency", "Base currency is required."));
    if (incorporationDate && licenseExpiryDate && licenseExpiryDate < incorporationDate) issues.push(s.t("v_dates", "License expiry cannot be before the registration date."));
    return issues;
  }, [legalName, companyType, owner, countryId, baseCurrency, incorporationDate, licenseExpiryDate, s]);

  const missing = useMemo(() => {
    const out: { label: string; step: 1 | 2 | 3 }[] = [];
    if (companyType !== "internal" && !owner) out.push({ label: s.t("miss_owner", "Select the customer who owns this company"), step: 1 });
    if (!legalName.trim()) out.push({ label: s.t("miss_legal_name", "Company legal name is required"), step: 1 });
    if (!baseCurrency.trim()) out.push({ label: s.t("miss_currency", "Select the base currency"), step: 1 });
    if (incorporationDate && incorporationDate > new Date().toISOString().slice(0, 10)) out.push({ label: s.t("miss_reg_future", "Registration date cannot be in the future"), step: 1 });
    if (incorporationDate && licenseExpiryDate && licenseExpiryDate <= incorporationDate) out.push({ label: s.t("miss_expiry_order", "License expiry must be after the registration date"), step: 1 });
    if (!(addressCountryId || countryId)) out.push({ label: s.t("miss_country", "Select the country"), step: 2 });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyType, owner, legalName, baseCurrency, incorporationDate, licenseExpiryDate, addressCountryId, countryId, s.lang]);
  const [showMissing, setShowMissing] = useState(false);

  async function save(acknowledgeDuplicates = false) {
    if (missing.length) { setShowMissing(true); setStep(missing[0].step); return; }
    setError(null);
    setJustSaved(false);
    if (validation.length) {
      setError(validation[0]);
      return;
    }
    setSaving(true);

    const primaryReg =
      taxRegs.find((r) => ["license", "registration", "trade_license"].includes(r.type))?.value?.trim() ||
      registrationNumber.trim() ||
      "";
    const primaryTax =
      taxRegs.find((r) => ["ntn", "sales_tax", "trn", "vat", "gst"].includes(r.type))?.value?.trim() ||
      taxNumber.trim() ||
      (taxRegs[0]?.value?.trim() ?? "");

    const allRegistrations = taxRegs
      .filter((r) => r.value && r.value.trim())
      .map((r) => ({ type: (r.type || "other").trim(), value: r.value.trim() }));

    const payload: Record<string, unknown> = {
      name: tradeName.trim() || legalName.trim(),
      legalName: legalName.trim(),
      tradeName: tradeName.trim() || null,
      companyType,
      ownerPersonId: companyType === "customer" ? owner?.id ?? null : null,
      ownerName: companyType === "customer" ? owner?.name ?? null : null,
      legalStructure: legalStructure || null,
      natureOfBusiness: natureOfBusiness.trim() || null,
      businessType: natureOfBusiness.trim() || null,
      registrationType: registrationType || null,
      registrationNumber: primaryReg || null,
      taxNumber: primaryTax || null,
      incorporationDate: incorporationDate || null,
      licenseExpiryDate: licenseExpiryDate || null,
      companyStatus,
      baseCurrency,
      countryId,
      ...(!savedId || addressLocationEdited ? {
        addressCountryId: addressCountryId || null,
        countryName: addressCountryName || null,
        stateName: stateName || null,
        districtName: districtName || null,
        cityName: cityName || null,
        areaName: areaName || null,
        stateProvinceId: stateProvinceId || null,
        districtId: districtId || null,
        cityId: cityId || null,
        areaLocationId: areaId || null,
      } : {}),
      address: address.trim() || null,
      zipCode: zipCode.trim() || null,
      isBranchOperative: companyType === "internal",
      originalLanguage: s.lang,
      contacts: contacts
        .filter((c) => c.value.trim())
        .map((c) => ({ id: c.id, type: c.type, value: c.value.trim() })),
      registrations: allRegistrations,
      contracts: [],
      acknowledgeDuplicates,
    };
    if (companyType === "internal" && (!savedId || branchLinksEdited)) {
      payload.linkedCountryBranchIds = linkedMain;
      payload.linkedCityBranchIds = linkedCity;
    }
    try {
      const res = await fetch(savedId ? `/api/erp/companies/${encodeURIComponent(savedId)}` : "/api/erp/companies", {
        method: savedId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "content-type": "application/json", "x-erp-lang": s.lang },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (res.status === 409 && body?.error?.code === "POSSIBLE_DUPLICATE") {
        setDupModal(body.error.details?.candidates ?? []);
        return;
      }
      if (!res.ok || body?.ok === false) throw new Error(body?.error?.message || s.t("save_failed", "The company could not be saved."));
      const id: string = savedId ?? body?.data?.companyId;
      if (!savedId && id) {
        setSavedId(id);
        if (intake.draft) await intake.consume(id).catch(() => undefined);
        try {
          const r = await apiGet<any>(`/api/erp/companies/${encodeURIComponent(id)}?raw=1`);
          setSavedCode(r?.company?.company_code ?? null);
        } catch {
          /* code is shown after the next load */
        }
      }
      setJustSaved(true);
      onSave?.({
        id,
        ownerName: owner?.name ?? "",
        companyName: legalName.trim(),
        businessName: tradeName.trim(),
        natureOfBusiness,
        countryId,
        isBranchOperative: companyType === "internal",
        country: addressCountryName,
        state: stateName,
        city: cityName,
        address,
      });
    } catch (e: any) {
      setError(e?.message || s.t("save_failed", "The company could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  // View / Print / PDF of the Live Registration Report — A4, RTL-aware, in the active language.
  const printLiveReport = useCallback(() => {
    const selAcc = accounts.find((a) => a.id === accountId) || null;
    const accCountry = countries.find((c) => c.id === selAcc?.countryId)?.name || "";
    const esc = (v: unknown) => String(v ?? "—").replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m] as string));
    const row = (k: string, v: unknown) => `<tr><td class="k">${esc(k)}</td><td class="v">${esc(v || "—")}</td></tr>`;
    const regCount = (registrationNumber.trim() ? 1 : 0) + (taxNumber.trim() ? 1 : 0) + taxRegs.filter((r) => r.value.trim()).length;
    const sistersHtml = sisters.length
      ? sisters.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.company_code)}</td><td>${esc(c.registration_number)}</td><td>${esc(c.country_name)}</td></tr>`).join("")
      : `<tr><td colspan="4" class="muted">${esc(s.t("no_sisters", "No other registered company for this owner yet."))}</td></tr>`;
    const contactsHtml = contacts
      .filter((c) => c.value.trim())
      .map((c) => {
        const m = CONTACT_METHOD_TYPES.find((x) => x.value === c.type) || CONTACT_METHOD_TYPES[0];
        return row(s.t(m.key, m.en), c.value);
      })
      .join("");
    const align = s.isRtl ? "right" : "left";
    const html = `<!doctype html><html dir="${s.isRtl ? "rtl" : "ltr"}" lang="${s.lang}"><head><meta charset="utf-8"><title>${esc(s.t("live_report", "Live Registration Report"))}</title>
    <style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,'Segoe UI',sans-serif;color:#0f172a;font-size:12px}h1{font-size:18px;margin:0 0 2px}.sub{color:#64748b;font-size:11px;margin-bottom:14px}h2{font-size:13px;margin:16px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:3px}table{width:100%;border-collapse:collapse}td,th{padding:4px 6px;vertical-align:top;text-align:${align}}.k{color:#64748b;width:40%;font-weight:600}.v{font-weight:600}.grid td{border-bottom:1px solid #f1f5f9}.lnk th{background:#f1f5f9;font-size:10px;text-transform:uppercase;border-bottom:1px solid #cbd5e1}.lnk td{border-bottom:1px solid #f1f5f9}.muted{color:#94a3b8}.draft{border:1px solid #f59e0b;background:#fffbeb;padding:8px;border-radius:6px}</style></head><body>
    <h1>${esc(s.t("live_report", "Live Registration Report"))}</h1>
    <div class="sub">${esc(savedId ? s.t("title_edit", "Edit Company — Company Master") : s.t("title_new", "New Company — Company Master"))} · ${esc(new Date().toLocaleString())}</div>
    <h2>${esc(s.t("sel_account", "Selected Account Details"))}</h2>
    <table class="grid">${row(s.t("account_number", "Account Number"), selAcc?.accountNumber)}${row(s.t("account_name", "Account Name"), selAcc?.name)}${row(s.t("account_type", "Type"), selAcc?.kind)}${row(s.t("status", "Status"), selAcc?.status)}${row(s.t("country", "Country"), accCountry)}</table>
    <h2>${esc(s.t("sel_customer", "Selected Customer Details"))}</h2>
    <table class="grid">${row(s.t("customer_code", "Customer Code"), owner?.code)}${row(s.t("customer_name", "Customer Name"), owner?.name)}${row(s.t("phone", "Phone"), owner?.mobile)}${row(s.t("address", "Address"), owner?.address)}</table>
    <h2>${esc(s.t("existing_linked", "Existing Linked Companies"))} (${sisters.length})</h2>
    <table class="lnk"><thead><tr><th>${esc(s.t("company_name_lbl", "Company Name"))}</th><th>${esc(s.t("company_code", "Company Code"))}</th><th>${esc(s.t("registration_number", "Registration / License Number"))}</th><th>${esc(s.t("country", "Country"))}</th></tr></thead><tbody>${sistersHtml}</tbody></table>
    <h2>${esc(s.t("new_draft", "New Company Draft"))}</h2>
    <div class="draft"><table class="grid">${row(s.t("company_name_lbl", "Company Name"), legalName || tradeName)}${row(s.t("nature_label", "Company Type / Business Nature"), natureOfBusiness)}${row(s.t("sum_registrations", "Tax registrations"), String(regCount))}${row(s.t("location", "Location"), [cityName, stateName, addressCountryName].filter(Boolean).join(", "))}${row(s.t("sum_contacts", "Contact methods"), String(contacts.filter((c) => c.value.trim()).length))}</table></div>
    ${contactsHtml ? `<h2>${esc(s.t("sec_contact_methods", "Contact Methods"))}</h2><table class="grid">${contactsHtml}</table>` : ""}
    </body></html>`;
    // Prefer a separate window (nicer for "Save as PDF"); fall back to a hidden iframe when
    // the browser blocks the popup, so Print/PDF always works without a popup allowance.
    const w = window.open("", "_blank", "width=920,height=720");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
      const go = () => { try { w.focus(); w.print(); } catch { /* user can still print */ } };
      if (w.document.readyState === "complete") setTimeout(go, 300);
      else w.onload = () => setTimeout(go, 200);
    } else {
      const iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        const go = () => {
          try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch { /* noop */ }
          setTimeout(() => { try { iframe.remove(); } catch { /* noop */ } }, 2000);
        };
        setTimeout(go, 450);
      } else {
        iframe.remove();
      }
    }
  }, [accounts, accountId, countries, owner, sisters, legalName, tradeName, natureOfBusiness, registrationNumber, taxNumber, taxRegs, contacts, cityName, stateName, addressCountryName, savedId, s]);

  const branchLinkedElsewhere = (b: BranchOption) => Boolean(b.company_id && b.company_id !== savedId);

  if (loading) {
    return (
      <div dir={s.dir} className="flex items-center gap-2 p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading company…")}
      </div>
    );
  }

  return (
    <div dir={s.dir} className={cn("w-full space-y-4 font-sans", mode === "embedded" ? "" : "mx-auto max-w-7xl")}>
      {/* Header */}
      <div className={cn(card, "flex flex-wrap items-center justify-between gap-3")}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
              {savedId ? s.t("title_edit", "Edit Company — Company Master") : s.t("title_new", "New Company — Company Master")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {s.t("subtitle", "One legal company record. Accounts are opened in New Account; postings go through Roznamcha / Journal.")}
            </p>
          </div>
        </div>
        {savedCode && (
          <span data-testid="company-code" className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{savedCode}</span>
        )}
      </div>

      {/* Step indicator — 3 steps (owner brief p.6): each step groups the existing sections; click to move. */}
      <div className="overflow-x-auto">
        <ol data-testid="company-steps" className="grid min-w-max grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-2 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {([
            [1, s.t("st3_1", "Type & Identity"), s.t("st3_1_sub", "Who and legal details")],
            [2, s.t("st3_2", "Location & Contacts"), s.t("st3_2_sub", "Address, branches, contacts")],
            [3, s.t("st3_3", "Review & Save"), s.t("st3_3_sub", "Check, then save")],
          ] as const).map(([n, lbl, sub]) => (
            <li key={n}>
              <button type="button" data-testid={`company-step-${n}`} onClick={() => setStep(n)} className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-start", step === n && "bg-blue-50 dark:bg-blue-950/40")}>
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", step > n ? "bg-emerald-600 text-white" : step === n ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200")}>{step > n ? "✓" : n}</span>
                <span><span className="block whitespace-nowrap font-bold text-slate-800 dark:text-slate-100">{lbl}</span><span className="block whitespace-nowrap text-[10px] text-slate-500">{sub}</span></span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {/* Validation box with "Go to step" (owner brief p.8) */}
      {missing.length > 0 && showMissing && (
        <div role="alert" data-testid="company-missing" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="font-bold">{s.t("fix_points", "Please fix these points:")} {missing.length}</div>
          <ul className="mt-1 space-y-0.5">
            {missing.map((m, i) => (
              <li key={i}>• {m.label} <button type="button" onClick={() => setStep(m.step)} className="ms-1 font-bold underline">{s.t("go_to_step", "Go to step")} {m.step}</button></li>
            ))}
          </ul>
        </div>
      )}

      {/* Phone / tablet: switch between the Form and the Live Report. Desktop shows both side by side. */}
      <div className="flex gap-2 lg:hidden">
        <button type="button" onClick={() => setMobileView("form")} className={cn("flex-1 rounded-lg border px-3 py-2 text-sm font-bold", mobileView === "form" ? "border-blue-500 bg-blue-600 text-white" : "border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300")}>
          {s.t("tab_form", "Form")}
        </button>
        <button type="button" onClick={() => setMobileView("report")} className={cn("flex-1 rounded-lg border px-3 py-2 text-sm font-bold", mobileView === "report" ? "border-blue-500 bg-blue-600 text-white" : "border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300")}>
          {s.t("tab_report", "Live Report")}{sisters.length ? ` (${sisters.length})` : ""}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* LEFT COLUMN — the form: every original section, grouped into the five steps. */}
        <div className={cn("min-w-0 space-y-4", mobileView === "report" && "hidden lg:block")}>

      {intake.draft && (
        <div className="flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          <ScanLine className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {s.t("prefilled", "Pre-filled from a reviewed document draft")} — <b className="font-mono">{(intake.draft as any).draftNo ?? (intake.draft as any).draft_no ?? ""}</b>.{" "}
            {s.t("prefilled_hint", "Check every value against the document before saving.")}
          </span>
        </div>
      )}

      <div className={cn("space-y-4", step !== 1 && "hidden")} data-testid="company-step-panel-1">
      {/* 1. Company type */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">{s.t("sec_type", "1. Company Type")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {COMPANY_TYPES.filter((opt) => showAccountLink || opt.value === "customer").map((opt) => (
            <button
              key={opt.value}
              type="button"
              data-testid={`company-type-${opt.value}`}
              onClick={() => { if (showAccountLink || opt.value === "customer") setCompanyType(opt.value); }}
              className={cn(
                "rounded-xl border p-3 text-start transition-colors",
                companyType === opt.value
                  ? "border-blue-500 bg-blue-50 ring-2 ring-blue-500/20 dark:border-blue-500 dark:bg-blue-950/40"
                  : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              )}
            >
              <div className="text-sm font-bold text-slate-900 dark:text-white">{tt(opt.key, opt.en)}</div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {opt.value === "customer"
                  ? s.t("type_customer_hint", "A legally registered company owned by an existing customer. One owner can own several sister companies.")
                  : s.t("type_internal_hint", "Our own registered legal entity. Link the branches that operate under it — branches stay branches.")}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Owner (customer company) */}
      {companyType === "customer" && (
        <section className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <UserRound className="h-4 w-4 text-blue-600" /> {s.t("sec_owner", "2. Customer / Owner")}
          </h3>
          <div data-testid="owner-picker" className="w-full">
            <CustomerPicker
              personRole={showAccountLink ? undefined : "Truck Owner / Transporter"}
              allowEdit={showAccountLink}
              countryId={countryId || undefined}
              label=""
              value={owner?.id || ""}
              onValueChange={(personId) => {
                if (!personId) {
                  setOwner(null);
                } else {
                  void loadOwner(personId);
                }
              }}
              placeholder={s.t("owner_search_ph", "Select customer from Customer Management…")}
              createLabel={s.t("add_new_customer", "+ New Customer")}
              lang={s.lang as any}
              showCountryFilter={false}
              createButtonPlacement="trigger"
            />
          </div>
          {owner ? (
            <div data-testid="owner-card" className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/50">
              <div className="font-bold text-slate-900 dark:text-white">{owner.name}</div>
              <div className="text-slate-500">{[owner.code, owner.mobile, owner.email].filter(Boolean).join(" · ") || "—"}</div>

              {/* Account — pick the correct account when the customer has several. Accounts are opened in New Account. */}
              {showAccountLink && <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                <label className={label}>{s.t("account", "Account")}{accounts.length > 1 ? " *" : ""}</label>
                {accountsLoading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {s.t("accounts_loading", "Loading accounts…")}</div>
                ) : (
                  <>
                    <select
                      data-testid="account-select"
                      className={field}
                      value={accountId}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "__new_account__") {
                          // Open the existing New Account master form; on return the list refreshes
                          // and the newly-created account is auto-selected (window focus handler).
                          awaitingNewAccount.current = true;
                          window.open(`/dashboard/accounts/setup?customerId=${encodeURIComponent(owner?.id || "")}`, "_blank");
                          return;
                        }
                        setAccountId(v);
                      }}
                    >
                      {accounts.length !== 1 && (
                        <option value="">{accounts.length === 0 ? s.t("no_accounts_opt", "— No account yet —") : s.t("select_account", "— Select the account —")}</option>
                      )}
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{[a.accountNumber, a.name].filter(Boolean).join(" · ") || a.id}</option>
                      ))}
                      <option value="__new_account__">{s.t("new_account_opt", "+ New Account…")}</option>
                    </select>
                    {accounts.length === 0 && (
                      <p className="mt-1 text-[11px] text-slate-500">{s.t("no_accounts", "This customer has no account in your scope. Accounts are opened in New Account.")}</p>
                    )}
                  </>
                )}
                {accountId && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 whitespace-nowrap">
                    {s.t("linked_account_number", "Linked Account Number")}: <span className="font-mono">{accounts.find((a) => a.id === accountId)?.accountNumber || "—"}</span>
                  </div>
                )}
              </div>}

              <div className="mt-3 font-semibold text-slate-700 dark:text-slate-300">
                {s.t("sister_companies", "Sister companies of this owner")} ({sisters.length})
              </div>
              {sisters.length === 0 ? (
                <div className="text-slate-500">{s.t("no_sisters", "No other registered company for this owner yet.")}</div>
              ) : (
                <ul className="mt-1 space-y-1">
                  {sisters.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      <Link2 className="h-3 w-3 text-slate-400" />
                      <span className="font-medium">{c.name}</span>
                      {c.company_code && <span className="font-mono text-[11px] text-slate-500">{c.company_code}</span>}
                      {c.registration_number && <span className="text-slate-500">· {c.registration_number}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 text-[11px] text-slate-500">{s.t("sister_separate", "Each company keeps its own registration, TRN, documents, contracts, orders and invoices — nothing is merged.")}</div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">{s.t("owner_hint", "Pick an existing customer. A new customer is created in Customer Management, never here.")}</p>
          )}
        </section>
      )}

      {/* Legal identity */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
          {companyType === "customer" ? s.t("sec_legal_3", "3. Legal Identity & Registration") : s.t("sec_legal_2", "2. Legal Identity & Registration")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label}>{s.t("legal_name", "Company Legal Name")} *</label>
            <input data-testid="legal-name" className={field} value={legalName} onChange={(e) => setLegalName(e.target.value)} />
          </div>
          <div>
            <label className={label}>{s.t("trade_name", "Trade / Business Name")}</label>
            <input data-testid="trade-name" className={field} value={tradeName} onChange={(e) => setTradeName(e.target.value)} />
          </div>
          <div>
            <label className={label}>{s.t("legal_structure", "Legal Structure")}</label>
            <select data-testid="legal-structure" className={field} value={legalStructure} onChange={(e) => setLegalStructure(e.target.value)}>
              <option value="">{s.t("select", "— Select —")}</option>
              {LEGAL_STRUCTURE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{tt(o.key, o.en)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{s.t("nature_label", "Company Type / Business Nature")}</label>
            {(() => {
              // Controlled business-nature: the three system-defined types + Other (free text). Arbitrary text does
              // not change business rules — it is only stored as the descriptive nature. Existing free-text values
              // that are not one of the three are shown under "Other" so no saved data is lost.
              const NATURES = [
                { v: "Clearing Agent", k: "nature_clearing", en: "Clearing Agent" },
                { v: "Import / Export", k: "nature_import_export", en: "Import / Export" },
                { v: "Shipping Company", k: "nature_shipping", en: "Shipping Company" },
              ];
              const isKnown = NATURES.some((n) => n.v === natureOfBusiness);
              const selectVal = natureOfBusiness === "" ? "" : isKnown ? natureOfBusiness : "__other__";
              return (
                <>
                  <select
                    data-testid="nature-of-business"
                    className={field}
                    value={selectVal}
                    onChange={(e) => setNatureOfBusiness(e.target.value === "__other__" ? " " : e.target.value === "" ? "" : e.target.value)}
                  >
                    <option value="">{s.t("select", "— Select —")}</option>
                    {NATURES.map((n) => (
                      <option key={n.v} value={n.v}>{s.t(n.k, n.en)}</option>
                    ))}
                    <option value="__other__">{s.t("nature_other", "Other (specify)")}</option>
                  </select>
                  {selectVal === "__other__" && (
                    <input
                      className={cn(field, "mt-2")}
                      placeholder={s.t("nature_other_ph", "Describe the business nature")}
                      value={natureOfBusiness.trim() === "" ? "" : natureOfBusiness}
                      onChange={(e) => setNatureOfBusiness(e.target.value)}
                      autoFocus
                    />
                  )}
                </>
              );
            })()}
          </div>
          <div>
            <label className={label}>{s.t("registration_type", "Registration Type")}</label>
            <select className={field} value={registrationType} onChange={(e) => setRegistrationType(e.target.value)}>
              {REGISTRATION_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{tt(o.key, o.en)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{s.t("base_currency", "Base Currency")} *</label>
            <select data-testid="base-currency" className={field} value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)}>
              <option value="">{s.t("select", "— Select —")}</option>
              {[...new Set([baseCurrency, ...CURRENCIES].filter(Boolean))].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{s.t("incorporation_date", "Registration / Incorporation Date")}</label>
            <input type="date" className={field} value={incorporationDate} onChange={(e) => setIncorporationDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>{s.t("license_expiry", "License / Registration Expiry Date")}</label>
            <input type="date" data-testid="license-expiry" className={field} value={licenseExpiryDate} onChange={(e) => setLicenseExpiryDate(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>{s.t("status", "Company Status")}</label>
            <select data-testid="company-status" className={field} value={companyStatus} onChange={(e) => setCompanyStatus(e.target.value)}>
              {COMPANY_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{tt(o.key, o.en)}</option>
              ))}
            </select>
          </div>
          {/* Repeatable tax & legal registrations (NTN / Sales Tax / TRN / License No / VAT / GST / Other) */}
          <div className="sm:col-span-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className={label + " mb-0"}>{s.t("tax_registrations", "Tax & Legal Registrations")}</label>
              <button
                type="button"
                onClick={() => setTaxRegs((prev) => [...prev, { id: newTaxRegId(), type: "ntn", value: "" }])}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <Plus className="h-3.5 w-3.5" /> {s.t("add_tax_reg", "Add registration / tax number")}
              </button>
            </div>
            {taxRegs.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">{s.t("tax_reg_hint", "Add NTN, Sales Tax / STRN, TRN, License No, VAT, GST or other tax registrations. Click “Add registration / tax number” to add each one.")}</p>
            ) : (
              <div className="space-y-2">
                {taxRegs.map((r, idx) => (
                  <div key={r.id} className="grid gap-2 sm:grid-cols-[13rem_1fr_auto]">
                    <select
                      className={field}
                      value={r.type}
                      onChange={(e) => setTaxRegs((prev) => prev.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)))}
                    >
                      {TAX_TYPE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{s.t(o.key, o.en)}</option>
                      ))}
                    </select>
                    <input
                      className={field}
                      value={r.value}
                      placeholder={s.t("tax_reg_number_ph", "Registration / Tax number")}
                      onChange={(e) => setTaxRegs((prev) => prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
                    />
                    <button
                      type="button"
                      aria-label={s.t("remove", "Remove")}
                      onClick={() => setTaxRegs((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className={label}>{s.t("base_currency", "Base Currency")} *</label>
            <select data-testid="base-currency" className={field} value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)}>
              <option value="">{s.t("select", "— Select —")}</option>
              {[...new Set([baseCurrency, ...CURRENCIES].filter(Boolean))].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{s.t("status", "Company Status")}</label>
            <select data-testid="company-status" className={field} value={companyStatus} onChange={(e) => setCompanyStatus(e.target.value)}>
              {COMPANY_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{tt(o.key, o.en)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{s.t("incorporation_date", "Registration / Incorporation Date")}</label>
            <input type="date" className={field} value={incorporationDate} onChange={(e) => setIncorporationDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>{s.t("license_expiry", "License / Registration Expiry Date")}</label>
            <input type="date" data-testid="license-expiry" className={field} value={licenseExpiryDate} onChange={(e) => setLicenseExpiryDate(e.target.value)} />
          </div>
        </div>

        {liveDups.length > 0 && (
          <div data-testid="dup-warning" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="mb-1 flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4" /> {s.t("dup_live_title", "Possible existing company — check before saving")}
            </div>
            <ul className="space-y-1">
              {liveDups.slice(0, 5).map((d) => (
                <li key={d.id}>
                  <b>{d.legalName || d.name}</b> {d.companyCode && <span className="font-mono">({d.companyCode})</span>} — {(d.reasons ?? []).map(reasonLabel).join(", ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      </div>
      <div className={cn("space-y-4", step !== 2 && "hidden")} data-testid="company-step-panel-2">
      {/* Country, address and (internal) branches */}
      <section className={card}>
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">{s.t("sec_location", "Country, Address & Branches")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label}>{tt("hr.f_assigned_country", "Assigned Country")} *</label>
            <select
              data-testid="country"
              className={field}
              value={countryId}
              onChange={(e) => {
                setCountryId(e.target.value);
                setLinkedMain([]);
                setLinkedCity([]);
                setBranchLinksEdited(true);
              }}
            >
              <option value="">{s.t("select", "— Select —")}</option>
              {countries.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <h4 className={label}>{tt("com.registered_address", "Registered Address")}</h4>
            <LocationHierarchySelect
              lang={s.lang}
              showDistrict
              showArea
              value={{ countryId: addressCountryId, stateProvinceId, districtId, cityId, areaId }}
              onChange={(next, meta) => {
                setAddressLocationEdited(true);
                setAddressCountryId(next.countryId);
                setAddressCountryName(meta.country?.name || "");
                setStateProvinceId(next.stateProvinceId);
                setDistrictId(next.districtId);
                setCityId(next.cityId);
                setStateName(meta.state?.name || "");
                setCityName(meta.city?.name || "");
                setDistrictName(meta.district?.name || "");
                setAreaName(meta.area?.name || "");
                setAreaId(next.areaId || "");
              }}
            />
          </div>
          <div>
            <label className={label}>{s.t("zip", "Postal Code")}</label>
            <input className={field} value={zipCode} onChange={(e) => setZipCode(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>{s.t("address", "Registered Address")}</label>
            <textarea className={cn(field, "h-20 py-2")} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </div>

        {companyType === "internal" && (
          <div className="mt-4">
            <div className="mb-1 text-xs font-bold text-slate-800 dark:text-slate-200">{s.t("linked_branches", "Branches operating under this legal company")}</div>
            <p className="mb-2 text-[11px] text-slate-500">{s.t("linked_branches_hint", "Company = registered legal entity; Branch = operational unit. Linking does not create a company per branch.")}</p>
            {!countryId ? (
              <div className="text-xs text-slate-500">{s.t("pick_country_first", "Select the country first.")}</div>
            ) : mainBranches.length + cityBranches.length === 0 ? (
              <div className="text-xs text-slate-500">{s.t("no_branches", "No branches found in this country for your access.")}</div>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {[...mainBranches.map((b) => ({ ...b, lvl: "main" as const })), ...cityBranches.map((b) => ({ ...b, lvl: "city" as const }))].map((b) => {
                  const checked = b.lvl === "main" ? linkedMain.includes(b.id) : linkedCity.includes(b.id);
                  const toggle = () => {
                    setBranchLinksEdited(true);
                    return b.lvl === "main"
                      ? setLinkedMain((p) => (p.includes(b.id) ? p.filter((x) => x !== b.id) : [...p, b.id]))
                      : setLinkedCity((p) => (p.includes(b.id) ? p.filter((x) => x !== b.id) : [...p, b.id]));
                  };
                  return (
                    <label key={b.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                      <input type="checkbox" data-testid="branch-link" data-branch-id={b.id} className="mt-0.5" checked={checked} onChange={toggle} />
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-900 dark:text-white">{b.name}</span>
                        <span className="ms-1 text-slate-500">
                          {b.lvl === "main" ? s.t("main_branch", "Main Branch") : s.t("city_branch", "City Branch")}
                          {b.code ? ` · ${b.code}` : ""}
                        </span>
                        {branchLinkedElsewhere(b) && (
                          <span className="block text-amber-700 dark:text-amber-300">{s.t("branch_other_company", "Currently linked to another company — saving moves it here.")}</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>



      {/* Contact methods — repeatable Type + Value; only the input for the selected type is shown. */}
      <section className={card}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{s.t("sec_contact_methods", "Contact Methods")}</h3>
          <button type="button" data-testid="add-contact" onClick={() => setContacts((p) => [...p, newContact()])} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300">
            <Plus className="h-3.5 w-3.5" /> {s.t("add_contact", "Add Contact")}
          </button>
        </div>
        {contacts.length === 0 ? (
          <p className="text-xs text-slate-500">{s.t("contacts_methods_hint", "Add contact methods — e.g. WhatsApp, Email, Phone, Website. Choose the type, then enter its value.")}</p>
        ) : (
          <div className="space-y-2">
            {contacts.map((c, i) => {
              const meta = CONTACT_METHOD_TYPES.find((m) => m.value === c.type) || CONTACT_METHOD_TYPES[0];
              return (
                <div key={c.id} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
                  <select data-testid="contact-type" className={field} value={c.type} onChange={(e) => setContacts((p) => p.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))}>
                    {CONTACT_METHOD_TYPES.map((o) => (
                      <option key={o.value} value={o.value}>{s.t(o.key, o.en)}</option>
                    ))}
                  </select>
                  <input
                    type={meta.input}
                    data-testid="contact-value"
                    className={field}
                    value={c.value}
                    placeholder={meta.ph}
                    onChange={(e) => setContacts((p) => p.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                  />
                  <button type="button" aria-label={s.t("remove", "Remove")} onClick={() => setContacts((p) => p.filter((_, j) => j !== i))} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      </div>
      <div className={cn("space-y-4", step !== 3 && "hidden")} data-testid="company-step-panel-3">
      {/* Review (owner brief p.7) */}
      <section className={card} data-testid="company-review">
        <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">{s.t("review_docs", "Review & documents")}</h3>
        <div className="grid gap-x-6 text-xs sm:grid-cols-2">
          {([
            [s.t("rv_type", "Type"), companyType === "internal" ? s.t("type_internal_lbl", "Internal / Branch Company") : s.t("type_customer_lbl", "Customer Company")],
            [s.t("rv_owner", "Owner"), companyType === "internal" ? s.t("own_company_lbl", "Own company") : owner?.name],
            [s.t("rv_legal_name", "Legal name"), legalName],
            [s.t("rv_trade_name", "Trade name"), tradeName],
            [s.t("rv_currency", "Base currency"), baseCurrency],
            [s.t("rv_expiry", "License expiry"), licenseExpiryDate],
            [s.t("rv_numbers", "Numbers"), [registrationNumber, taxNumber, ...taxRegs.map((r) => r.value)].filter((v) => v && v.trim()).join(", ")],
            [s.t("rv_location", "State / city"), [stateName, cityName].filter(Boolean).join(", ")],
            [s.t("rv_contacts", "Contacts"), contacts.filter((c) => c.value.trim()).map((c) => c.value).join(", ")],
          ] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-1.5 dark:border-slate-800">
              <span className="text-slate-500">{k}</span>
              <span className={cn("text-end font-semibold", !v && "text-amber-600")}>{v || s.t("not_added", "Not added")}</span>
            </div>
          ))}
        </div>
      </section>
      {/* Documents — existing Document Management, no second storage */}
      <section className={card}>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <FileText className="h-4 w-4 text-blue-600" /> {s.t("sec_documents", "Company Documents")}
        </h3>
        <p className="text-xs text-slate-500">
          {s.t("documents_hint", "Trade license, registration / TRN certificates, establishment card and other legal documents are kept in Document Management and linked to this company.")}
        </p>
        {savedId ? (
          <button
            type="button"
            data-testid="open-documents"
            onClick={() => router.push(`/dashboard/documents?companyId=${encodeURIComponent(savedId)}` as Route)}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
          >
            <FileText className="h-3.5 w-3.5" /> {s.t("open_documents", "Open company documents")}
          </button>
        ) : (
          <p className="mt-2 text-xs text-slate-500">{s.t("documents_after_save", "Save the company first, then attach its documents.")}</p>
        )}
      </section>

      {/* Accounting architecture notice (a rule, not an action) */}
      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>{s.t("accounting_rule", "Company Master stores legal data only. Bank Master registers banks, New Account opens accounts, and Roznamcha / Journal posts debit and credit.")}</span>
      </div>

      {error && (
        <div role="alert" data-testid="form-error" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}
      {justSaved && !error && (
        <div data-testid="form-saved" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {s.t("saved", "Company saved.")} {savedCode && <span className="font-mono">{savedCode}</span>}
        </div>
      )}

      {/* Owner 06-Dec-2026: Back / Next / Save stay on screen on every step (sticky), not only at the end of a long form. */}
      <div data-testid="company-step-footer" className="sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{s.t("step_of", "Step")} {step} / 3</span>
        <div className="flex flex-wrap items-center justify-end gap-2">
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            {s.t("close", "Close")}
          </button>
        )}
        {step > 1 && (
          <button type="button" data-testid="company-back" onClick={() => setStep((step - 1) as 1 | 2)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            ← {s.t("back", "Back")}
          </button>
        )}
        {step < 3 && (
          <button type="button" data-testid="company-next" onClick={() => setStep((step + 1) as 2 | 3)} className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700">
            {s.t("next", "Next")} →
          </button>
        )}
        <button
          type="button"
          data-testid="save-company"
          disabled={saving}
          hidden={step !== 3}
          onClick={() => void save(false)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {savedId ? s.t("save_changes", "Save Changes") : s.t("save_company", "Save Company")}
        </button>
        </div>
      </div>
      </div>
        </div>
        {/* RIGHT COLUMN — Live Registration Report (read-only existing records + the new company draft). */}
        <div className={cn("min-w-0 lg:sticky lg:top-2", mobileView === "form" && "hidden lg:block")}>
          {(() => {
            const selAcc = accounts.find((a) => a.id === accountId) || null;
            const accCountry = countries.find((c) => c.id === selAcc?.countryId)?.name || null;
            const regCount = taxRegs.filter((r) => r.value.trim()).length;
            const Row = ({ k, v }: { k: string; v: ReactNode }) => (
              <div className="flex items-start justify-between gap-3 py-1.5">
                <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k}</span>
                <span className={cn("min-w-0 break-words text-end text-xs font-semibold text-slate-800 dark:text-slate-100", s.isRtl && "text-start")}>{v || "—"}</span>
              </div>
            );
            const Badge = ({ txt }: { txt: string }) => (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">{txt}</span>
            );
            return (
              <div className={cn(card, "space-y-4 border-blue-200 dark:border-blue-900/50")}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-black text-slate-900 dark:text-white">{s.t("live_report", "Live Registration Report")}</h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {s.t("updating_live", "Updating in real time")}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="view-full-report"
                    onClick={printLiveReport}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <FileText className="h-3.5 w-3.5" /> {s.t("view_full_report", "View Full Report")}
                  </button>
                </div>

                {/* Live company report banner (owner brief p.6): logo initials, name, type, % complete, counts + license validity */}
                {(() => {
                  const checks = [Boolean(legalName.trim()), Boolean(baseCurrency), companyType === "internal" || Boolean(owner), Boolean(addressCountryId || countryId), Boolean(stateName || cityName), contacts.some((c) => c.value.trim()), Boolean(registrationNumber.trim() || taxNumber.trim() || taxRegs.some((r) => r.value.trim())), Boolean(licenseExpiryDate)];
                  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
                  const nameShown = legalName.trim() || s.t("company_name_ph", "Company name");
                  const initials = nameShown.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
                  const numbersCount = [registrationNumber, taxNumber, ...taxRegs.map((r) => r.value)].filter((v) => v && v.trim()).length;
                  const start = incorporationDate ? new Date(incorporationDate).getTime() : null;
                  const end = licenseExpiryDate ? new Date(licenseExpiryDate).getTime() : null;
                  const daysLeft = end ? Math.ceil((end - Date.now()) / 86400000) : null;
                  const progress = start && end && end > start ? Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100))) : 0;
                  return (
                    <div className="space-y-3">
                      <div data-testid="live-banner" className="rounded-xl bg-gradient-to-br from-blue-700 to-blue-900 p-3 text-white">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500 text-sm font-black">{initials}</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] uppercase tracking-wide opacity-70">{s.t("live_company_report", "Live company report")}</div>
                            <div className="truncate text-sm font-black">{nameShown}</div>
                            <span className="rounded-full bg-violet-200 px-2 text-[10px] font-bold text-violet-900">{companyType === "internal" ? s.t("type_internal_lbl", "Internal / Branch Company") : s.t("type_customer_lbl", "Customer Company")}</span>
                          </div>
                          <span data-testid="live-pct" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-4 border-emerald-400 bg-white text-[11px] font-black text-slate-900">{pct}%</span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                          <div className="rounded-lg bg-white/10 py-1"><div className="text-base font-black">{linkedCity.length}</div><div className="text-[10px] opacity-80">{s.t("branches_lbl", "Branches")}</div></div>
                          <div className="rounded-lg bg-white/10 py-1"><div className="text-base font-black">{numbersCount}</div><div className="text-[10px] opacity-80">{s.t("numbers_lbl", "Numbers")}</div></div>
                        </div>
                      </div>
                      <div data-testid="license-validity" className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>{s.t("license_validity", "License validity")}</span>
                          {daysLeft === null ? <span className="rounded-full bg-amber-50 px-2 text-[10px] text-amber-700">{s.t("add_expiry_date", "Add expiry date")}</span>
                            : daysLeft < 0 ? <span className="rounded-full bg-rose-50 px-2 text-[10px] text-rose-700">{s.t("lic_expired_lbl", "Expired")}</span>
                            : <span className="rounded-full bg-emerald-50 px-2 text-[10px] text-emerald-700">{s.t("lic_valid_lbl", "Valid")} · {daysLeft} {s.t("days_left", "days left")}</span>}
                        </div>
                        <div className="mt-2 h-1.5 rounded bg-slate-100 dark:bg-slate-800"><div className="h-1.5 rounded bg-emerald-600" style={{ width: `${progress}%` }} /></div>
                        <div className="mt-1 text-[10px] text-slate-500">{incorporationDate || "—"} → {licenseExpiryDate || "—"}</div>
                      </div>
                    </div>
                  );
                })()}

                {/* 1. Selected Account Details */}
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.t("sel_account", "Selected Account Details")}</span>
                    <span className="text-[11px] font-semibold text-slate-400">{s.t("read_only", "Read-only")}</span>
                  </div>
                  {selAcc ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      <Row k={s.t("account_number", "Account Number")} v={<span className="font-mono">{selAcc.accountNumber || "—"}</span>} />
                      <Row k={s.t("account_name", "Account Name")} v={selAcc.name} />
                      <Row k={s.t("account_type", "Type")} v={selAcc.kind} />
                      <Row k={s.t("status", "Status")} v={selAcc.status ? <Badge txt={selAcc.status} /> : "—"} />
                      <Row k={s.t("country", "Country")} v={accCountry} />
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">{owner ? s.t("pick_account", "Select an account to see its details.") : s.t("pick_customer_first", "Select a customer to begin.")}</p>
                  )}
                </div>

                {/* 2. Selected Customer Details */}
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.t("sel_customer", "Selected Customer Details")}</span>
                    <span className="text-[11px] font-semibold text-slate-400">{s.t("read_only", "Read-only")}</span>
                  </div>
                  {owner ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      <Row k={s.t("customer_code", "Customer Code")} v={<span className="font-mono">{owner.code || "—"}</span>} />
                      <Row k={s.t("customer_name", "Customer Name")} v={owner.name} />
                      <Row k={s.t("phone", "Phone")} v={owner.mobile} />
                      <Row k={s.t("address", "Address")} v={owner.address} />
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">{s.t("pick_customer_first", "Select a customer to begin.")}</p>
                  )}
                </div>

                {/* 3. Existing Linked Companies */}
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.t("existing_linked", "Existing Linked Companies")} ({sisters.length})</span>
                    <span className="text-[11px] font-semibold text-slate-400">{s.t("read_only", "Read-only")}</span>
                  </div>
                  {sisters.length === 0 ? (
                    <p className="text-[11px] text-slate-500">{owner ? s.t("no_sisters", "No other registered company for this owner yet.") : s.t("pick_customer_first", "Select a customer to begin.")}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {sisters.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/50">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">{c.name}</div>
                            <div className="truncate text-[11px] text-slate-500">{[c.company_code, c.registration_number, c.country_name].filter(Boolean).join(" · ") || "—"}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => router.push(`/dashboard/settings/company-setup?companyId=${encodeURIComponent(c.id)}` as Route)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-300 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
                          >
                            {s.t("view", "View")}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. New Company Draft — shown separately from existing records */}
                <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-3 dark:border-amber-800 dark:bg-amber-950/20">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.t("new_draft", "New Company Draft")}</span>
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 whitespace-nowrap">{savedId ? s.t("saved_badge", "Saved") : s.t("draft_badge", "Will be created")}</span>
                  </div>
                  <div className="divide-y divide-amber-200/60 dark:divide-amber-900/40">
                    <Row k={s.t("company_name_lbl", "Company Name")} v={legalName || tradeName} />
                    <Row k={s.t("nature_label", "Company Type / Business Nature")} v={natureOfBusiness} />
                    <Row k={s.t("sum_registrations", "Tax registrations")} v={String(regCount)} />
                    <Row k={s.t("location", "Location")} v={[cityName, stateName, addressCountryName].filter(Boolean).join(", ")} />
                    <Row k={s.t("sum_contacts", "Contact methods")} v={String(contacts.filter((c) => c.value.trim()).length)} />
                  </div>
                  {contacts.some((c) => c.value.trim()) && (
                    <div className="mt-1.5 space-y-0.5 border-t border-amber-200/60 pt-1.5 dark:border-amber-900/40">
                      {contacts.filter((c) => c.value.trim()).map((c) => (
                        <div key={c.id} className="flex items-start justify-between gap-2 text-[11px]">
                          <span className="shrink-0 font-semibold text-slate-500 dark:text-slate-400">{s.t((CONTACT_METHOD_TYPES.find((m) => m.value === c.type) || CONTACT_METHOD_TYPES[0]).key, (CONTACT_METHOD_TYPES.find((m) => m.value === c.type) || CONTACT_METHOD_TYPES[0]).en)}</span>
                          <span className={cn("min-w-0 break-words text-end font-semibold text-slate-800 dark:text-slate-100", s.isRtl && "text-start")}>{c.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {dupModal && (
        <CompanyDuplicateWarningModal
          lang={s.lang}
          searchedName={legalName.trim()}
          candidates={dupModal.map((d) => ({ ...d, ownerName: [d.ownerName, (d.reasons ?? []).map(reasonLabel).join(", ")].filter(Boolean).join(" — ") }))}
          onUseExisting={(id) => {
            setDupModal(null);
            router.push(`/dashboard/settings/company-setup?companyId=${encodeURIComponent(id)}` as Route);
          }}
          onCreateAnyway={() => {
            setDupModal(null);
            void save(true);
          }}
          onCancel={() => setDupModal(null)}
        />
      )}
    </div>
  );
}
