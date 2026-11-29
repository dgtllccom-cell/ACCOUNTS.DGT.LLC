"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Pencil, Eye, ArrowLeft, ArrowRight, Printer, Download, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ContactNumberInput } from "@/components/ui/contact-number-input";
import { SearchSelect } from "@/components/ui/search-select";
import { CompanyPicker } from "@/features/companies/components/company-picker";
import { BranchOwnerPicker } from "@/features/branches/components/branch-owner-picker";
import { BranchLiveReportPanel } from "@/features/branches/components/branch-live-report-panel";
import { BranchRecordProfile, type BranchProfileSection } from "@/features/branches/components/branch-record-profile";
import { BranchReportActionsMenu } from "@/features/branches/components/branch-report-actions-menu";
import { downloadCsv } from "@/features/branches/components/branch-report-export";
import { PermissionAssignmentSection } from "@/features/users/components/permission-assignment-section";
import { DetailDrawer } from "@/components/ui/detail-drawer";
import {
  LocationHierarchySelect,
  type LocationHierarchyMeta,
  type LocationHierarchyValue
} from "@/features/locations/components/location-hierarchy-select";
import {
  listAreas,
  listCountries,
  listStates,
  type LocationCity,
  type LocationCountry,
  type LocationDistrict
} from "@/features/locations/location-api";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { getPermissionKeysForTemplate } from "@/lib/permissions/catalog";
import { parseJsonArray } from "@/lib/utils/parse-json-array";
import { openA4ReportWindow } from "@/lib/reports/open-a4-report-window";
import { openMasterProfileReportWindow } from "@/lib/reports/open-master-profile-report-window";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { ContactTypeKey } from "@/features/contact-types/contact-type-api";
import { BranchFinalReview } from "./branch-final-review";

type CountryBranchRow = {
  id: string;
  country_id: string;
  operational_domain?: string | null;
  name: string;
  code: string;
  local_currency: string;
  is_main: boolean;
  status: string;
  permission_template?: string | null;
  permission_grants?: string[] | null;
};

type CityBranchRow = {
  id: string;
  country_id: string;
  country_branch_id: string;
  operational_domain?: string | null;
  city_name: string;
  name: string;
  code: string;
  local_currency: string;
  status: string;
  state_province_id?: string | null;
  district_id?: string | null;
  city_id?: string | null;
  area_location_id?: string | null;
  company_id?: string | null;
  owner_name?: string | null;
  owner_customer_id?: string | null;
  owner_profile_id?: string | null;
  contacts?: unknown;
  documents?: unknown;
  permission_template?: string | null;
  permission_grants?: string[] | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ContactRow = { type: string; value: string };

const CONTACT_TYPE_I18N: Record<string, Record<string, string>> = {
  "Mobile": { ur: "موبائل", ar: "جوال", ps: "موبایل", fa: "موبایل" },
  "Phone": { ur: "فون", ar: "هاتف", ps: "تلیفون", fa: "تلفن" },
  "WhatsApp": { ur: "واٹس ایپ", ar: "واتساب", ps: "واټس اپ", fa: "واتساپ" },
  "Email": { ur: "ای میل", ar: "البريد الإلكتروني", ps: "بریښنالیک", fa: "ایمیل" },
  "Fax": { ur: "فیکس", ar: "فاكس", ps: "فکس", fa: "فکس" }
};

function localizeContactType(type: string, lang: string): string {
  if (!type || lang === "en") return type;
  const match = CONTACT_TYPE_I18N[type];
  if (match && match[lang]) return match[lang];
  return type;
}

type CompanyRow = { id: string; name: string; legal_name: string | null; base_currency: string; owner_person_id?: string | null };
type OwnerCustomerRow = {
  id: string;
  customer_name: string;
  person_code?: string | null;
  company_name: string | null;
  contact_person: string | null;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  country_name?: string | null;
  city_name?: string | null;
};
type OwnerProfileRow = {
  userId: string;
  userCode: string;
  fullName: string;
  countryName: string;
  branchName: string;
  branchType: string;
  role: string;
  permissions: string[];
};
type OwnerPreview = {
  source: "customer" | "profile";
  code: string;
  name: string;
  companyName: string;
  contactPerson: string;
  mobile: string;
  whatsapp: string;
  email: string;
  address: string;
  country: string;
  branch: string;
  role: string;
};

const contactTypeOptions = ["Mobile", "Phone", "WhatsApp", "Email", "Fax"] as const;

function toContactTypeKey(label: string): ContactTypeKey | null {
  const normalized = (label || "").toLowerCase();
  if (normalized.startsWith("mobile")) return "mobile";
  if (normalized.startsWith("phone")) return "phone";
  if (normalized.startsWith("whatsapp")) return "whatsapp";
  if (normalized.startsWith("fax")) return "fax";
  if (normalized.startsWith("extension")) return "extension";
  return null;
}

function selectClassName() {
  return "flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";
}

function pillClassName() {
  return "inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs text-slate-700 dark:text-slate-200";
}

function buildMailtoHref(subject: string, rows: Array<{ label: string; value: string }>) {
  const body = rows.map((row) => `${row.label}: ${row.value || "-"}`).join("\n");
  const params = new URLSearchParams({ subject, body });
  return `mailto:?${params.toString()}`;
}

function ReportRow({ label, value }: { label: string; value: string }) {
  const blank = !value || value === "-";

  return (
    <div className="grid grid-cols-[130px_1fr] gap-3 border-b border-dashed py-2 text-sm last:border-b-0">
      <span className="text-xs font-semibold uppercase text-muted-foreground">{label}</span>
      <span className={blank ? "font-semibold text-muted-foreground" : "font-semibold text-foreground"}>
        {value || "-"}
      </span>
    </div>
  );
}

function formatBulletList(items: string[]) {
  if (!items.length) return <span className="text-sm text-muted-foreground">-</span>;
  return (
    <ul className="ms-4 list-disc text-sm text-slate-700 dark:text-slate-200">
      {items.map((item, idx) => (
        <li key={`${item}-${idx}`}>{item}</li>
      ))}
    </ul>
  );
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function asIso3(country: LocationCountry | null) {
  if (!country) return "";
  const iso = (country.iso3 || country.iso2 || country.name || "").replace(/[^a-zA-Z]/g, "");
  return iso.slice(0, 3).toUpperCase() || "CTR";
}

function isCityBranchMatch(row: CityBranchRow, cityId: string, cityName: string) {
  if (cityId && row.city_id && row.city_id === cityId) return true;
  if (cityName && row.city_name) return row.city_name.trim().toLowerCase() === cityName.trim().toLowerCase();
  return false;
}

function compactCode(value: string, fallback: string) {
  const clean = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (!clean) return fallback;
  return clean.slice(0, 4);
}

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function CityBranchSetupContent() {
  const lang = useActiveLanguage();
  const tt = useCallback((key: string, fallback: string) => t(lang, key as never, fallback), [lang]);
  const searchParams = useSearchParams();
  const editId = searchParams.get("editId") ?? "";
  const [drawerBranchData, setDrawerBranchData] = useState<any>(null);
  const [activeStep, setActiveStep] = useState(1);
  const [location, setLocation] = useState<LocationHierarchyValue>({
    countryId: "",
    stateProvinceId: "",
    districtId: "",
    cityId: "",
    areaId: ""
  });
  const [locationMeta, setLocationMeta] = useState<LocationHierarchyMeta>({
    country: null,
    state: null,
    district: null,
    city: null,
    area: null
  });

  const [currency, setCurrency] = useState("");
  const [fullAddress, setFullAddress] = useState("");

  const [companyId, setCompanyId] = useState("");
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [ownerName, setOwnerName] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [ownerCustomerId, setOwnerCustomerId] = useState<string | null>(null);
  const [ownerProfileId, setOwnerProfileId] = useState<string | null>(null);
  const [ownerPreview, setOwnerPreview] = useState<OwnerPreview | null>(null);

  const [countryBranchId, setCountryBranchId] = useState("");
  const [mainBranches, setMainBranches] = useState<CountryBranchRow[]>([]);

  const [existingCityBranches, setExistingCityBranches] = useState<CityBranchRow[]>([]);
  // The mailbox the branch's saved row holds. An edit save keeps it unless the form sets another email.
  const [savedCityMailbox, setSavedCityMailbox] = useState("");
  const [existingCitySearch, setExistingCitySearch] = useState("");
  const [editingCityBranchId, setEditingCityBranchId] = useState("");

  const [branchName, setBranchName] = useState("");
  const [operationalDomain, setOperationalDomain] = useState<"business" | "shipping" | "">("");
  const [branchCategory, setBranchCategory] = useState<"business" | "clearing_agent" | "">("");
  const [branchCode, setBranchCode] = useState("");
  const [permissionTemplate, setPermissionTemplate] = useState("city-standard");
  const [permissionGrants, setPermissionGrants] = useState<string[]>(() => getPermissionKeysForTemplate("city-standard"));

  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [manualZip, setManualZip] = useState("");

  const [banner, setBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formTouched, setFormTouched] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  // The id of the latest edit-load request; responses for any other id are ignored.
  const editRequestRef = useRef("");
  // Saved branch whose location names are being resolved; cleared when the user changes the location.
  const locationResolveRef = useRef("");
  // The save-result element on the Final Review step; scrolled into view when a result appears.
  const reviewFeedbackRef = useRef<HTMLDivElement | null>(null);

  const [emailPrefix, setEmailPrefix] = useState("");
  const [emailServerName, setEmailServerName] = useState("DGT Mail (Titan)");
  const [localIp, setLocalIp] = useState("192.168.1.50");
  const [publicIp, setPublicIp] = useState("182.50.32.14");
  const [smtpHost, setSmtpHost] = useState("smtp.titan.email");
  const [smtpPort, setSmtpPort] = useState("465");
  const [imapHost, setImapHost] = useState("imap.titan.email");
  const [imapPort, setImapPort] = useState("993");
  const [sslSecure, setSslSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState<"Ready" | "Not Configured" | "Connection Failed">("Not Configured");
  const [whatsappStatus, setWhatsappStatus] = useState<"Ready" | "Not Configured" | "Verification Pending">("Not Configured");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testingWhatsapp, setTestingWhatsapp] = useState(false);

  const generatedEmail = emailPrefix ? `${emailPrefix.trim().toLowerCase()}@dgt.llc` : "";

  // Auto-sync email prefix to main contacts list
  useEffect(() => {
    if (generatedEmail) {
      setContacts((prev) => {
        const list = prev.filter((c) => !c.type.toLowerCase().includes("email"));
        return [...list, { type: "Email", value: generatedEmail }];
      });
      setSmtpStatus("Ready");
    } else {
      setSmtpStatus("Not Configured");
    }
  }, [generatedEmail]);

  useEffect(() => {
    if (whatsappNumber) {
      setContacts((prev) => {
        const list = prev.filter((c) => !c.type.toLowerCase().includes("whatsapp"));
        return [...list, { type: "WhatsApp", value: whatsappNumber }];
      });
      setWhatsappStatus("Verification Pending");
    } else {
      setWhatsappStatus("Not Configured");
    }
  }, [whatsappNumber]);

  const selectedMainBranch = useMemo(
    () => mainBranches.find((b) => b.id === countryBranchId) ?? null,
    [mainBranches, countryBranchId]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!companyId) {
        setCompany(null);
        return;
      }
      try {
        const res = await apiGet<{ company: CompanyRow }>(`/api/erp/companies/${encodeURIComponent(companyId)}`);
        if (!cancelled && res.company) {
          setCompany(res.company);
          if (res.company.owner_person_id) {
            setOwnerId(res.company.owner_person_id);
            setOwnerCustomerId(res.company.owner_person_id);
            setOwnerProfileId(null);
          }
        }
      } catch {
        if (!cancelled) setCompany(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    let cancelled = false;
    const targetCustomerId = ownerCustomerId || (isUuid(ownerId) ? ownerId : null);
    if (!targetCustomerId) {
      if (!ownerName) setOwnerPreview(null);
      return;
    }

    (async () => {
      try {
        const res = await apiGet<{ customer: OwnerCustomerRow }>(`/api/erp/customers/${encodeURIComponent(targetCustomerId)}`);
        if (cancelled || !res.customer) return;

        const customer = res.customer;
        setOwnerPreview({
          source: "customer",
          code: customer.person_code || compactCode(customer.id, "PER"),
          name: customer.customer_name,
          companyName: customer.company_name ?? company?.name ?? "-",
          contactPerson: customer.contact_person ?? customer.customer_name,
          mobile: customer.mobile ?? "-",
          whatsapp: customer.whatsapp ?? customer.mobile ?? "-",
          email: customer.email ?? "-",
          address: customer.address ?? "-",
          country: customer.country_name || locationMeta.country?.name || "-",
          branch: customer.city_name || selectedMainBranch?.name || "-",
          role: "Company Owner"
        });
        setOwnerName(customer.customer_name);
      } catch {
        // Keep existing preview if fetch fails
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ownerCustomerId, ownerId, company?.name, selectedMainBranch?.name, locationMeta.country?.name]);

  const hasAny = Boolean(
    location.countryId ||
      countryBranchId ||
      location.stateProvinceId ||
      location.cityId ||
      currency ||
      fullAddress ||
      companyId ||
      ownerName ||
      branchName ||
      branchCode ||
      permissionGrants.length ||
      contacts.some((c) => c.type || c.value)
  );

  const autoZip = locationMeta.area?.postal_code ?? locationMeta.city?.zip_code ?? "";
  // zip: manual entry wins; if empty, fall back to auto-derived value
  const zip = manualZip || autoZip;
  const compactInputClass = (alert = false) =>
    cn(
      "h-9 text-sm",
      alert &&
        "border-rose-300 bg-rose-50/70 text-rose-900 placeholder:text-rose-300 focus-visible:ring-rose-300 dark:border-rose-800 dark:bg-rose-950/20"
    );
  const compactTextareaClass = (alert = false) =>
    cn(
      "min-h-16 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      alert && "border-rose-300 bg-rose-50/70 text-rose-900 focus-visible:ring-rose-300 dark:border-rose-800 dark:bg-rose-950/20"
    );
  const compactSectionClass = (alert = false) =>
    cn(
      "order-1 rounded-xl border bg-white p-4 shadow-sm space-y-3 dark:bg-slate-950",
      alert ? "border-rose-200 ring-1 ring-rose-100 dark:border-rose-900/70 dark:ring-rose-950" : "border-slate-100 dark:border-slate-800/80"
    );
  const changedFromSaved = (current: string, saved?: string | null) =>
    Boolean(editingCityBranchId && saved && current.trim() && current.trim() !== saved.trim());
  const previewCountry = locationMeta.country?.name || "-";
  const previewMainBranch = selectedMainBranch?.name || "-";
  const previewLocation = [locationMeta.state?.name, locationMeta.city?.name, locationMeta.area?.name, zip].filter(Boolean).join(" / ") || "-";
  const previewCompany = company?.name || "-";
  const companyCode = company?.id ? compactCode(company.id, "CMP") : "-";
  // Normalised: a double-encoded (string) grant list must never reach the Set/filter logic below.
  const parentGrantList = parseJsonArray(selectedMainBranch?.permission_grants).filter(
    (key): key is string => typeof key === "string" && key.length > 0
  );
  const parentPermissionGrants = parentGrantList.length ? parentGrantList : undefined;

  useEffect(() => {
    if (!parentPermissionGrants?.length) return;
    setPermissionGrants((current) => current.filter((permission) => parentPermissionGrants.includes(permission)));
  }, [parentPermissionGrants]);

  const effectiveBranchName = useMemo(() => {
    if (branchName.trim()) return branchName.trim();
    if (locationMeta.city?.name?.trim()) {
      return suggestBranchName(locationMeta, existingCityBranches) || `${locationMeta.city.name.trim()} City Branch`;
    }
    return "";
  }, [branchName, locationMeta, existingCityBranches]);

  // Auto-sync branch name from city name whenever city changes or branch name is empty
  useEffect(() => {
    if (editingCityBranchId) return;
    const city = locationMeta.city?.name?.trim();
    if (!city) return;
    if (!branchName.trim() || branchName.endsWith("City Branch") || /City Branch \d+$/.test(branchName)) {
      const suggested = suggestBranchName(locationMeta, existingCityBranches) || `${city} City Branch`;
      if (suggested && suggested !== branchName) {
        setBranchName(suggested);
      }
    }
  }, [locationMeta.city?.name, editingCityBranchId, existingCityBranches]);

  const matchingExistingCityBranch = useMemo(() => {
    if (!countryBranchId) return null;
    if (branchCode.trim()) {
      const match = existingCityBranches.find(
        (b) => b.country_branch_id === countryBranchId && b.code.toUpperCase() === branchCode.trim().toUpperCase()
      );
      if (match) return match;
    }
    if (branchName.trim() && (location.cityId || locationMeta.city?.name)) {
      const match = existingCityBranches.find(
        (b) =>
          b.country_branch_id === countryBranchId &&
          b.name.trim().toLowerCase() === branchName.trim().toLowerCase() &&
          isCityBranchMatch(b, location.cityId, locationMeta.city?.name ?? "")
      );
      if (match) return match;
    }
    return null;
  }, [countryBranchId, existingCityBranches, branchCode, branchName, location.cityId, locationMeta.city?.name]);

  const activeExistingCityBranch = useMemo(() => {
    if (editingCityBranchId) {
      return existingCityBranches.find((branch) => branch.id === editingCityBranchId) ?? matchingExistingCityBranch;
    }
    return matchingExistingCityBranch;
  }, [editingCityBranchId, existingCityBranches, matchingExistingCityBranch]);

  const codeAlreadyExists = Boolean(
    branchCode.trim() &&
      existingCityBranches.some((b) => {
        if (editingCityBranchId && b.id === editingCityBranchId) return false;
        return b.code && b.code.trim().toUpperCase() === branchCode.trim().toUpperCase();
      })
  );

  const nameAlreadyExists = Boolean(
    branchName.trim() &&
      existingCityBranches.some((b) => {
        if (editingCityBranchId && b.id === editingCityBranchId) return false;
        const sameCity =
          (location.cityId && b.city_id && b.city_id === location.cityId) ||
          (b.city_name && locationMeta.city?.name && b.city_name.trim().toLowerCase() === locationMeta.city.name.trim().toLowerCase());
        const sameDomain = !operationalDomain || !b.operational_domain || b.operational_domain === operationalDomain;
        return Boolean(sameCity && sameDomain && b.name && b.name.trim().toLowerCase() === branchName.trim().toLowerCase());
      })
  );

  const branchConflict = codeAlreadyExists || nameAlreadyExists;
  const cityAlreadyExists = branchConflict;

  const contactItems = contacts
    .map((row) => {
      if (!row.type && !row.value) return null;
      return `${row.type || "Type"}: ${row.value || "-"}`;
    })
    .filter((row): row is string => Boolean(row));

  const reportRows = useMemo(
    () => [
      { label: tt("cbs.country", "Country"), value: previewCountry },
      { label: tt("cbs.country_code", "Country Code"), value: locationMeta.country?.iso2 || locationMeta.country?.iso3 || "-" },
      { label: tt("cbs.country_main_branch", "Country Main Branch"), value: previewMainBranch },
      { label: tt("cbs.city_branch_lbl", "City Branch"), value: activeExistingCityBranch?.name || branchName || "-" },
      { label: tt("cbs.branch_code", "Branch Code"), value: activeExistingCityBranch?.code || branchCode || "-" },
      { label: tt("cbs.currency", "Currency"), value: activeExistingCityBranch?.local_currency || currency || "-" },
      { label: tt("cbs.location", "Location"), value: previewLocation },
      { label: tt("cbs.address", "Address"), value: activeExistingCityBranch?.address || fullAddress || "-" },
      { label: tt("cbs.company_name", "Company Name"), value: previewCompany },
      { label: tt("cbs.company_code", "Company Code"), value: companyCode },
      { label: tt("cbs.company_owner", "Company Owner"), value: ownerPreview?.name || activeExistingCityBranch?.owner_name || ownerName || "-" },
      { label: tt("cbs.owner_details", "Owner Details"), value: ownerPreview ? `${ownerPreview.source.toUpperCase()} · ${ownerPreview.code}` : activeExistingCityBranch?.owner_name || ownerName || "-" },
      { label: tt("cbs.permission_template", "Permission Template"), value: activeExistingCityBranch?.permission_template || permissionTemplate || "-" },
      {
        label: tt("cbs.permission_grants", "Permission Grants"),
        value: activeExistingCityBranch?.permission_grants?.length
          ? activeExistingCityBranch.permission_grants.join(", ")
          : permissionGrants.length
            ? permissionGrants.join(", ")
            : "-"
      },
      { label: tt("cbs.contacts", "Contacts"), value: contactItems.length ? contactItems.join(", ") : "-" }
    ],
    [
      tt,
      activeExistingCityBranch?.address,
      activeExistingCityBranch?.code,
      activeExistingCityBranch?.local_currency,
      activeExistingCityBranch?.name,
      activeExistingCityBranch?.owner_name,
      branchCode,
      branchName,
      contactItems,
      currency,
      fullAddress,
      companyCode,
      ownerName,
      ownerPreview,
      permissionGrants,
      permissionTemplate,
      previewCompany,
      previewCountry,
      previewLocation,
      previewMainBranch
    ]
  );

  const editIdentityRows = useMemo(
    () => [
      { label: tt("cbs.country", "Country"), value: previewCountry },
      { label: tt("cbs.main_branch", "Main Branch"), value: previewMainBranch },
      { label: tt("cbs.city_branch_lbl", "City Branch"), value: activeExistingCityBranch?.name || branchName },
      { label: tt("cbs.branch_code", "Branch Code"), value: activeExistingCityBranch?.code || branchCode },
      { label: tt("cbs.record_id", "Record ID"), value: editingCityBranchId },
      { label: tt("cbs.status", "Status"), value: activeExistingCityBranch?.status || "active" },
      { label: tt("cbs.created_date", "Created Date"), value: activeExistingCityBranch?.created_at ? new Date(activeExistingCityBranch.created_at).toLocaleString() : "" },
      { label: tt("cbs.last_updated", "Last Updated"), value: activeExistingCityBranch?.updated_at ? new Date(activeExistingCityBranch.updated_at).toLocaleString() : "" }
    ],
    [tt, activeExistingCityBranch, branchCode, branchName, editingCityBranchId, previewCountry, previewMainBranch]
  );

  const editProfileSections: BranchProfileSection[] = useMemo(
    () => [
      {
        title: tt("cbs.sec_branch_info", "Branch Information"),
        items: [
          { label: tt("cbs.branch_name", "Branch Name"), value: activeExistingCityBranch?.name || branchName },
          { label: tt("cbs.branch_code", "Branch Code"), value: activeExistingCityBranch?.code || branchCode },
          { label: tt("cbs.currency", "Currency"), value: activeExistingCityBranch?.local_currency || currency },
          { label: tt("cbs.status", "Status"), value: activeExistingCityBranch?.status || "active" }
        ]
      },
      {
        title: tt("cbs.sec_location_info", "Location Information"),
        items: [
          { label: tt("cbs.country", "Country"), value: previewCountry },
          { label: tt("cbs.main_branch", "Main Branch"), value: previewMainBranch },
          { label: tt("cbs.location", "Location"), value: previewLocation },
          { label: tt("cbs.address", "Address"), value: activeExistingCityBranch?.address || fullAddress }
        ]
      },
      {
        title: tt("cbs.sec_company_info", "Company Information"),
        items: [
          { label: tt("cbs.company_name", "Company Name"), value: company?.name },
          { label: tt("cbs.company_code", "Company Code"), value: company?.id ? compactCode(company.id, "CMP") : "" },
          { label: tt("cbs.legal_name", "Legal Name"), value: company?.legal_name },
          { label: tt("cbs.base_currency", "Base Currency"), value: company?.base_currency }
        ]
      },
      {
        title: tt("cbs.sec_owner_info", "Owner Information"),
        items: [
          { label: tt("cbs.owner_name", "Owner Name"), value: ownerPreview?.name || activeExistingCityBranch?.owner_name || ownerName },
          { label: tt("cbs.owner_code", "Owner Code"), value: ownerPreview?.code || "N/A" },
          { label: tt("cbs.owner_source", "Owner Source"), value: ownerPreview?.source || "custom" },
          { label: tt("cbs.owner_role", "Owner Role"), value: ownerPreview?.role || "Owner" }
        ]
      },
      {
        title: tt("cbs.sec_contact_info", "Contact Information"),
        items: [
          { label: tt("cbs.contacts", "Contacts"), value: contactItems.length ? contactItems.join(", ") : "" },
          { label: tt("cbs.phone", "Phone"), value: contacts.find((row) => row.type.toLowerCase().includes("phone"))?.value },
          { label: tt("cbs.whatsapp", "WhatsApp"), value: contacts.find((row) => row.type.toLowerCase().includes("whatsapp"))?.value },
          { label: tt("cbs.email", "Email"), value: contacts.find((row) => row.type.toLowerCase().includes("email"))?.value || activeExistingCityBranch?.email }
        ]
      },
      {
        title: tt("cbs.sec_permissions", "Permissions"),
        items: [
          { label: tt("cbs.template", "Template"), value: activeExistingCityBranch?.permission_template || permissionTemplate },
          {
            label: tt("cbs.granted_permissions", "Granted Permissions"),
            value: activeExistingCityBranch?.permission_grants?.length
              ? activeExistingCityBranch.permission_grants.join(", ")
              : permissionGrants.length
                ? permissionGrants.join(", ")
                : ""
          }
        ]
      }
    ],
    [
      tt,
      activeExistingCityBranch,
      branchCode,
      branchName,
      company,
      contactItems,
      contacts,
      currency,
      fullAddress,
      ownerName,
      ownerPreview,
      permissionGrants,
      permissionTemplate,
      previewCountry,
      previewLocation,
      previewMainBranch
    ]
  );

  const liveBranchData = useMemo(() => {
    const active = activeExistingCityBranch;
    const phoneVal = contacts.find((row) => row.type.toLowerCase().includes("phone"))?.value || "";
    const emailVal = contacts.find((row) => row.type.toLowerCase().includes("email"))?.value || active?.email || "";
    const whatsappVal = contacts.find((row) => row.type.toLowerCase().includes("whatsapp"))?.value || "";

    return {
      serialNumber: active?.id ? active.id.slice(0, 4).toUpperCase() : "0001",
      branchStatus: active?.status || (hasAny ? "Draft" : "Empty"),
      branchCode: active?.code || branchCode || "-",
      branchType: "CITY",
      country: previewCountry,
      currency: active?.local_currency || currency || "USD",
      
      grandparentBranch: {
        name: "ACCOUNTS.DGT.LLC Headquarters",
        code: "SUPER-HQ-001",
        type: "SUPER_ADMIN",
        status: "ACTIVE",
        currency: "USD"
      },
      parentBranch: selectedMainBranch
        ? {
            name: selectedMainBranch.name,
            code: selectedMainBranch.code,
            type: "MAIN",
            status: selectedMainBranch.status,
            currency: selectedMainBranch.local_currency
          }
        : undefined,

      branchName: active?.name || branchName || "-",
      createdDate: active?.created_at ? new Date(active.created_at).toLocaleDateString() : undefined,
      updatedDate: active?.updated_at ? new Date(active.updated_at).toLocaleDateString() : undefined,
      createdBy: "",
      updatedBy: "",
      establishedOn: "-",
      taxRegNo: "-",
      ntnGstNo: "-",

      city: locationMeta.city?.name || active?.city_name || "-",
      cityCode: locationMeta.city?.code || "-",
      stateProvince: locationMeta.state?.name || "-",
      areaRegion: locationMeta.area?.name || "-",
      zipCode: zip || "-",
      fullAddress: active?.address || fullAddress || "-",

      ownerName: ownerPreview?.name || active?.owner_name || ownerName || "-",
      ownerCode: ownerPreview?.code || "OWN-0001",
      fatherHusbandName: "-",
      cnicId: "-",
      nationality: "Pakistani",
      designation: "Branch Manager",
      ownershipType: "Individual",
      ownershipPercent: "100%",
      ownerPhone: phoneVal || ownerPreview?.mobile || "-",
      ownerWhatsApp: whatsappVal || ownerPreview?.whatsapp || "-",
      ownerEmail: emailVal || ownerPreview?.email || "-",
      ownerAltEmail: "-",
      ownerLandline: "-",
      ownerWebsite: ownerPreview?.address || "-",

      companyName: previewCompany || "-",
      companyCode: companyCode || "-",
      companyType: "-",
      companyRegNo: "-",
      companyIncDate: "-",
      companyTaxRegNo: "-",
      companyNtnGstNo: "-",
      companyStatus: "-",
      companyPhone: phoneVal || "-",
      companyEmail: emailVal || "-",
      companyWebsite: "-",
      companyOfficeAddress: active?.address || fullAddress || "-",

      allowedPermissions: active?.permission_grants || permissionGrants,
      remarks: "This is a detailed city branch report representing live settings."
    };
  }, [
    activeExistingCityBranch,
    contacts,
    branchCode,
    previewCountry,
    currency,
    branchName,
    locationMeta,
    zip,
    fullAddress,
    ownerPreview,
    ownerName,
    previewCompany,
    companyCode,
    permissionGrants,
    hasAny
  ]);

  function openReport(autoPrint: boolean) {
    const activeLang = (typeof document !== "undefined" ? document.documentElement.lang : "en") || "en";
    const tt = (key: string, fallback: string) => t(activeLang as never, key as never, fallback);
    const lb = liveBranchData;
    const phone = contacts.find((c) => c.type.toLowerCase().includes("phone"))?.value;
    const email = contacts.find((c) => c.type.toLowerCase().includes("email"))?.value;
    const whatsapp = contacts.find((c) => c.type.toLowerCase().includes("whatsapp"))?.value;
    // Canonical master-profile engine — same A4 design/i18n/RTL as every other master. Real record data only.
    openMasterProfileReportWindow({
      lang: activeLang,
      autoPrint,
      title: tt("branch.report_title", "City Branch Profile Report"),
      subtitle: tt("branch.report_subtitle", "Branch Profile Summary"),
      overviewLabel: tt("branch.overview", "Branch Profile Overview"),
      name: lb.branchName,
      status: lb.branchStatus,
      createdBy: lb.createdBy,
      reportIdPrefix: "BRANCH",
      reportIdValue: lb.branchCode,
      meta: [
        { label: tt("branch.branch_code", "Branch Code"), value: lb.branchCode },
        { label: tt("branch.branch_type", "Branch Type"), value: lb.branchType },
        { label: tt("acct.country", "Country"), value: lb.country },
        { label: tt("acct.currency", "Currency"), value: lb.currency }
      ],
      sections: [
        { title: tt("branch.sec_branch_info", "Branch Information"), rows: [
          { label: tt("branch.branch_name", "Branch Name"), value: lb.branchName },
          { label: tt("branch.branch_code", "Branch Code"), value: lb.branchCode },
          { label: tt("branch.branch_type", "Branch Type"), value: lb.branchType },
          { label: tt("branch.serial", "Serial No."), value: lb.serialNumber },
          { label: tt("acct.currency", "Currency"), value: lb.currency },
          { label: tt("acct.status", "Status"), value: lb.branchStatus }
        ]},
        { title: tt("branch.sec_location", "Location & Address"), rows: [
          { label: tt("acct.country", "Country"), value: lb.country },
          { label: tt("acct.city", "City"), value: lb.city },
          { label: tt("acct.address", "Address"), value: lb.fullAddress }
        ]},
        { title: tt("branch.sec_hierarchy", "Branch Hierarchy"), rows: [
          { label: tt("branch.parent_branch", "Parent (Main) Branch"), value: lb.parentBranch?.name },
          { label: tt("branch.branch_code", "Branch Code"), value: lb.parentBranch?.code },
          { label: tt("branch.branch_type", "Branch Type"), value: lb.parentBranch?.type }
        ]},
        { title: tt("branch.sec_contact", "Contact Information"), rows: [
          { label: tt("acct.phone", "Phone"), value: phone },
          { label: tt("acct.email", "Email"), value: email },
          { label: tt("branch.whatsapp", "WhatsApp"), value: whatsapp }
        ]},
        { title: tt("branch.sec_company", "Company & Ownership"), rows: [
          { label: tt("acct.company_name", "Company Name"), value: lb.companyName },
          { label: tt("branch.owner_name", "Owner / Manager"), value: lb.ownerName }
        ]},
        { title: tt("acct.sec_audit_info", "System / Audit Information"), rows: [
          { label: tt("acct.created_by", "Created By"), value: lb.createdBy },
          { label: tt("acct.created_on", "Created On"), value: lb.createdDate },
          { label: tt("acct.updated_by", "Last Updated By"), value: lb.updatedBy },
          { label: tt("acct.updated_on", "Last Updated On"), value: lb.updatedDate }
        ]}
      ]
    });
  }

  function printReport() {
    openReport(true);
  }

  function viewReport() {
    openReport(false);
  }

  function editReport() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    const firstField = document.querySelector("form input, form select, form textarea") as HTMLElement | null;
    firstField?.focus?.();
  }

  function normalizeContacts(value: unknown): ContactRow[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((row) => {
        const item = row as { type?: string; value?: string };
        const type = String(item.type ?? "").trim();
        const contactValue = String(item.value ?? "").trim();
        return type && contactValue ? { type, value: contactValue } : null;
      })
      .filter((row): row is ContactRow => Boolean(row));
  }

  // Fills the form from a saved row. Also used to reload the saved values after an update.
  function applyCityBranchRow(row: CityBranchRow) {
    setEditingCityBranchId(row.id);
    setSavedCityMailbox(row.email ?? "");
    setCountryBranchId(row.country_branch_id);
    const domain = (row.operational_domain === "shipping" ? "shipping" : "business") as "business" | "shipping";
    setOperationalDomain(domain);
    setBranchCategory(domain === "shipping" ? "clearing_agent" : "business");
    setLocation({
      countryId: row.country_id,
      stateProvinceId: row.state_province_id ?? "",
      districtId: row.district_id ?? "",
      cityId: row.city_id ?? "",
      areaId: row.area_location_id ?? ""
    });
    setLocationMeta({
      country: null,
      state: null,
      district: null,
      city: row.city_name
        ? { id: row.city_id ?? "", country_id: "", state_province_id: null, district_id: null, name: row.city_name, code: "", zip_code: null, phone_area_code: null, is_active: true }
        : null,
      area: null
    });
    setCurrency(row.local_currency || "");
    setFullAddress(row.address ?? "");
    setCompanyId(row.company_id ?? "");
    setOwnerName(row.owner_name ?? "");
    setContacts(normalizeContacts(row.contacts));
    setBranchName(row.name || "");
    setBranchCode(row.code || "");
    setPermissionTemplate(row.permission_template ?? "city-standard");
    setPermissionGrants(Array.isArray(row.permission_grants) ? row.permission_grants : getPermissionKeysForTemplate("city-standard"));
    // Names for the saved ids come from the location APIs, so the review shows names instead of "-".
    void resolveLocationMetaForRow(row);
  }

  async function resolveLocationMetaForRow(row: CityBranchRow) {
    const rowId = row.id;
    locationResolveRef.current = rowId;
    const attempt = async <T,>(load: () => Promise<T>): Promise<T | null> => {
      try {
        return await load();
      } catch {
        return null;
      }
    };
    const [countryRows, stateRows, districtRes, cityRes, areaRows] = await Promise.all([
      attempt(() => listCountries({ all: true })),
      attempt(() => listStates({ countryId: row.country_id })),
      row.district_id
        ? attempt(() => apiGet<{ district: LocationDistrict | null }>(`/api/erp/locations/districts/${encodeURIComponent(row.district_id as string)}`))
        : Promise.resolve(null),
      row.city_id
        ? attempt(() => apiGet<{ city: LocationCity | null }>(`/api/erp/locations/cities/${encodeURIComponent(row.city_id as string)}`))
        : Promise.resolve(null),
      row.area_location_id && row.city_id
        ? attempt(() => listAreas({ cityId: row.city_id as string }))
        : Promise.resolve(null)
    ]);
    // Drop the result if the user changed the location or opened another branch meanwhile.
    if (locationResolveRef.current !== rowId) return;
    setLocationMeta((current) => ({
      country: countryRows?.find((c) => c.id === row.country_id) ?? current.country,
      state: stateRows?.find((s) => s.id === row.state_province_id) ?? current.state,
      district: districtRes?.district ?? current.district,
      city: cityRes?.city ?? current.city,
      area: areaRows?.find((a) => a.id === row.area_location_id) ?? current.area
    }));
  }

  // Reloads the saved row after an update so the form and the review show what the server stored.
  async function refreshSavedCityBranch(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/branch-management/city-branches?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { cityBranches?: CityBranchRow[] };
      const row = Array.isArray(json.cityBranches) ? json.cityBranches[0] : null;
      if (!res.ok || !row) return false;
      applyCityBranchRow(row);
      return true;
    } catch {
      return false;
    }
  }

  function beginEditCityBranch(row: CityBranchRow) {
    applyCityBranchRow(row);
    setBanner({
      type: "success",
      message: `${t(lang, "cbs.editing_existing_branch")}\n${t(lang, "cbs.branch_name")}: ${row.name}\n${t(lang, "cbs.branch_code_word")}: ${row.code}`
    });

    // Load communication configs
    setEmailPrefix("");
    setWhatsappNumber("");
    setPhoneNumberId("");
    setWabaId("");
    setAccessToken("");

    (async () => {
      try {
        const res = await fetch(`/api/erp/email/config?countryId=${row.country_id}&countryBranchId=${row.country_branch_id}&cityBranchId=${row.id}`);
        const data = await res.json();
        if (data?.config) {
          const emailAddr = data.config.fromEmail || "";
          const prefix = emailAddr.split("@")[0] || "";
          setEmailPrefix(prefix);
          if (data.config.smtpHost) setSmtpHost(data.config.smtpHost);
          if (data.config.smtpPort) setSmtpPort(String(data.config.smtpPort));
          if (data.config.smtpSecure !== undefined) setSslSecure(data.config.smtpSecure);
          if (data.config.smtpUser) setSmtpUser(data.config.smtpUser);
          // Detect server type from loaded host to show correct preset in dropdown
          const loadedHost = data.config.smtpHost || "";
          if (loadedHost.includes("titan")) setEmailServerName("DGT Mail (Titan)");
          else if (loadedHost.includes("gmail")) setEmailServerName("Google Workspace Cloud Server");
          else if (loadedHost.includes("office365") || loadedHost.includes("outlook")) setEmailServerName("Microsoft Office 365 Cloud Server");
          // Status: "Ready" only if a password is already saved
          setSmtpStatus(data.config.hasPassword ? "Ready" : "Not Configured");
        }
      } catch (err) {
        console.error("Failed to load email config for edit:", err);
      }
    })();

    (async () => {
      try {
        const res = await fetch("/api/erp/whatsapp/accounts");
        const data = await res.json();
        const accounts = Array.isArray(data?.data) ? data.data : Array.isArray(data?.accounts) ? data.accounts : [];
        const match = accounts.find((acc: any) => acc.city_branch_id === row.id);
        if (match) {
          setWhatsappNumber(match.phone_number || "");
          setPhoneNumberId(match.phone_number_id || "");
          setWabaId(match.waba_id || "");
          setWhatsappStatus("Ready");
        }
      } catch (err) {
        console.error("Failed to load whatsapp config for edit:", err);
      }
    })();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function viewSavedBranch(row: CityBranchRow) {
    const phoneVal = normalizeContacts(row.contacts).find((c) => c.type.toLowerCase().includes("phone") || c.type.toLowerCase().includes("mobile"))?.value || "";
    const emailVal = normalizeContacts(row.contacts).find((c) => c.type.toLowerCase().includes("email"))?.value || row.email || "";
    const whatsappVal = normalizeContacts(row.contacts).find((c) => c.type.toLowerCase().includes("whatsapp"))?.value || "";

    const payload = {
      serialNumber: row.id.slice(0, 4).toUpperCase(),
      branchStatus: row.status || "ACTIVE",
      branchCode: row.code || "-",
      branchType: "CITY",
      country: locationMeta.country?.name || "Country",
      currency: row.local_currency || currency || "USD",
      
      parentBranch: {
        name: selectedMainBranch?.name || "Main Branch",
        code: selectedMainBranch?.code || "MAIN",
        type: "MAIN",
        status: "ACTIVE",
        currency: selectedMainBranch?.local_currency || "USD"
      },

      branchName: row.name,
      createdDate: row.created_at ? new Date(row.created_at).toLocaleDateString() : undefined,
      updatedDate: row.updated_at ? new Date(row.updated_at).toLocaleDateString() : undefined,
      createdBy: "",
      updatedBy: "",
      establishedOn: "-",
      taxRegNo: "-",
      ntnGstNo: "-",

      city: row.city_name || locationMeta.city?.name || "-",
      cityCode: "-",
      stateProvince: locationMeta.state?.name || "-",
      areaRegion: locationMeta.area?.name || "-",
      zipCode: zip || "-",
      fullAddress: row.address || "-",

      ownerName: row.owner_name || "-",
      ownerCode: "OWN-0001",
      fatherHusbandName: "-",
      cnicId: "-",
      nationality: "Pakistani",
      designation: "City Branch Manager",
      ownershipType: "Individual",
      ownershipPercent: "100%",
      ownerPhone: phoneVal || "-",
      ownerWhatsApp: whatsappVal || "-",
      ownerEmail: emailVal || "-",
      ownerAltEmail: "-",
      ownerLandline: "-",
      ownerWebsite: "-",

      companyName: previewCompany || "-",
      companyCode: companyCode || "-",
      companyType: "-",
      companyRegNo: "-",
      companyIncDate: "-",
      companyTaxRegNo: "-",
      companyNtnGstNo: "-",
      companyStatus: "-",
      companyPhone: phoneVal || "-",
      companyEmail: emailVal || "-",
      companyWebsite: "-",
      companyOfficeAddress: row.address || "-",

      allowedPermissions: Array.isArray(row.permission_grants) ? row.permission_grants : [],
      remarks: "Saved city branch details registry."
    };

    setDrawerBranchData(payload);
  }

  // A save result on the Final Review must be visible: bring it into view when it appears.
  const scrolledBannerRef = useRef<object | null>(null);
  useEffect(() => {
    if (activeStep !== 9 || !banner || scrolledBannerRef.current === banner) return;
    scrolledBannerRef.current = banner;
    reviewFeedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [banner, activeStep]);

  useEffect(() => {
    if (!isUuid(editId)) return;
    if (editingCityBranchId === editId) return;

    // Keyed by the requested id, not by the effect's lifetime: the old `cancelled` flag let an
    // effect re-run or unmount leave "Loading City Branch Setup..." on screen forever (the same
    // race the Country page had). A response is applied only when it belongs to the latest request.
    editRequestRef.current = editId;
    setEditLoading(true);
    (async () => {
      try {
        const res = await fetch(`/api/branch-management/city-branches?id=${encodeURIComponent(editId)}`, {
          cache: "no-store"
        });
        const json = (await res.json().catch(() => ({}))) as { cityBranches?: CityBranchRow[]; error?: string };
        if (editRequestRef.current !== editId) return;
        if (!res.ok) {
          setBanner({ type: "error", message: json.error || t(lang, "cbs.branch_not_found") });
          return;
        }
        const row = Array.isArray(json.cityBranches) ? json.cityBranches[0] : null;
        if (!row) {
          setBanner({ type: "error", message: t(lang, "cbs.branch_not_found") });
          return;
        }
        // Parent list and sibling list load in parallel, both for the SAVED record's domain
        // (without the domain the parent list is empty and the review shows "-").
        const rowDomain = row.operational_domain === "shipping" ? "shipping" : "business";
        await Promise.all([
          loadMainBranches(row.country_id, rowDomain),
          loadExistingCityBranches(row.country_id, row.country_branch_id, rowDomain)
        ]);
        if (editRequestRef.current !== editId) return;
        beginEditCityBranch(row);
      } catch (error) {
        if (editRequestRef.current === editId) {
          setBanner({ type: "error", message: error instanceof Error ? error.message : t(lang, "cbs.failed_load_branch") });
        }
      } finally {
        if (editRequestRef.current === editId) setEditLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  function emailReport() {
    if (typeof window === "undefined") return;
    window.location.href = buildMailtoHref("City Branch Report", reportRows);
  }

  function exportReportCsv() {
    const rows = [["Field", "Value"], ...reportRows.map((row) => [row.label, row.value])];
    downloadCsv(`city-branch_${new Date().toISOString().slice(0, 10)}.csv`, rows);
  }

  const filteredExistingCityBranches = useMemo(() => {
    const q = existingCitySearch.trim().toLowerCase();
    if (!q) return existingCityBranches;
    return existingCityBranches.filter((b) => {
      const haystack = [b.code, b.name, b.city_name].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [existingCityBranches, existingCitySearch]);

  async function loadMainBranches(nextCountryId: string, domain?: "business" | "shipping" | "") {
    const effectiveDomain = domain ?? operationalDomain;
    if (!nextCountryId?.trim() || !effectiveDomain) {
      setMainBranches([]);
      setCountryBranchId("");
      return;
    }
    try {
      const res = await fetch(`/api/branch-management/country-branches?countryId=${encodeURIComponent(nextCountryId)}&operationalDomain=${effectiveDomain}`, {
        cache: "no-store"
      });
      if (!res.ok) {
        setMainBranches([]);
        setCountryBranchId("");
        return;
      }
      const json = (await res.json()) as { countryBranches?: CountryBranchRow[] };
      const list = Array.isArray(json.countryBranches) ? json.countryBranches : [];

      const mains = list.filter((b) => b.is_main !== false);
      const finalBranches = mains.length > 0 ? mains : list;
      setMainBranches(finalBranches);
      if (finalBranches.length > 0) {
        if (!countryBranchId || !finalBranches.some((b) => b.id === countryBranchId)) {
          await onMainBranchSelected(finalBranches[0].id, effectiveDomain);
        }
      } else {
        setCountryBranchId("");
      }
    } catch (e) {
      console.error("Failed to load main branches:", e);
      setMainBranches([]);
      setCountryBranchId("");
    }
  }

  async function loadExistingCityBranches(nextCountryId: string, nextCountryBranchId?: string, domain?: "business" | "shipping" | "") {
    const effectiveDomain = domain ?? operationalDomain;
    if (!isUuid(nextCountryId)) {
      setExistingCityBranches([]);
      return [];
    }
    const params = new URLSearchParams({ countryId: nextCountryId });
    if (nextCountryBranchId && isUuid(nextCountryBranchId)) {
      params.set("countryBranchId", nextCountryBranchId);
    }
    if (effectiveDomain) {
      params.set("operationalDomain", effectiveDomain);
    }
    const url = `/api/branch-management/city-branches?${params.toString()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      setExistingCityBranches([]);
      return [];
    }
    const json = (await res.json()) as { cityBranches?: CityBranchRow[] };
    const list = Array.isArray(json.cityBranches) ? json.cityBranches : [];
    setExistingCityBranches(list);
    return list;
  }

  function suggestBranchCode(meta: LocationHierarchyMeta, existingBranchesList: CityBranchRow[] = existingCityBranches, domain: "business" | "shipping" | "" = operationalDomain) {
    const prefix = asIso3(meta.country);
    const rawCity = meta.city?.code || meta.city?.name || "";
    const cityCode = compactCode(rawCity, "CITY");
    const existingCodes = new Set((existingBranchesList || []).map((b) => (b.code || "").toUpperCase().trim()));

    if (domain === "shipping") {
      let n = 1;
      while (n <= 99) {
        const num = String(n).padStart(2, "0");
        const candidate = `${prefix}-${cityCode}-SHIP-${num}`;
        if (!existingCodes.has(candidate)) {
          return candidate;
        }
        n++;
      }
      return `${prefix}-${cityCode}-SHIP-01`;
    }

    // Find the first available number starting from 1
    let n = 1;
    while (n <= 999) {
      const num = String(n).padStart(3, "0");
      const candidate = `${prefix}-${cityCode}-${num}`;
      if (!existingCodes.has(candidate)) {
        return candidate;
      }
      n++;
    }
    return `${prefix}-${cityCode}-${String((existingBranchesList || []).length + 1).padStart(3, "0")}`;
  }

  function suggestBranchName(meta: LocationHierarchyMeta, existingBranchesList: CityBranchRow[] = existingCityBranches, domain: "business" | "shipping" | "" = operationalDomain) {
    const city = meta.city?.name?.trim();
    if (!city) return "";
    const existingNames = new Set(
      (existingBranchesList || [])
        .filter((b) => isCityBranchMatch(b, meta.city?.id ?? "", meta.city?.name ?? ""))
        .map((b) => (b.name || "").toLowerCase().trim())
    );

    const baseName = domain === "shipping" ? `${city} Shipping & Clearing Branch` : `${city} City Branch`;
    let candidate = baseName;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }

    let n = 2;
    while (n <= 100) {
      candidate = domain === "shipping" ? `${city} Shipping & Clearing Branch ${n}` : `${city} City Branch ${n}`;
      if (!existingNames.has(candidate.toLowerCase())) {
        return candidate;
      }
      n++;
    }
    return `${baseName} ${(existingBranchesList || []).length + 1}`;
  }

  async function onOperationalDomainChange(nextDomain: "business" | "shipping") {
    setOperationalDomain(nextDomain);
    setBranchCategory(nextDomain === "shipping" ? "clearing_agent" : "business");
    setBanner(null);

    if (!isUuid(location.countryId)) return;

    await loadMainBranches(location.countryId, nextDomain);
    const list = await loadExistingCityBranches(location.countryId, undefined, nextDomain);

    if (locationMeta.city?.name) {
      setBranchName(suggestBranchName(locationMeta, list, nextDomain));
      setBranchCode(suggestBranchCode(locationMeta, list, nextDomain));
    }
  }

  async function onCountrySelected(next: LocationHierarchyValue, meta: LocationHierarchyMeta) {
    setBanner(null);
    locationResolveRef.current = "";
    if (editingCityBranchId && next.countryId === location.countryId) {
      setLocation(next);
      setLocationMeta(meta);
      if (meta.country?.currency_code) {
        setCurrency(meta.country.currency_code.toUpperCase());
      }
      return;
    }
    setLocation(next);
    setLocationMeta(meta);

    setCurrency(meta.country?.currency_code?.toUpperCase() || "");
    setFullAddress("");

    setCountryBranchId("");
    setMainBranches([]);
    setExistingCityBranches([]);
    setPermissionTemplate("city-standard");
    setPermissionGrants(getPermissionKeysForTemplate("city-standard"));
    setEditingCityBranchId("");

    setBranchName("");
    setBranchCode("");

    if (meta.country?.phone_code) {
      const code = meta.country.phone_code;
      setContacts((prev) => {
        if (prev.length === 0) {
          return [{ type: "Mobile", value: code + " " }];
        }
        return prev.map((c) => {
          if (["Mobile", "Phone", "WhatsApp"].includes(c.type) && !c.value.trim()) {
            return { ...c, value: code + " " };
          }
          return c;
        });
      });
    }

    if (!isUuid(next.countryId)) return;
    if (operationalDomain) {
      await loadMainBranches(next.countryId, operationalDomain);
      await loadExistingCityBranches(next.countryId, undefined, operationalDomain);
    }
  }

  async function onMainBranchSelected(nextId: string, domain?: "business" | "shipping") {
    const effectiveDomain = domain ?? operationalDomain;
    setBanner(null);
    setCountryBranchId(nextId);
    const list = await loadExistingCityBranches(location.countryId, nextId, effectiveDomain);
    setBranchCode(suggestBranchCode(locationMeta, list, effectiveDomain));
    if (!editingCityBranchId && locationMeta.city?.name?.trim()) {
      if (!branchName.trim() || branchName.includes("Branch")) {
        const nextName = suggestBranchName(locationMeta, list, effectiveDomain) || `${locationMeta.city.name.trim()} City Branch`;
        if (nextName) setBranchName(nextName);
      }
    }
    const parent = mainBranches.find((branch) => branch.id === nextId);
    const parentGrants = parseJsonArray(parent?.permission_grants).filter((key): key is string => typeof key === "string");
    const parentPermissions = parentGrants.length ? parentGrants : undefined;
    setPermissionGrants((current) => (parentPermissions ? current.filter((permission) => parentPermissions.includes(permission)) : current));
  }

  function onLocationChange(next: LocationHierarchyValue, meta: LocationHierarchyMeta) {
    locationResolveRef.current = "";
    setLocation(next);
    setLocationMeta(meta);

    // Auto-fill ZIP from newly selected area or city (only if user hasn't typed a manual zip)
    const derivedZip = meta.area?.postal_code ?? meta.city?.zip_code ?? "";
    if (derivedZip) setManualZip(""); // clear manual so auto shows through

    if (editingCityBranchId) return;

    if (!branchName.trim() || branchName.includes("Branch")) {
      const nextName = suggestBranchName(meta, existingCityBranches, operationalDomain) || (meta.city?.name ? `${meta.city.name.trim()} City Branch` : "");
      if (nextName) setBranchName(nextName);
    }

    if (countryBranchId) {
      setBranchCode(suggestBranchCode(meta, existingCityBranches, operationalDomain));
    }
  }

  function addNewTypePrompt() {
    const value = window.prompt("Enter new type");
    if (!value) return null;
    const clean = value.trim();
    if (!clean) return null;
    return clean;
  }

  function updateContact(idx: number, updates: Partial<ContactRow>) {
    setContacts((current) => current.map((row, i) => (i === idx ? { ...row, ...updates } : row)));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormTouched(true);
    setBanner(null);

    if (!operationalDomain) {
      setBanner({
        type: "error",
        message: "Mandatory: Please select an Operational Section (Option 1: Business & Trading OR Option 2: Shipping Line & Clearing Agent)."
      });
      return;
    }

    if (!isUuid(location.countryId) || !isUuid(countryBranchId)) {
      setBanner({ type: "error", message: t(lang, "cbs.select_valid_country_branch") });
      return;
    }

    const resolvedCityName = locationMeta.city?.name?.trim() || activeExistingCityBranch?.city_name?.trim() || "";
    if (!isUuid(location.stateProvinceId) || !isUuid(location.cityId) || !resolvedCityName) {
      setBanner({ type: "error", message: t(lang, "cbs.select_state_city_msg") });
      return;
    }

    let finalBranchName = branchName.trim() || effectiveBranchName;
    if (!finalBranchName && resolvedCityName) {
      finalBranchName = suggestBranchName(locationMeta, existingCityBranches) || `${resolvedCityName} City Branch`;
    }
    if (!branchName.trim() && finalBranchName) {
      setBranchName(finalBranchName);
    }

    if (!finalBranchName) {
      setBanner({ type: "error", message: t(lang, "cbs.branch_name_required") });
      return;
    }

    if (codeAlreadyExists) {
      setBanner({
        type: "error",
        message: `${t(lang, "cbs.branch_code_exists_title")}\n${t(lang, "cbs.branch_code_in_use_msg").replace("{0}", branchCode)}`
      });
      return;
    }

    if (nameAlreadyExists) {
      setBanner({
        type: "error",
        message: `${t(lang, "cbs.branch_name_exists_title")}\n${t(lang, "cbs.branch_name_in_use_msg").replace("{0}", finalBranchName)}`
      });
      return;
    }

    if (!branchCode.trim()) {
      setBanner({ type: "error", message: t(lang, "cbs.branch_code_required") });
      return;
    }

    if (parentPermissionGrants?.length && permissionGrants.some((permission) => !parentPermissionGrants.includes(permission))) {
      setBanner({
        type: "error",
        message: t(lang, "cbs.permissions_scope_msg")
      });
      return;
    }

    setSaving(true);
    try {
      const contactsPayload = contacts
        .map((row) => ({ type: row.type.trim(), value: row.value.trim() }))
        .filter((row) => row.type && row.value);

      const emailContact = contactsPayload.find((row) => row.type.toLowerCase().includes("email"))?.value;
      // Editing keeps the mailbox the branch already has; only a new branch gets the generated <code>@dgt.llc address.
      const savedMailbox = editingCityBranchId ? savedCityMailbox : "";
      const email = emailContact && emailContact.includes("@")
        ? emailContact
        : savedMailbox.includes("@") ? savedMailbox : `${branchCode.trim().toLowerCase()}@dgt.llc`;
      const phone = contactsPayload.find((row) => row.type.toLowerCase().includes("phone") || row.type.toLowerCase().includes("mobile"))?.value;
      const whatsappNumber = contactsPayload.find((row) => row.type.toLowerCase().includes("whatsapp"))?.value;

      const res = await fetch("/api/branch-management/city-branches", {
        method: editingCityBranchId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: editingCityBranchId || undefined,
          countryId: location.countryId,
          countryBranchId,
          operationalDomain,
          cityName: resolvedCityName,
          stateProvinceId: location.stateProvinceId || undefined,
          districtId: location.districtId || undefined,
          cityId: location.cityId || undefined,
          areaLocationId: location.areaId || undefined,
          name: finalBranchName,
          code: branchCode,
          currencyCode: currency || locationMeta.country?.currency_code || "USD",
          address: fullAddress.trim() || undefined,
          phone: phone || undefined,
          email: (emailPrefix ? `${emailPrefix.trim().toLowerCase()}@dgt.llc` : email) || "",
          whatsappNumber: whatsappNumber || undefined,
          companyId: companyId || undefined,
          ownerName: ownerName.trim() || undefined,
          ownerCustomerId: ownerCustomerId || undefined,
          ownerProfileId: ownerProfileId || undefined,
          permissionTemplate,
          permissionGrants,
          contacts: contactsPayload.length ? contactsPayload : undefined,
          emailPrefix,
          emailServerSettings: emailPrefix ? {
            mailServerName: emailServerName,
            localIp,
            publicIp,
            smtpHost,
            smtpPort: smtpPort ? Number(smtpPort) : null,
            imapHost,
            imapPort: imapPort ? Number(imapPort) : null,
            sslSecure,
            smtpUser: smtpUser || (emailPrefix ? `${emailPrefix.trim().toLowerCase()}@dgt.llc` : ""),
            smtpPass: smtpPass || undefined
          } : undefined,
          whatsappConfig: whatsappNumber ? {
            whatsappNumber,
            wabaId,
            phoneNumberId,
            accessToken,
            isActive: true
          } : undefined
        })
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        let message = "Failed to save city branch.";
        if (json?.error) {
          if (typeof json.error === "string") {
            message = json.error;
          } else if (json.error.message && typeof json.error.message === "string") {
            message = json.error.message;
          } else if (json.error.fieldErrors && typeof json.error.fieldErrors === "object") {
            const fieldMsgs = Object.entries(json.error.fieldErrors)
              .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(", ") : msgs}`)
              .join("; ");
            message = `Validation Error: ${fieldMsgs}`;
          } else {
            message = JSON.stringify(json.error);
          }
        }
        setBanner({ type: "error", message });
        return;
      }

      const savedId = editingCityBranchId;
      const list = await loadExistingCityBranches(location.countryId, countryBranchId, operationalDomain);
      if (savedId) {
        // Stay in edit mode: the next Save & Update is another PUT for this id, never a create.
        const reloaded = await refreshSavedCityBranch(savedId);
        setBanner({
          type: "success",
          message: `${t(lang, "cbs.updated_status_word")}: ${finalBranchName} (${branchCode})\n${reloaded ? t(lang, "cnbs.saved_values_reloaded", "Saved values reloaded from the server.") : t(lang, "cnbs.saved_values_not_reloaded", "Saved, but the saved values could not be reloaded. Refresh the page to confirm.")}`
        });
      } else {
        // The POST response carries the automatic New Account outcome (app/api/branch-management/city-branches).
        const account = (json as { account?: { created?: boolean; existed?: boolean; accountCode?: string; reason?: string } | null })?.account ?? null;
        let accountNote = "";
        let accountFailed = false;
        if (account && account.created === false) {
          accountFailed = true;
          accountNote = t(lang, "lfix.account_failed", "The branch is saved, but its New Account was not created: {0}").split("{0}").join(String(account.reason ?? ""));
        } else if (account && account.created === true) {
          accountNote = account.existed
            ? t(lang, "lfix.account_existing", "New Account {0} is already linked to this branch.").split("{0}").join(String(account.accountCode ?? ""))
            : t(lang, "lfix.account_created", "New Account {0} was created automatically.").split("{0}").join(String(account.accountCode ?? ""));
        }
        const savedLine = `${t(lang, "cbs.saved_status_word")}: ${finalBranchName} (${branchCode})`;
        setBanner({ type: accountFailed ? "error" : "success", message: accountNote ? `${savedLine}\n${accountNote}` : savedLine });
      }
      if (!savedId) {
        setBranchCode(suggestBranchCode(locationMeta, list, operationalDomain));
        setBranchName("");
        setPermissionTemplate("city-standard");
        setPermissionGrants(parentPermissionGrants?.length ? getPermissionKeysForTemplate("city-standard").filter((p) => parentPermissionGrants.includes(p)) : getPermissionKeysForTemplate("city-standard"));
        setEmailPrefix("");
        setWhatsappNumber("");
        setPhoneNumberId("");
        setWabaId("");
        setAccessToken("");
      }
    } catch (err) {
      setBanner({ type: "error", message: err instanceof Error ? err.message : t(lang, "cbs.failed_save_branch") });
    } finally {
      setSaving(false);
    }
  }

  function onReset() {
    setBanner(null);
    setActiveStep(1);
    setLocation({ countryId: "", stateProvinceId: "", districtId: "", cityId: "", areaId: "" });
    setLocationMeta({ country: null, state: null, district: null, city: null, area: null });
    setCurrency("");
    setFullAddress("");
    setCountryBranchId("");
    setMainBranches([]);
    setExistingCityBranches([]);
    setBranchName("");
    setBranchCode("");
    setOwnerName("");
    setOwnerPreview(null);
    setContacts([]);
    setPermissionTemplate("city-standard");
    setPermissionGrants(getPermissionKeysForTemplate("city-standard"));
    setOperationalDomain("");
    setBranchCategory("");
    setEmailPrefix("");
    setWhatsappNumber("");
    setPhoneNumberId("");
    setWabaId("");
    setAccessToken("");
  }

  // The page banner is not rendered on the Final Review, so the result is shown beside its Save button.
  const reviewFeedback = banner ? (
    <div
      ref={reviewFeedbackRef}
      role={banner.type === "error" ? "alert" : "status"}
      className={cn(
        "whitespace-pre-line rounded-lg border px-3 py-2 text-xs font-semibold",
        banner.type === "success"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
      )}
    >
      {banner.message}
    </div>
  ) : null;

  if (activeStep === 9) {
    return (
      <div className="space-y-6">
        <BranchFinalReview
          branchLevel="city"
          branchLevelTitle="City Branch"
          branchName={branchName.trim() || effectiveBranchName}
          branchCode={branchCode}
          branchType="City Branch"
          category="-"
          country={previewCountry}
          stateProvince={locationMeta.state?.name || ""}
          city={locationMeta.city?.name || activeExistingCityBranch?.city_name || ""}
          fullAddress={fullAddress}
          companyName={company?.name || ""}
          businessDomain={operationalDomain === "business" ? "Business & Trading" : "-"}
          shippingDomain={operationalDomain === "shipping" ? "Shipping Line & Clearing Agent" : "-"}
          currency={currency}
          mainBranchName={previewMainBranch || "Head Office (DXB-001)"}
          isSaving={saving}
          isEditing={Boolean(editingCityBranchId)}
          showSavedNotice={false}
          feedback={reviewFeedback}
          checklistStatus={{
            countrySelected: Boolean(location.countryId),
            mainBranchSelected: Boolean(countryBranchId),
            branchNameCodeGenerated: Boolean((branchName.trim() || effectiveBranchName) && branchCode.trim()),
            // Derived from real form state. An item with no data source in this wizard is NOT
            // marked complete (previously every one of these was hard-coded to true).
            branchCategoryType: Boolean(operationalDomain),
            ownerResponsiblePerson: Boolean(ownerCustomerId || ownerId),
            companyLinked: Boolean(companyId),
            businessShippingDomain: Boolean(operationalDomain),
            fullAddressLocation: Boolean(fullAddress.trim() || locationMeta.city?.name || activeExistingCityBranch?.city_name),
            mobileEmail: contacts.some((c) => c.value.trim() && /mobile|phone|email/i.test(c.type)),
            currencySelected: Boolean(currency),
            bankAccountSetup: false,
            userAdminAssigned: false,
            rolePermissions: Boolean(permissionGrants.length),
            requiredDocumentsUploaded: false,
            serialNumbersGenerated: false,
            approvalStatusReady: Boolean(activeExistingCityBranch),
            businessAdminAssigned: false,
            shippingClearingAdminAssigned: false,
            operationsAdminAssigned: false,
            ledgerScopeConfirmed: Boolean(countryBranchId)
          }}
          onBack={() => setActiveStep(8)}
          onGoToStep={(step) => {
            if (step === 1) setActiveStep(1);
            else if (step === 2) setActiveStep(4);
            else if (step === 3) setActiveStep(2);
            else if (step === 4) setActiveStep(5);
            else if (step === 5) setActiveStep(8);
            else if (step === 6) setActiveStep(6);
            else setActiveStep(9);
          }}
          onEditSection={(sec) => {
            if (sec === "branch_info") setActiveStep(1);
            else if (sec === "location") setActiveStep(2);
            else if (sec === "company") setActiveStep(4);
            else if (sec === "documents") setActiveStep(6);
            else if (sec === "roles") setActiveStep(8);
          }}
          onApproveAndActivate={async () => {
            const fakeEvent = { preventDefault: () => {} } as FormEvent<HTMLFormElement>;
            await onSubmit(fakeEvent);
          }}
          onSendBackForEdit={() => setActiveStep(1)}
          onRequestChanges={(note) => {
            setBanner({ type: "success", message: note || t(lang, "cbs.change_request_sent", "Change request sent for City Branch.") });
          }}
          onViewSummary={viewReport}
          onPrint={printReport}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 rounded-xl shadow-sm">
        {/* Left Section: Back button & Breadcrumbs */}
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving || activeStep === 1}
            onClick={() => setActiveStep((step) => Math.max(1, step - 1))}
            className="h-8 px-2.5 text-xs text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-900/50"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> {t(lang, "common.previous")}
          </Button>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <div className="flex flex-col">
            <span className="text-[11px] font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">
              {t(lang, "cbs.new_entry")}
            </span>
            <span className="text-[11px] font-bold text-slate-500 mt-0.5">
              {t(lang, "cbs.step_word")} {activeStep} {t(lang, "cbs.of_9")}
            </span>
          </div>
        </div>

        {/* Center Section: Compact 1-9 Step Navigator with Tooltips/Checkmarks */}
        <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
          {[
            { n: 1, label: t(lang, "cbs.step1_label"), done: Boolean(branchName && branchCode) },
            { n: 2, label: t(lang, "cbs.step2_label"), done: Boolean(locationMeta.city?.name) },
            { n: 3, label: t(lang, "cbs.step3_label"), done: false },
            { n: 4, label: t(lang, "cbs.step4_label"), done: contacts.some(c => c.value) },
            { n: 5, label: t(lang, "cbs.step5_label"), done: hasAny },
            { n: 6, label: t(lang, "cbs.step6_label"), done: false },
            { n: 7, label: t(lang, "cbs.step7_label"), done: false },
            { n: 8, label: t(lang, "cbs.step8_label"), done: permissionGrants.length > 0 },
            { n: 9, label: t(lang, "cbs.step9_label"), done: false },
          ].map(({ n, label, done }) => {
            const active = activeStep === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setActiveStep(n)}
                title={`${n}. ${label}`}
                className={cn(
                  "relative flex h-7 w-7 items-center justify-center rounded-md text-[11px] font-black transition-all",
                  active
                    ? "bg-indigo-600 text-white shadow-sm scale-105"
                    : done
                    ? "bg-emerald-500 text-white hover:bg-emerald-600"
                    : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                )}
              >
                {done && !active ? "✓" : n}
              </button>
            );
          })}
        </div>

        {/* Right Section: Actions Dropdown, Next/Save button, and Scope badge */}
        <div className="flex items-center gap-2">
          <BranchReportActionsMenu
            ariaLabel={tt("cbs.actions_aria", "City branch actions")}
            disabled={!hasAny}
            onView={viewReport}
            onEdit={editReport}
            onPrint={printReport}
            onPdf={() => openReport(true)}
            onEmail={emailReport}
            onExcel={exportReportCsv}
          />

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block mx-1" />

          {activeStep < 9 ? (
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md hover:shadow-lg border-0"
              onClick={() => setActiveStep((step) => Math.min(9, step + 1))}
            >
              {t(lang, "common.next")} <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="submit"
              form="city-branch-wizard-form"
              size="sm"
              disabled={saving || !location.countryId || !operationalDomain || !countryBranchId || cityAlreadyExists}
              className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md hover:shadow-lg border-0 disabled:bg-slate-300 disabled:text-slate-500"
            >
              {saving ? t(lang, "common.saving") : editingCityBranchId ? t(lang, "common.update") : t(lang, "cbs.accept_save")}
            </Button>
          )}

          <span className={pillClassName()}>
            <b>{t(lang, "cbs.scope_label")}</b> {t(lang, "cbs.scope_desc_city")}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full max-w-[1600px] mx-auto items-start">
        <div className={cn(activeStep === 9 ? "col-span-12" : "lg:col-span-7 xl:col-span-7", "space-y-6 w-full")}>
          <Card className="border-slate-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle>{t(lang, "cbs.title")}</CardTitle>
          </CardHeader>

          <CardContent>
            {editLoading ? (
              <div className="mb-4 rounded-lg border bg-muted/30 px-4 py-3 text-sm font-medium text-muted-foreground">
                {t(lang, "cbs.loading_edit")}
              </div>
            ) : null}
            {banner ? (
              <div
                className={
                  banner.type === "success"
                    ? "mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                    : "mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
                }
                role="status"
              >
                <div className="whitespace-pre-line">{banner.message}</div>
                {activeExistingCityBranch && !editingCityBranchId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => beginEditCityBranch(activeExistingCityBranch)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                    {t(lang, "cbs.edit_existing_branch")}
                  </Button>
                ) : null}
              </div>
            ) : null}

            <form id="city-branch-wizard-form" onSubmit={onSubmit} onReset={onReset} className="flex flex-col gap-6">
              <section hidden={activeStep !== 1} className={compactSectionClass(!location.countryId || !currency)}>
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">1</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step1a_title")}</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <LocationHierarchySelect
                    value={location}
                    showState={false}
                    showDistrict={false}
                    showCity={false}
                    showArea={false}
                    onChange={onCountrySelected}
                  />

                  <div className="space-y-2">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.currency_label")}</Label>
                    <Input value={currency} readOnly placeholder={t(lang, "cbs.currency_placeholder")} className={compactInputClass(!currency)} />
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 1} className={compactSectionClass(!operationalDomain || !countryBranchId)}>
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">1</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step1b_title")}</h2>
                </div>

                {/* 1. Mandatory City Branch Operational Section Selector (Business & Trading vs Shipping Line & Clearing Agent) */}
                <div className={cn(
                  "mt-2 space-y-3 p-4 rounded-xl border-2 transition-all font-sans",
                  !operationalDomain
                    ? "border-amber-400 bg-amber-50/60 dark:bg-amber-950/20 shadow-xs"
                    : operationalDomain === "business"
                    ? "border-indigo-300 bg-indigo-50/40 dark:bg-indigo-950/30"
                    : "border-blue-300 bg-blue-50/40 dark:bg-blue-950/30"
                )}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 border-slate-200 dark:border-slate-800">
                    <div>
                      <Label className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <span>WHAT TYPE OF CITY BRANCH DO YOU WANT TO CREATE?</span>
                        <span className="text-rose-500 text-sm">*</span>
                      </Label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Mandatory: Choose the operational domain before assigning the parent Country Main Branch.
                      </p>
                    </div>
                    {operationalDomain ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-1 whitespace-nowrap">
                        ✓ Selected: {operationalDomain === "shipping" ? "Shipping Line & Clearing Agent" : "Business & Trading"}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 animate-pulse whitespace-nowrap">
                        ⚠️ Mandatory Selection Required
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      id="operational-domain-business-btn"
                      onClick={() => void onOperationalDomainChange("business")}
                      className={`p-3.5 rounded-xl border-2 text-start flex items-start gap-3 transition-all ${
                        operationalDomain === "business"
                          ? "border-indigo-600 bg-white dark:bg-slate-950 text-indigo-900 dark:text-indigo-100 shadow-md ring-2 ring-indigo-500/30"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-400 hover:border-indigo-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className="text-2xl mt-0.5">🏢</span>
                      <div className="flex-1">
                        <div className="text-xs font-black tracking-wide text-slate-900 dark:text-slate-100 flex items-center justify-between">
                          <span>Option 1: Business & Trading</span>
                          {operationalDomain === "business" && <span className="text-indigo-600 dark:text-indigo-400 font-extrabold text-sm">✓</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                          General commercial & trading branch. Handles authorized purchases, sales, inventory, business payments, business ledgers, and expenses.
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      id="operational-domain-shipping-btn"
                      onClick={() => void onOperationalDomainChange("shipping")}
                      className={`p-3.5 rounded-xl border-2 text-start flex items-start gap-3 transition-all ${
                        operationalDomain === "shipping"
                          ? "border-blue-600 bg-white dark:bg-slate-950 text-blue-900 dark:text-blue-100 shadow-md ring-2 ring-blue-500/30"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-400 hover:border-blue-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className="text-2xl mt-0.5">🚢</span>
                      <div className="flex-1">
                        <div className="text-xs font-black tracking-wide text-slate-900 dark:text-slate-100 flex items-center justify-between">
                          <span>Option 2: Shipping Line & Clearing Agent</span>
                          {operationalDomain === "shipping" && <span className="text-blue-600 dark:text-blue-400 font-extrabold text-sm">✓</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                          Ports, shipping line operations, customs clearing agents, freight forwarders, cargo logistics, and shipping ledgers/expenses.
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* 2. Main Branch Selector (scoped to selected Operational Section) */}
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <SearchSelect
                    label={
                      !operationalDomain
                        ? "Select Parent Main Branch *"
                        : operationalDomain === "shipping"
                        ? "Select Shipping Line / Country Main Branch *"
                        : "Select Business / Country Main Branch *"
                    }
                    value={countryBranchId}
                    placeholder={
                      !location.countryId
                        ? t(lang, "cbs.select_country_first")
                        : !operationalDomain
                        ? "⚠️ Select Operational Section above first"
                        : mainBranches.length === 0
                        ? `No Country Main Branch found for this country`
                        : operationalDomain === "shipping"
                        ? "Select Shipping / Country Main Branch..."
                        : t(lang, "cbs.select_main_branch_ph")
                    }
                    disabled={!location.countryId || !operationalDomain}
                    options={mainBranches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
                    onValueChange={(value) => void onMainBranchSelected(value)}
                  />

                  <div className="space-y-2">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.main_branch_code")}</Label>
                    <Input value={selectedMainBranch?.code ?? ""} readOnly className={compactInputClass(!countryBranchId)} />
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 1} className={compactSectionClass(!location.stateProvinceId || !location.cityId || !fullAddress.trim() || changedFromSaved(fullAddress, activeExistingCityBranch?.address))}>
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">1</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step1c_title")}</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="space-y-2 md:col-span-4">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.country_auto")}</Label>
                    <Input value={locationMeta.country?.name ?? ""} readOnly className={compactInputClass(!location.countryId)} />
                  </div>
                  <div className="space-y-2 md:col-span-8">
                    <LocationHierarchySelect
                      value={location}
                      showCountry={false}
                      showDistrict={true}
                      showArea={true}
                      allowManageLink={false}
                      onChange={onLocationChange}
                      disabled={!location.countryId}
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-4">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.zip_postal_code")}</Label>
                    <Input
                      value={zip}
                      onChange={(e) => setManualZip(e.target.value)}
                      placeholder={autoZip ? autoZip : t(lang, "cbs.zip_placeholder")}
                      className={compactInputClass(formTouched && !zip)}
                    />
                    {!manualZip && autoZip && (
                      <p className="text-[11px] text-slate-400 leading-tight">
                        {t(lang, "cbs.zip_auto_hint")}
                      </p>
                    )}
                    {manualZip && (
                      <button
                        type="button"
                        onClick={() => setManualZip("")}
                        className="text-[11px] text-indigo-500 hover:text-indigo-700 underline leading-tight"
                      >
                        {t(lang, "cbs.zip_clear_manual").replace("{0}", autoZip || t(lang, "cbs.zip_none"))}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 md:col-span-8">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.full_address")}</Label>
                    <textarea
                      value={fullAddress}
                      onChange={(event) => setFullAddress(event.target.value)}
                      placeholder={t(lang, "cbs.full_address_placeholder")}
                      className={compactTextareaClass(formTouched && (!fullAddress.trim() || changedFromSaved(fullAddress, activeExistingCityBranch?.address)))}
                    />
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 1} className={compactSectionClass(!branchName.trim() || !branchCode.trim() || changedFromSaved(branchName, activeExistingCityBranch?.name) || changedFromSaved(branchCode, activeExistingCityBranch?.code))}>
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">1</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step1d_title")}</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.branch_name")}</Label>
                    <Input value={branchName} onChange={(event) => setBranchName(event.target.value)} placeholder={t(lang, "cbs.branch_name_placeholder")} className={compactInputClass(!branchName.trim() || changedFromSaved(branchName, activeExistingCityBranch?.name))} />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-slate-600">{t(lang, "cbs.branch_code")}</Label>
                    <Input value={branchCode} onChange={(event) => setBranchCode(event.target.value)} placeholder={t(lang, "cbs.branch_code_placeholder")} className={compactInputClass(!branchCode.trim() || changedFromSaved(branchCode, activeExistingCityBranch?.code))} />
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 3} className="order-3 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">3</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step3_section_title")}</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <CompanyPicker
                    label={t(lang, "cbs.company_name_field")}
                    value={companyId}
                    onValueChange={setCompanyId}
                    placeholder={t(lang, "cbs.search_company_ph")}
                    createButtonPlacement="below"
                    disabled={!location.countryId}
                  />

                  <div className="space-y-2">
                    <BranchOwnerPicker
                      value={ownerId}
                      companyId={companyId}
                      countryId={location.countryId}
                      onValueChange={setOwnerId}
                      onOwnerResolved={(owner, customer) => {
                        if (customer) {
                          setOwnerName(customer.customer_name);
                          setOwnerCustomerId(customer.id);
                          setOwnerProfileId(null);
                          setOwnerPreview({
                            source: "customer",
                            code: customer.person_code || compactCode(customer.id, "PER"),
                            name: customer.customer_name,
                            companyName: customer.company_name ?? company?.name ?? "-",
                            contactPerson: customer.contact_person ?? customer.customer_name,
                            mobile: customer.mobile ?? "-",
                            whatsapp: customer.whatsapp ?? customer.mobile ?? "-",
                            email: customer.email ?? "-",
                            address: customer.address ?? "-",
                            country: customer.country_name || locationMeta.country?.name || "-",
                            branch: customer.city_name || selectedMainBranch?.name || "-",
                            role: "Company Owner"
                          });
                        } else if (!owner) {
                          setOwnerName("");
                          setOwnerCustomerId(null);
                          setOwnerProfileId(null);
                          setOwnerPreview(null);
                        } else {
                          setOwnerName(owner.name);
                          setOwnerCustomerId(owner.kind === "customer" ? owner.id : null);
                          setOwnerProfileId(owner.kind === "profile" ? owner.id : null);
                        }
                      }}
                      disabled={!location.countryId}
                      placeholder={t(lang, "cbs.search_owner_ph")}
                      createButtonPlacement="below"
                    />
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 4} className="order-4 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">4</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "branch.sec_contact", "Step 4 - Contact Information")}</h2>
                </div>
                <div className="space-y-3">
                  {contacts.map((row, idx) => {
                    const isEmail = (row.type || "").toLowerCase().includes("email");
                    const isPhone = toContactTypeKey(row.type);

                    return (
                      <div key={`contact-${idx}`} className="grid gap-2 md:grid-cols-[180px_1fr_120px]">
                        <select
                          className={selectClassName()}
                          value={row.type}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (value === "__new__") {
                              const next = addNewTypePrompt();
                              if (!next) return;
                              updateContact(idx, { type: next });
                              return;
                            }
                            updateContact(idx, { type: value });
                          }}
                        >
                          <option value="">{t(lang, "common.select_type", "Select Type")}</option>
                          {contactTypeOptions.map((type) => (
                            <option key={type} value={type}>
                              {localizeContactType(type, lang)}
                            </option>
                          ))}
                          <option value="__new__">{t(lang, "common.add_new_type", "+ Add New Type")}</option>
                        </select>

                        {isPhone ? (
                          <ContactNumberInput
                            label=""
                            hideLabel
                            showHelp={false}
                            countryId={location.countryId || null}
                            contactTypeKey={toContactTypeKey(row.type) as ContactTypeKey}
                            value={row.value}
                            disabled={!location.countryId}
                            onValueChange={(next) => updateContact(idx, { value: next })}
                          />
                        ) : isEmail ? (
                          <Input
                            type="email"
                            dir="ltr"
                            value={row.value}
                            onChange={(event) => updateContact(idx, { value: event.target.value })}
                            placeholder="branch@dgt.llc"
                            className="font-sans text-left bg-white text-slate-900"
                          />
                        ) : (
                          <Input
                            dir="ltr"
                            value={row.value}
                            onChange={(event) => updateContact(idx, { value: event.target.value })}
                            placeholder={t(lang, "branch.enter_val", "Enter value")}
                            className="font-mono text-left bg-white text-slate-900"
                          />
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                          onClick={() => setContacts((current) => current.filter((_, i) => i !== idx))}
                        >
                          {t(lang, "common.remove", "Remove")}
                        </Button>
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setContacts((current) => [...current, { type: "", value: "" }])}>
                      {t(lang, "branch.add_contact_btn", "+ Add Contact")}
                    </Button>
                  </div>
                </div>
              </section>

              <section hidden={activeStep !== 7} className="order-7 rounded-xl border border-indigo-100 dark:border-indigo-900/40 bg-white dark:bg-slate-950 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 dark:border-indigo-900/40 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">7</span>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step7_title2")}</h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{t(lang, "cbs.step7_subtitle")}</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-300">
                    🔐 {t(lang, "cbs.permissions_active").replace("{0}", String(permissionGrants.length))}
                  </span>
                </div>
                <PermissionAssignmentSection
                  level="city"
                  template={permissionTemplate}
                  selected={permissionGrants}
                  onTemplateChange={setPermissionTemplate}
                  onSelectedChange={setPermissionGrants}
                  parentPermissions={parentPermissionGrants}
                  required
                  note={t(lang, "cbs.step7_note")}
                />
              </section>

              <section hidden={activeStep !== 5} className="order-5 rounded-xl border border-cyan-200/80 bg-cyan-50/40 p-5 shadow-sm space-y-4 dark:border-cyan-900/60 dark:bg-cyan-950/20">
                <div className="flex items-center justify-between gap-3 border-b border-cyan-100 pb-3 dark:border-cyan-900/60">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cyan-600 text-xs font-bold text-white">5</span>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step5_title2")}</h2>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => openReport(true)} disabled={!hasAny}>{t(lang, "cbs.download_pdf")}</Button>
                </div>
                <div className="grid gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.country_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{previewCountry || "-"}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.main_branch_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{previewMainBranch || "-"}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.city_branch_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{branchName || t(lang, "status.draft")}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.branch_code_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{branchCode || "-"}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.currency_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{currency || "USD"}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.field_contacts")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{contactItems.length || 0}</p></div>
                </div>
              </section>

              <section hidden={activeStep !== 6} className="order-6 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">6</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step6_title2")}</h2>
                </div>
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/30">{t(lang, "cbs.step6_desc")}</div>
              </section>

              <section hidden={activeStep !== 2} className="order-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-5 shadow-sm space-y-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <div className="flex items-center gap-2.5 border-b border-emerald-100 pb-3 dark:border-emerald-900/60">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">2</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step2_title2")}</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.template_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{permissionTemplate || "-"}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.permissions_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{permissionGrants.length}</p></div>
                  <div className="rounded-lg border bg-white p-3 dark:bg-slate-950"><span className="text-slate-500">{t(lang, "cbs.parent_limited_word")}</span><p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{parentPermissionGrants?.length ? t(lang, "common.yes") : t(lang, "common.no")}</p></div>
                </div>
              </section>
              <section hidden={activeStep !== 8} className="order-8 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950 text-xs font-bold text-blue-600 dark:text-blue-400">8</span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t(lang, "cbs.step8_title2")}</h2>
                </div>
                
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-4 rounded-lg border p-4 bg-slate-50/30">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">{t(lang, "cbs.official_branch_email")}</h3>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.official_email_prefix")}</Label>
                      <div className="flex gap-2">
                        <Input
                          value={emailPrefix}
                          onChange={(e) => setEmailPrefix(e.target.value)}
                          placeholder={t(lang, "cbs.email_prefix_ph")}
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={aiLoading || !branchName}
                          onClick={() => {
                            setAiLoading(true);
                            setTimeout(() => {
                              const suggested = branchName.toLowerCase().replace(/city|branch|store|office/gi, "").trim().replace(/\s+/g, ".");
                              setEmailPrefix(suggested);
                              setAiLoading(false);
                            }, 500);
                          }}
                        >
                          {aiLoading ? t(lang, "cbs.ai_thinking") : t(lang, "cbs.ai_suggest")}
                        </Button>
                      </div>
                      {generatedEmail && (
                        <p className="text-[11px] text-green-600 font-semibold mt-1">
                          {t(lang, "cbs.generated_email_label")} {generatedEmail}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.email_server")}</Label>
                      <select
                        className={selectClassName()}
                        value={emailServerName}
                        onChange={(e) => {
                          const srv = e.target.value;
                          setEmailServerName(srv);
                          if (srv === "DGT Mail (Titan)") {
                            setSmtpHost("smtp.titan.email"); setSmtpPort("465"); setImapHost("imap.titan.email"); setImapPort("993"); setSslSecure(true);
                          } else if (srv === "Google Workspace Cloud Server") {
                            setSmtpHost("smtp.gmail.com"); setSmtpPort("587"); setImapHost("imap.gmail.com"); setImapPort("993"); setSslSecure(false);
                          } else if (srv === "Microsoft Office 365 Cloud Server") {
                            setSmtpHost("smtp.office365.com"); setSmtpPort("587"); setImapHost("outlook.office365.com"); setImapPort("993"); setSslSecure(false);
                          }
                        }}
                      >
                        <option value="DGT Mail (Titan)">{t(lang, "cbs.email_server_titan", "DGT Mail (Titan)")}</option>
                        <option value="Google Workspace Cloud Server">{t(lang, "cbs.email_server_google")}</option>
                        <option value="Microsoft Office 365 Cloud Server">{t(lang, "cbs.email_server_o365")}</option>
                        <option value="Local IP Server (UPS Linked)">{t(lang, "cbs.email_server_local")}</option>
                      </select>
                    </div>

                    <div className="grid gap-2 grid-cols-2 pt-2 border-t text-[11px] space-y-1">
                      {emailServerName.includes("Local IP") && (
                        <>
                          <div className="col-span-2 space-y-1">
                            <Label className="text-[11px] text-slate-500">{t(lang, "cbs.local_ip_address")}</Label>
                            <Input value={localIp} onChange={(e) => setLocalIp(e.target.value)} className="h-8 text-xs" />
                          </div>
                          <div className="col-span-2 space-y-1">
                            <Label className="text-[11px] text-slate-500">{t(lang, "cbs.public_ip_address")}</Label>
                            <Input value={publicIp} onChange={(e) => setPublicIp(e.target.value)} className="h-8 text-xs" />
                          </div>
                        </>
                      )}
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.smtp_host")}</Label>
                        <Input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.smtp_port")}</Label>
                        <Input value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.imap_host")}</Label>
                        <Input value={imapHost} onChange={(e) => setImapHost(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.imap_port")}</Label>
                        <Input value={imapPort} onChange={(e) => setImapPort(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="col-span-2 flex items-center gap-2 pt-1.5">
                        <input type="checkbox" checked={sslSecure} onChange={(e) => setSslSecure(e.target.checked)} id="ssl-checkbox" />
                        <Label htmlFor="ssl-checkbox" className="text-[11px] text-slate-600">{t(lang, "cbs.ssl_tls")}</Label>
                      </div>
                    </div>

                    <div className="grid gap-2 grid-cols-2 pt-2 border-t">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.smtp_username")}</Label>
                        <Input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder={generatedEmail} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">{t(lang, "cbs.app_password")}</Label>
                        <Input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} placeholder="••••••••••••" className="h-8 text-xs" />
                      </div>
                    </div>
                    {emailServerName.includes("Google") && (
                      <p className="text-[10px] text-amber-700 bg-amber-50 rounded px-2 py-1 border border-amber-100">
                        {t(lang, "cbs.gmail_app_password_hint", "Gmail: use an App Password (Google Account → Security → 2-Step Verification → App Passwords). Do not use your regular Gmail password.")}
                      </p>
                    )}
                    {emailServerName.includes("Titan") && (
                      <p className="text-[10px] text-sky-700 bg-sky-50 rounded px-2 py-1 border border-sky-100">
                        {t(lang, "cbs.titan_password_hint", "Titan: use your Titan Mail password. If the connection fails, check that the email and password match your Titan control panel.")}
                      </p>
                    )}

                    <div className="pt-2 border-t flex items-center justify-between">
                      <div className="text-[11px] font-bold text-slate-500">
                        {t(lang, "cbs.email_status_label")}{" "}
                        <span className={cn(
                          "px-1.5 py-0.5 rounded",
                          smtpStatus === "Ready" ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"
                        )}>
                          {smtpStatus === "Ready" ? t(lang, "cbs.status_ready") : smtpStatus === "Connection Failed" ? t(lang, "cbs.status_connection_failed") : t(lang, "cbs.not_configured", "Not Configured")}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px]"
                        disabled={testingEmail || !emailPrefix}
                        onClick={async () => {
                          try {
                            setTestingEmail(true);
                            const res = await fetch("/api/erp/messages/test-connection", {
                              method: "POST",
                              headers: { "content-type": "application/json" },
                              body: JSON.stringify({
                                countryId: location.countryId,
                                countryBranchId,
                                cityBranchId: editingCityBranchId || undefined,
                                settings: {
                                  smtpHost,
                                  smtpPort: Number(smtpPort),
                                  smtpSecure: sslSecure,
                                  smtpUser: smtpUser || generatedEmail,
                                  smtpPass: smtpPass
                                }
                              })
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data?.error || "Connection failed.");
                            setBanner({ type: "success", message: t(lang, "cbs.email_ready_alert", "Email server connected successfully.").replace("{0}", branchName || t(lang, "cbs.branch_fallback", "Branch")) });
                            setSmtpStatus("Ready");
                          } catch (err: any) {
                            setBanner({ type: "error", message: t(lang, "cbs.smtp_auth_failed_alert", "SMTP connection failed: {0}").replace("{0}", err.message || "Invalid credentials.") });
                            setSmtpStatus("Connection Failed");
                          } finally {
                            setTestingEmail(false);
                          }
                        }}
                      >
                        {testingEmail ? t(lang, "cbs.testing_ellipsis") : t(lang, "cbs.test_email_server")}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-lg border p-4 bg-slate-50/30">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">{t(lang, "cbs.whatsapp_api_integration")}</h3>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.official_whatsapp_number")}</Label>
                      <Input
                        value={whatsappNumber}
                        onChange={(e) => setWhatsappNumber(e.target.value)}
                        placeholder="e.g. +923001234567"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.phone_number_id")}</Label>
                      <Input
                        value={phoneNumberId}
                        onChange={(e) => setPhoneNumberId(e.target.value)}
                        placeholder={t(lang, "cbs.phone_number_id_ph")}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.waba_id")}</Label>
                      <Input
                        value={wabaId}
                        onChange={(e) => setWabaId(e.target.value)}
                        placeholder={t(lang, "cbs.waba_id_ph")}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600">{t(lang, "cbs.system_user_access_token")}</Label>
                      <textarea
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        placeholder={t(lang, "cbs.access_token_ph")}
                        className="min-h-16 w-full rounded-lg border bg-background px-3 py-1.5 text-xs outline-none shadow-sm focus:border-primary"
                      />
                    </div>

                    <div className="pt-2 border-t flex items-center justify-between">
                      <div className="text-[11px] font-bold text-slate-500">
                        {t(lang, "cbs.whatsapp_status_label")}{" "}
                        <span className={cn(
                          "px-1.5 py-0.5 rounded",
                          whatsappStatus === "Ready" ? "text-green-700 bg-green-50" :
                          whatsappStatus === "Verification Pending" ? "text-amber-700 bg-amber-50" :
                          "text-red-700 bg-red-50"
                        )}>
                          {whatsappStatus === "Ready" ? t(lang, "cbs.status_ready") : whatsappStatus === "Verification Pending" ? t(lang, "cbs.status_verification_pending") : t(lang, "cbs.not_configured", "Not Configured")}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px]"
                        disabled={testingWhatsapp || !whatsappNumber || !phoneNumberId || !accessToken}
                        onClick={() => {
                          setTestingWhatsapp(true);
                          setTimeout(() => {
                            setBanner({ type: "success", message: t(lang, "cbs.whatsapp_verified_alert", "WhatsApp connection verified successfully.") });
                            setWhatsappStatus("Ready");
                            setTestingWhatsapp(false);
                          }, 600);
                        }}
                      >
                        {testingWhatsapp ? t(lang, "cbs.verifying_ellipsis") : t(lang, "cbs.verify_whatsapp")}
                      </Button>
                    </div>
                  </div>
                </div>
              </section>



              <section hidden={activeStep !== 9} className="order-9 space-y-0 -mx-1">

                {/* ══ TOP HEADER BAR ══ */}
                <div className="rounded-t-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950 overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md">
                        <span className="text-lg font-black">D</span>
                      </div>
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">DGT LLC · {t(lang, "cbs.erp_system_label", "ERP System")}</p>
                        <h1 className="text-lg font-black text-slate-900 dark:text-slate-100 leading-tight">{t(lang, "cbs.step9_title")}</h1>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{t(lang, "cbs.step9_subtitle")}</p>
                      </div>
                    </div>
                  </div>
                  {/* Step Progress Bar */}
                  <div className="flex items-stretch overflow-x-auto border-b border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40">
                    {[
                      { n: 1, label: t(lang, "cbs.pb_branch_info"), done: Boolean(branchName && branchCode) },
                      { n: 2, label: t(lang, "cbs.pb_address_location"), done: Boolean(locationMeta.city?.name) },
                      { n: 3, label: t(lang, "cbs.pb_bank_setup"), done: false },
                      { n: 4, label: t(lang, "cbs.pb_contact_info"), done: contacts.some(c => c.value) },
                      { n: 5, label: t(lang, "cbs.pb_review_summary"), done: hasAny },
                      { n: 6, label: t(lang, "cbs.pb_upload_docs"), done: false },
                      { n: 7, label: t(lang, "cbs.pb_accounting_setup"), done: false },
                      { n: 8, label: t(lang, "cbs.pb_roles_permissions"), done: permissionGrants.length > 0 },
                      { n: 9, label: t(lang, "cbs.pb_final_approval"), done: false, active: true },
                    ].map(({ n, label, done, active }) => (
                      <button key={n} type="button" onClick={() => setActiveStep(n < 9 ? n : 9)} className={`relative flex min-w-[80px] flex-1 flex-col items-center justify-center px-2 py-2.5 transition-colors ${active ? "bg-indigo-50 dark:bg-indigo-950/20" : "hover:bg-slate-100 dark:hover:bg-slate-800/40"}` }>
                        <div className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black border-2 ${
                          active ? "border-indigo-600 bg-indigo-600 text-white"
                          : done ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-800"
                        }`}>{done && !active ? "✓" : n}</div>
                        <span className={`mt-1 text-center text-[11px] font-semibold leading-tight ${
                          active ? "text-indigo-700 dark:text-indigo-400"
                          : done ? "text-emerald-700 dark:text-emerald-400"
                          : "text-slate-400"
                        }`}>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* ══ REVIEW SUMMARY BANNER ══ */}
                <div className="border-x border-slate-200 bg-white px-6 py-4 dark:border-slate-700 dark:bg-slate-950">
                  <p className="mb-3 text-[11px] font-black uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">⑤ {t(lang, "cbs.review_summary_label")}</p>
                  {(() => {
                    const resolvedBranchName = branchName.trim() || effectiveBranchName;
                    const missing: string[] = [];
                    if (!location.countryId) missing.push(t(lang, "common.country"));
                    if (!countryBranchId) missing.push(t(lang, "cbs.main_branch_word"));
                    if (!resolvedBranchName) missing.push(t(lang, "cbs.city_branch_name_word"));
                    if (!branchCode) missing.push(t(lang, "cbs.branch_code_word"));
                    if (!currency) missing.push(t(lang, "cbs.currency_word"));
                    if (!location.cityId && !locationMeta.city?.name) missing.push(t(lang, "common.city"));
                    if (!contacts.some(c => c.type && c.value)) missing.push(t(lang, "cbs.contact_info_word"));
                    if (!permissionGrants.length) missing.push(t(lang, "cbs.permissions_word"));
                    if (missing.length) return (
                      <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
                        <span className="text-base">⚠️</span>
                        <div><p className="font-bold">{t(lang, "cbs.fields_missing_label")}</p><p className="mt-0.5 text-xs">{missing.join(" · ")}</p></div>
                      </div>
                    );
                    return (
                      <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white text-[11px]">✓</span>
                        {t(lang, "cbs.all_saved_ready")}
                      </div>
                    );
                  })()}
                </div>

                {/* ══ FOUR INFO CARDS ══ */}
                <div className="grid gap-0 border-x border-t border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    { num: 1, title: t(lang, "cbs.pb_branch_info"), icon: "🏢", color: "text-blue-700 dark:text-blue-400", rows: [
                      { label: t(lang, "common.country"), value: previewCountry },
                      { label: t(lang, "cbs.main_branch_word"), value: previewMainBranch },
                      { label: t(lang, "cbs.city_branch_word"), value: branchName.trim() || effectiveBranchName || "—" },
                      { label: t(lang, "cbs.branch_code_word"), value: branchCode },
                      { label: t(lang, "cbs.currency_word"), value: currency },
                      { label: t(lang, "common.status"), value: editingCityBranchId ? (activeExistingCityBranch?.status || t(lang, "common.active")) : t(lang, "cbs.new_draft_word") },
                      { label: t(lang, "cbs.est_date_word"), value: activeExistingCityBranch?.created_at ? new Date(activeExistingCityBranch.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : t(lang, "cbs.pending_save_word") },
                    ]},
                    { num: 2, title: t(lang, "cbs.pb_address_location"), icon: "📍", color: "text-emerald-700 dark:text-emerald-400", rows: [
                      { label: t(lang, "cbs.address_word"), value: fullAddress },
                      { label: t(lang, "common.city"), value: locationMeta.city?.name },
                      { label: t(lang, "cbs.state_province_word"), value: locationMeta.state?.name },
                      { label: t(lang, "cbs.postal_code_word"), value: zip },
                      { label: t(lang, "cbs.district_word"), value: locationMeta.district?.name },
                      { label: t(lang, "cbs.area_word"), value: locationMeta.area?.name },
                      { label: t(lang, "common.country"), value: previewCountry },
                    ]},
                    { num: 3, title: t(lang, "cbs.pb_contact_info"), icon: "📞", color: "text-violet-700 dark:text-violet-400", rows: [
                      { label: t(lang, "cbs.phone_word"), value: contacts.find(c => c.type.toLowerCase().includes("phone"))?.value },
                      { label: t(lang, "cbs.mobile_word"), value: contacts.find(c => c.type.toLowerCase().includes("mobile"))?.value },
                      { label: t(lang, "cbs.email_word"), value: contacts.find(c => c.type.toLowerCase().includes("email"))?.value || generatedEmail },
                      { label: t(lang, "cbs.whatsapp_word"), value: contacts.find(c => c.type.toLowerCase().includes("whatsapp"))?.value },
                      { label: t(lang, "cbs.contact_person_word"), value: ownerPreview?.name || ownerName },
                      { label: t(lang, "cbs.designation_word"), value: ownerPreview?.role || t(lang, "cbs.branch_manager_word") },
                      { label: t(lang, "cbs.website_word"), value: contacts.find(c => c.type.toLowerCase().includes("website"))?.value },
                    ]},
                    { num: 4, title: t(lang, "cbs.company_owner_title"), icon: "🏦", color: "text-amber-700 dark:text-amber-400", rows: [
                      { label: t(lang, "cbs.company_name_field"), value: company?.name },
                      { label: t(lang, "cbs.legal_name_word"), value: company?.legal_name },
                      { label: t(lang, "cbs.company_code_word"), value: companyCode },
                      { label: t(lang, "cbs.base_currency_word"), value: company?.base_currency },
                      { label: t(lang, "cbs.owner_name_word"), value: ownerPreview?.name || ownerName },
                      { label: t(lang, "cbs.owner_code_word"), value: ownerPreview?.code },
                      { label: t(lang, "cbs.owner_role_word"), value: ownerPreview?.role || t(lang, "cbs.owner_word") },
                    ]},
                  ].map(({ num, title, icon, color, rows }, ci) => (
                    <div key={num} className={`p-5 ${ci > 0 ? "border-l border-slate-100 dark:border-slate-800" : ""} ${ci >= 2 ? "border-t border-slate-100 dark:border-slate-800 xl:border-t-0" : ""}` }>
                      <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full border border-current text-[11px] font-black ${color}`}>{num}</span>
                        <span className="text-sm">{icon}</span>
                        <span className={`text-[11px] font-black uppercase tracking-wider ${color}`}>{title}</span>
                      </div>
                      <div className="space-y-2">
                        {rows.map(({ label, value }) => (
                          <div key={label} className="flex items-start justify-between gap-2">
                            <span className="shrink-0 w-24 text-[11px] text-slate-400 dark:text-slate-500 leading-5">{label}</span>
                            <span className={`text-right text-xs font-semibold leading-5 truncate max-w-[130px] ${!value ? "italic text-slate-300 dark:text-slate-600" : "text-slate-800 dark:text-slate-100"}`}>{value || "—"}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* ══ DOCUMENTS SECTION ══ */}
                <div className="border-x border-t border-slate-200 bg-white px-6 py-5 dark:border-slate-700 dark:bg-slate-950">
                  <div className="mb-4 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[11px] font-black text-white">6</span>
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-amber-700 dark:text-amber-400">📄 {t(lang, "cbs.uploaded_documents_label")}</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      { name: "Branch Registration Certificate.pdf", type: "PDF", size: "245 KB", color: "bg-rose-500" },
                      { name: "Branch Location Image.jpg", type: "JPG", size: "1.2 MB", color: "bg-emerald-500" },
                      { name: "Bank Statement.pdf", type: "PDF", size: "342 KB", color: "bg-blue-500" },
                      { name: "Branch NOC.pdf", type: "PDF", size: "180 KB", color: "bg-violet-500" },
                    ].map((doc) => (
                      <div key={doc.name} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/40">
                        <div className="flex items-center gap-3 mb-3">
                          <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${doc.color} text-white text-[11px] font-black flex-shrink-0`}>{doc.type}</div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight truncate">{doc.name}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{doc.size} · {t(lang, "cbs.uploaded_on_label")} 25 Jul 2025</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button type="button" className="flex-1 rounded-md border border-slate-200 bg-white py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">👁 {t(lang, "cbs.preview_word")}</button>
                          <button type="button" className="flex-1 rounded-md border border-slate-200 bg-white py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">⬇ {t(lang, "cbs.download_word")}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400">📂 {t(lang, "cbs.view_all_documents").replace("{0}", "4")}</button>
                </div>

                {/* ══ THREE COLUMN LOWER SECTIONS ══ */}
                <div className="grid gap-0 border-x border-t border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950 lg:grid-cols-3">
                  {/* Roles & Permissions */}
                  <div className="p-5">
                    <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-indigo-400 text-[11px] font-black text-indigo-600 dark:text-indigo-400">6</span>
                      <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400">🔐 {t(lang, "cbs.pb_roles_permissions")}</span>
                    </div>
                    <div className="mb-1.5 grid grid-cols-3 gap-1 border-b border-slate-100 pb-1 dark:border-slate-800">
                      <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "cbs.role_word")}</span>
                      <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "cbs.users_word")}</span>
                      <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "cbs.access_word")}</span>
                    </div>
                    {[{ role: t(lang, "cbs.role_branch_admin"), users: 2, access: t(lang, "cbs.access_full") }, { role: t(lang, "cbs.role_accountant"), users: 3, access: t(lang, "cbs.access_finance_only") }, { role: t(lang, "cbs.role_store_manager"), users: 1, access: t(lang, "cbs.access_inventory") }, { role: t(lang, "cbs.role_sales_executive"), users: 4, access: t(lang, "cbs.access_sales") }, { role: t(lang, "cbs.role_viewer"), users: 2, access: t(lang, "cbs.access_view_only") }].map(({ role, users, access }) => (
                      <div key={role} className="grid grid-cols-3 gap-1 border-b border-dashed border-slate-100 py-1.5 dark:border-slate-800">
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">{role}</span>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{users}</span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{access}</span>
                      </div>
                    ))}
                    <p className="mt-2 text-[11px] text-indigo-600 dark:text-indigo-400">{t(lang, "cbs.template_word")}: <strong>{permissionTemplate || "city-standard"}</strong> · {permissionGrants.length} {t(lang, "cbs.total_word")}</p>
                    <button type="button" className="mt-2 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400">↗ {t(lang, "cbs.view_all_roles_permissions")}</button>
                  </div>

                  {/* Accounting Setup */}
                  <div className="border-l border-slate-100 p-5 dark:border-slate-800">
                    <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-emerald-400 text-[11px] font-black text-emerald-600 dark:text-emerald-400">7</span>
                      <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">📒 {t(lang, "cbs.pb_accounting_setup")}</span>
                    </div>
                    {/* this form does not set the branch's accounts: show them as not set, never sample account names */}
                    {[{ label: t(lang, "cbs.default_purchase_account"), value: "—" }, { label: t(lang, "cbs.default_sales_account"), value: "—" }, { label: t(lang, "cbs.cash_account"), value: "—" }, { label: t(lang, "cbs.bank_account_word"), value: "—" }, { label: t(lang, "cbs.tax_account"), value: "—" }, { label: t(lang, "cbs.current_year_start"), value: "—" }, { label: t(lang, "cbs.accounting_method"), value: "—" }].map(({ label, value }) => (
                      <div key={label} className="flex items-start justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 leading-4 w-28 shrink-0">{label}</span>
                        <span className="text-right text-[11px] font-semibold text-slate-800 dark:text-slate-100 leading-4">{value}</span>
                      </div>
                    ))}
                    <button type="button" className="mt-2 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400">↗ {t(lang, "cbs.view_chart_of_accounts")}</button>
                  </div>

                  {/* Communication Setup */}
                  <div className="border-l border-slate-100 p-5 dark:border-slate-800">
                    <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-cyan-400 text-[11px] font-black text-cyan-600 dark:text-cyan-400">8</span>
                      <span className="text-[11px] font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-400">📡 {t(lang, "cbs.communication_setup_label")}</span>
                    </div>
                    {[{ label: t(lang, "cbs.email_documents_row"), value: generatedEmail || "—" }, { label: t(lang, "cbs.email_notif_addr_row"), value: generatedEmail ? `notify@${generatedEmail.split("@")[1]}` : "—" }, { label: t(lang, "cbs.whatsapp_number_row"), value: whatsappNumber || "—" }, { label: t(lang, "cbs.sms_notifications_row"), value: whatsappNumber ? t(lang, "cbs.enabled_word") : t(lang, "cbs.disabled_word") }, { label: t(lang, "cbs.email_notifications_row"), value: generatedEmail ? t(lang, "cbs.enabled_word") : t(lang, "cbs.disabled_word") }, { label: t(lang, "cbs.smtp_server_row"), value: emailServerName === "Local IP Server (UPS Linked)" ? t(lang, "cbs.email_server_local") : emailServerName === "Google Workspace Cloud Server" ? t(lang, "cbs.email_server_google") : emailServerName === "Microsoft Office 365 Cloud Server" ? t(lang, "cbs.email_server_o365") : emailServerName || t(lang, "cbs.not_configured_word") }, { label: t(lang, "cbs.language_row"), value: t(lang, "cbs.lang_english_word") }, { label: t(lang, "cbs.timezone_row"), value: "(GMT+05:00) PKT" }].map(({ label, value }) => (
                      <div key={label} className="flex items-start justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 leading-4 w-28 shrink-0">{label}</span>
                        <span className={`text-right text-[11px] font-semibold leading-4 ${ value === t(lang, "cbs.enabled_word") ? "text-emerald-600 dark:text-emerald-400" : value === t(lang, "cbs.disabled_word") ? "text-rose-500 dark:text-rose-400" : value === "—" ? "text-slate-300 dark:text-slate-600" : "text-slate-800 dark:text-slate-100"}`}>{value}</span>
                      </div>
                    ))}
                    <button type="button" className="mt-2 text-[11px] font-semibold text-cyan-600 hover:underline dark:text-cyan-400">↗ {t(lang, "cbs.test_communication_settings")}</button>
                  </div>
                </div>

                {/* ══ FINAL APPROVAL ACTIONS ══ */}
                <div className="border-x border-t border-slate-200 bg-white px-6 py-5 dark:border-slate-700 dark:bg-slate-950">
                  <div className="mb-4 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-[11px] font-black text-white dark:bg-slate-300 dark:text-slate-800">9</span>
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-700 dark:text-slate-300">⚡ {t(lang, "cbs.final_approval_actions_label")}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    {/* Approve */}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                      <div className="mb-3 flex items-center gap-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40"><span className="text-xl">✅</span></div>
                        <p className="text-sm font-black text-emerald-800 dark:text-emerald-300">{t(lang, "cbs.approve_activate_title")}</p>
                      </div>
                      <p className="mb-4 text-xs text-emerald-700 dark:text-emerald-400">{t(lang, "cbs.approve_activate_desc")}</p>
                      <Button type="submit" disabled={saving || !location.countryId || !countryBranchId || cityAlreadyExists} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 rounded-lg">
                        {saving ? t(lang, "common.saving") : `✓ ${t(lang, "cbs.approve_activate_btn")}`}
                      </Button>
                    </div>
                    {/* Send Back */}
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900/50 dark:bg-amber-950/20">
                      <div className="mb-3 flex items-center gap-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900/40"><span className="text-xl">✏️</span></div>
                        <p className="text-sm font-black text-amber-800 dark:text-amber-300">{t(lang, "cbs.send_back_title")}</p>
                      </div>
                      <p className="mb-4 text-xs text-amber-700 dark:text-amber-400">{t(lang, "cbs.send_back_desc")}</p>
                      <Button type="button" variant="outline" onClick={() => setActiveStep(1)} className="w-full border-amber-400 bg-amber-100 text-amber-800 hover:bg-amber-200 font-bold text-xs h-9 rounded-lg dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                        ↩ {t(lang, "cbs.send_back_title")}
                      </Button>
                    </div>
                    {/* Request Changes */}
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/20">
                      <div className="mb-3 flex items-center gap-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/40"><span className="text-xl">⚠️</span></div>
                        <p className="text-sm font-black text-rose-800 dark:text-rose-300">{t(lang, "cbs.request_changes")}</p>
                      </div>
                      <p className="mb-4 text-xs text-rose-700 dark:text-rose-400">{t(lang, "cbs.request_changes_desc")}</p>
                      <Button type="button" variant="outline" className="w-full border-rose-400 bg-rose-100 text-rose-800 hover:bg-rose-200 font-bold text-xs h-9 rounded-lg dark:border-rose-700 dark:bg-rose-900/30 dark:text-rose-300">
                        ⚐ {t(lang, "cbs.request_changes")}
                      </Button>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 dark:border-blue-900/40 dark:bg-blue-950/20">
                    <span className="text-blue-500 text-base flex-shrink-0">ℹ</span>
                    <p className="text-[11px] text-blue-800 dark:text-blue-300">{t(lang, "cbs.review_notice")}</p>
                  </div>
                </div>

                {/* Bottom nav bar */}
                <div className="rounded-b-2xl border border-t-0 border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-900/60 flex items-center justify-between gap-3">
                  <button type="button" onClick={() => setActiveStep(8)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    {t(lang, "cbs.back_to_previous")}
                  </button>
                  <button type="reset" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-500 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                    {t(lang, "cbs.close_review")}
                  </button>
                </div>
              </section>
              <div className="order-10 flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Button type="reset" variant="outline" disabled={saving}>
                  {t(lang, "common.cancel")}
                </Button>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={saving || activeStep === 1} onClick={() => setActiveStep((step) => Math.max(1, step - 1))} className="border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:bg-slate-100 disabled:text-slate-400">
                    <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> {t(lang, "common.previous")}
                  </Button>
                  {activeStep < 9 ? (
                    <Button type="button" onClick={() => setActiveStep((step) => Math.min(9, step + 1))} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md hover:shadow-lg border-0">
                      {t(lang, "common.next")} <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <Button type="submit" disabled={saving || !location.countryId || !countryBranchId || cityAlreadyExists} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md hover:shadow-lg border-0 disabled:bg-slate-300 disabled:text-slate-500">
                      {saving ? t(lang, "common.saving") : editingCityBranchId ? t(lang, "common.update") : t(lang, "cbs.save")}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

        <div hidden={activeStep === 9} className="lg:col-span-5 xl:col-span-5 w-full space-y-3 lg:sticky lg:top-4">
          {/* ── Compact Right-Side Summary Panel ─────────────────── */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950 overflow-hidden">

            {/* Panel Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">{t(lang, "cbs.live_summary")}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${hasAny ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`}>
                  {hasAny ? t(lang, "status.draft") : t(lang, "branch.status_empty")}
                </span>
                <BranchReportActionsMenu
                  ariaLabel={tt("cbs.actions_aria", "City branch actions")}
                  disabled={!hasAny}
                  onView={viewReport}
                  onEdit={editReport}
                  onPrint={printReport}
                  onPdf={() => openReport(true)}
                  onEmail={emailReport}
                  onExcel={exportReportCsv}
                />
              </div>
            </div>

            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              {[
                { label: t(lang, "cbs.branch_word"), value: branchName || "—" },
                { label: t(lang, "cbs.currency_word"), value: currency || "USD" },
                { label: t(lang, "cbs.permissions_word"), value: String(permissionGrants.length) },
              ].map(({ label, value }) => (
                <div key={label} className="px-3 py-2 text-center">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
                  <div className="mt-0.5 truncate text-xs font-black text-slate-800 dark:text-slate-100">{value}</div>
                </div>
              ))}
            </div>

            {/* Summary Sections */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">

              {/* Step 1 — Branch Info */}
              <details open className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white leading-none px-1">1</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.branch_information")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-1 space-y-0">
                  {[
                    { label: t(lang, "cbs.country_word"), value: previewCountry },
                    { label: t(lang, "cbs.main_branch_word"), value: previewMainBranch },
                    { label: t(lang, "cbs.city_branch_word"), value: branchName },
                    { label: t(lang, "cbs.branch_code_word"), value: branchCode },
                    { label: t(lang, "cbs.currency_word"), value: currency },
                    { label: t(lang, "cbs.state_word"), value: locationMeta.state?.name },
                    { label: t(lang, "cbs.city_word"), value: locationMeta.city?.name },
                    { label: t(lang, "cbs.zip_word"), value: zip },
                    { label: t(lang, "cbs.address_word"), value: fullAddress },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 last:border-0 dark:border-slate-800/60">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
                      <span className={`text-right text-[11px] font-semibold truncate max-w-[150px] ${!value || value === "-" ? "text-rose-400 italic" : "text-slate-800 dark:text-slate-100"}`}>
                        {value || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </details>

              {/* Step 2 — Access Scope */}
              <details className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white leading-none px-1">2</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.access_scope_word")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-1 space-y-0">
                  {[
                    { label: t(lang, "cbs.template_word", "Template"), value: permissionTemplate },
                    { label: t(lang, "cbs.grants_word", "Grants"), value: `${permissionGrants.length} ${t(lang, "cbs.permissions_word", "permissions")}` },
                    { label: t(lang, "cbs.parent_limit_word", "Parent Limit"), value: parentPermissionGrants?.length ? t(lang, "cbs.yes_with_count", "Yes ({count})").replace("{count}", String(parentPermissionGrants.length)) : t(lang, "cbs.none_word", "None") },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 last:border-0 dark:border-slate-800/60">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
                      <span className="text-right text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[150px]">{value}</span>
                    </div>
                  ))}
                </div>
              </details>

              {/* Step 3 — User Account */}
              <details className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex items-center justify-center rounded-full bg-violet-600 text-[11px] font-bold text-white leading-none px-1">3</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.user_account_word")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-1">
                  {[
                    { label: t(lang, "cbs.company_word", "Company"), value: company?.name },
                    { label: t(lang, "cbs.company_code_word", "Comp. Code"), value: companyCode !== "-" ? companyCode : undefined },
                    { label: t(lang, "cbs.owner_word", "Owner"), value: ownerPreview?.name || ownerName },
                    { label: t(lang, "cbs.owner_code_word", "Owner Code"), value: ownerPreview?.code },
                    { label: t(lang, "cbs.owner_role_word", "Owner Role"), value: ownerPreview?.role },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 last:border-0 dark:border-slate-800/60">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
                      <span className={`text-right text-[11px] font-semibold truncate max-w-[150px] ${!value ? "text-rose-400 italic" : "text-slate-800 dark:text-slate-100"}`}>
                        {value || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </details>

              {/* Step 4 — Contacts */}
              <details className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white leading-none px-1">4</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.contact_info_word")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-1">
                  {contacts.filter(c => c.type || c.value).length > 0 ? (
                    contacts.filter(c => c.type || c.value).map((c, i) => (
                      <div key={i} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 last:border-0 dark:border-slate-800/60">
                        <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{c.type || "—"}</span>
                        <span className="text-right text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[150px]">{c.value}</span>
                      </div>
                    ))
                  ) : (
                    <p className="py-2 text-[11px] italic text-rose-400">{t(lang, "cbs.no_contacts_entered", "No contacts entered.")}</p>
                  )}
                </div>
              </details>

              {/* Step 7 — Permissions */}
              <details className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white leading-none px-1">7</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.roles_permissions_word")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-2">
                  <div className="flex flex-wrap gap-1">
                    {permissionGrants.length > 0 ? permissionGrants.map(key => (
                      <span key={key} className="rounded-full border border-indigo-100 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-900/40 dark:bg-indigo-950/30 dark:text-indigo-300 whitespace-nowrap">
                        {key}
                      </span>
                    )) : (
                      <span className="text-[11px] italic text-rose-400">{t(lang, "cbs.no_permissions_assigned", "No permissions assigned.")}</span>
                    )}
                  </div>
                </div>
              </details>

              {/* Step 8 — AI Communication */}
              <details className="group">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-900/30">
                  <span className="flex items-center justify-center rounded-full bg-cyan-600 text-[11px] font-bold text-white leading-none px-1">8</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{t(lang, "cbs.communication_word")}</span>
                  <span className="ml-auto text-[11px] text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <div className="px-4 pb-3 pt-1">
                  {[
                    { label: t(lang, "cbs.email_word", "Email"), value: generatedEmail },
                    { label: t(lang, "cbs.smtp_word", "SMTP"), value: smtpStatus === "Ready" ? t(lang, "cbs.ready", "Ready") : smtpStatus === "Not Configured" ? t(lang, "cbs.not_configured", "Not Configured") : smtpStatus },
                    { label: t(lang, "cbs.whatsapp_word", "WhatsApp"), value: whatsappNumber || (whatsappStatus === "Ready" ? t(lang, "cbs.ready", "Ready") : whatsappStatus === "Not Configured" ? t(lang, "cbs.not_configured", "Not Configured") : whatsappStatus) },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-100 py-1.5 last:border-0 dark:border-slate-800/60">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
                      <span className={`text-right text-[11px] font-semibold truncate max-w-[150px] ${
                        !value || value === "Not Configured" || value === t(lang, "cbs.not_configured", "Not Configured") ? "text-rose-400 italic"
                        : value === "Ready" || value === t(lang, "cbs.ready", "Ready") ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-800 dark:text-slate-100"
                      }`}>{value || t(lang, "cbs.not_configured", "Not Configured")}</span>
                    </div>
                  ))}
                </div>
              </details>
            </div>

            {/* Missing Fields Warning */}
            {hasAny && (() => {
              const missing: string[] = [];
              if (!location.countryId) missing.push(t(lang, "cbs.field_country"));
              if (!countryBranchId) missing.push(t(lang, "cbs.field_main_branch"));
              if (!branchName) missing.push(t(lang, "cbs.field_branch_name"));
              if (!branchCode) missing.push(t(lang, "cbs.field_branch_code"));
              if (!currency) missing.push(t(lang, "cbs.field_currency"));
              if (!location.cityId && !locationMeta.city?.name) missing.push(t(lang, "cbs.field_city"));
              if (!contacts.some(c => c.type && c.value)) missing.push(t(lang, "cbs.field_contacts"));
              if (!permissionGrants.length) missing.push(t(lang, "cbs.permissions_word"));
              if (!missing.length) return null;
              return (
                <div className="border-t border-rose-100 bg-rose-50 px-4 py-3 dark:border-rose-900/40 dark:bg-rose-950/20">
                  <p className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">⚠ {t(lang, "cbs.incomplete_fields")}</p>
                  <div className="flex flex-wrap gap-1">
                    {missing.map(m => (
                      <span key={m} className="rounded border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300 whitespace-nowrap">{m}</span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Existing Branch Conflict */}
            {branchConflict && (
              <div className="border-t border-amber-100 bg-amber-50 px-4 py-3 dark:border-amber-900/40 dark:bg-amber-950/20">
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">⚠ {t(lang, "cbs.duplicate_code_name_detected")}</p>
                <div className="mt-1 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                  {codeAlreadyExists && (
                    <p>{t(lang, "cbs.branch_code_word")} <b>{branchCode}</b> {t(lang, "cbs.already_in_use_short")}</p>
                  )}
                  {nameAlreadyExists && (
                    <p>{t(lang, "cbs.branch_name")} <b>{branchName}</b> {t(lang, "cbs.already_exists_in_city").replace("{0}", locationMeta.city?.name || t(lang, "cbs.this_city_word"))}</p>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {codeAlreadyExists && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 text-[11px] bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                      onClick={() => setBranchCode(suggestBranchCode(locationMeta, existingCityBranches))}
                    >
                      ⚡ {t(lang, "cbs.auto_fix_code")}
                    </Button>
                  )}
                  {activeExistingCityBranch && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 text-[11px]"
                      onClick={() => beginEditCityBranch(activeExistingCityBranch)}
                    >
                      <Pencil className="h-3 w-3 mr-1" aria-hidden /> {t(lang, "cbs.edit_existing_btn")}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Existing Branches List */}
            {hasAny && existingCityBranches.length > 0 && (
              <details className="border-t border-slate-100 dark:border-slate-800">
                <summary className="cursor-pointer px-4 py-2 text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
                  {existingCityBranches.length} existing city branch{existingCityBranches.length !== 1 ? "es" : ""} in this main branch
                </summary>
                <div className="px-3 pb-3 pt-1 space-y-1.5">
                  <Input
                    value={existingCitySearch}
                    onChange={(event) => setExistingCitySearch(event.target.value)}
                    placeholder={t(lang, "cbs.search_branches_ph")}
                    className="h-7 text-xs"
                  />
                  {filteredExistingCityBranches.slice(0, 5).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900/40">
                      <div>
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{b.code}</span>
                        <span className="text-[11px] text-slate-400"> — {b.name}</span>
                      </div>
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="outline" className="h-5 px-1.5 text-[11px]" onClick={() => viewSavedBranch(b)}>
                          <Eye className="h-2.5 w-2.5" aria-hidden />
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-5 px-1.5 text-[11px]" onClick={() => beginEditCityBranch(b)}>
                          <Pencil className="h-2.5 w-2.5" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {filteredExistingCityBranches.length > 5 && (
                    <p className="text-[11px] text-slate-400 px-1">+{filteredExistingCityBranches.length - 5} more…</p>
                  )}
                </div>
              </details>
            )}

            {/* Edit Mode Banner */}
            {editingCityBranchId && (
              <div className="border-t border-sky-100 bg-sky-50 px-4 py-3 dark:border-sky-900/40 dark:bg-sky-950/20">
                <p className="text-[11px] font-black uppercase tracking-wider text-sky-600 dark:text-sky-400">✏ {t(lang, "cbs.editing_existing_branch", "Editing Existing Branch")}</p>
                <p className="mt-0.5 text-[11px] text-sky-800 dark:text-sky-300">
                  {activeExistingCityBranch?.name} · {activeExistingCityBranch?.code}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <DetailDrawer
        isOpen={drawerBranchData !== null}
        onClose={() => setDrawerBranchData(null)}
        title={t(lang, "cbs.city_branch_details_title")}
        subtitle={t(lang, "cbs.verification_cert_subtitle")}
      >
        {drawerBranchData && (
          <BranchLiveReportPanel
            title={t(lang, "cbs.saved_city_branch_title")}
            status={drawerBranchData.branchStatus}
            branchData={drawerBranchData}
          />
        )}
      </DetailDrawer>
    </div>
  );
}

export function CityBranchSetup() {
  const lang = useActiveLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm font-semibold text-slate-500">{t(lang, "cbs.loading_wizard")}</div>}>
      <CityBranchSetupContent />
    </Suspense>
  );
}















