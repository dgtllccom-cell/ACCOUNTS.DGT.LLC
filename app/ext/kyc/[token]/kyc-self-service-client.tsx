"use client";

/**
 * KYC Self-Service Client — /ext/kyc/[token]
 *
 * Public page (no login required) where a customer fills in their account KYC.
 * 5-language, RTL-aware, mobile-first. Sections are independent — each has its own Save.
 */

import React, { useState, useEffect, useCallback } from "react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import {
  CheckCircle2,
  Loader2,
  Building2,
  Landmark,
  User,
  Warehouse,
  FileText,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Globe,
} from "lucide-react";

type Lang = "en" | "ur" | "ar" | "fa" | "ps";
type KycSection = "company" | "bank" | "customer" | "warehouse" | "contract";

const RTL_LANGS: Lang[] = ["ur", "ar", "fa", "ps"];

const LANG_LABELS: Record<Lang, string> = {
  en: "English",
  ur: "اردو",
  ar: "العربية",
  fa: "فارسی",
  ps: "پښتو",
};

type AccountData = {
  id: string;
  accountNumber: string;
  accountCode: string;
  category: string;
  currency: string;
  name: string;
  linkedCompanies: any[];
  linkedBanks: any[];
  linkedWarehouses: any[];
  linkedCustomers: any[];
  hasCustomer?: boolean;
};

type LinkData = {
  token: string;
  status: string;
  kycSections: KycSection[];
  submittedSections: Record<string, string>;
  account: AccountData;
  createdByName: string | null;
  expiresAt: string | null;
};

const SECTION_ICONS: Record<KycSection, React.ReactNode> = {
  company: <Building2 className="w-5 h-5" />,
  bank: <Landmark className="w-5 h-5" />,
  customer: <User className="w-5 h-5" />,
  warehouse: <Warehouse className="w-5 h-5" />,
  contract: <FileText className="w-5 h-5" />,
};

function sectionLabel(section: KycSection, lang: Lang): string {
  const map: Record<KycSection, string> = {
    company: t(lang, "kycs.section_company", "Company Details"),
    bank: t(lang, "kycs.section_bank", "Bank Details"),
    customer: t(lang, "kycs.section_customer", "Owner / Customer Info"),
    warehouse: t(lang, "kycs.section_warehouse", "Warehouse Details"),
    contract: t(lang, "kycs.section_contract", "Contract / Documents"),
  };
  return map[section];
}

// ─── Section Forms ─────────────────────────────────────────────────────────────

function CompanyForm({ lang, onSave, saving }: { lang: Lang; onSave: (d: any) => void; saving: boolean }) {
  const [data, setData] = useState({ name: "", legalName: "", businessType: "", address: "" });
  const isRtl = RTL_LANGS.includes(lang);
  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "common.name", "Company Name")} *</label>
        <input
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={data.name}
          onChange={e => setData(p => ({ ...p, name: e.target.value }))}
          placeholder={t(lang, "common.name", "Company Name")}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "com.legal_name", "Legal Name")}</label>
        <input
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={data.legalName}
          onChange={e => setData(p => ({ ...p, legalName: e.target.value }))}
          placeholder={t(lang, "com.legal_name", "Legal Name")}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "com.business_type", "Business Type")}</label>
        <input
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={data.businessType}
          onChange={e => setData(p => ({ ...p, businessType: e.target.value }))}
          placeholder={t(lang, "com.business_type", "Business Type")}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "common.address", "Address")}</label>
        <textarea
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          rows={2}
          value={data.address}
          onChange={e => setData(p => ({ ...p, address: e.target.value }))}
          placeholder={t(lang, "common.address", "Address")}
        />
      </div>
      <button
        onClick={() => onSave(data)}
        disabled={saving || data.name.trim().length < 2}
        className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {t(lang, "kycs.section_save", "Save This Section")}
      </button>
    </div>
  );
}

function BankForm({ lang, onSave, saving }: { lang: Lang; onSave: (d: any) => void; saving: boolean }) {
  const [data, setData] = useState({ bankName: "", branchName: "", accountTitle: "", accountNumber: "", iban: "", swiftCode: "" });
  const complete = [data.bankName, data.branchName, data.accountTitle, data.accountNumber].every((v) => v.trim().length >= 2);
  const isRtl = RTL_LANGS.includes(lang);
  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      {[
        { key: "bankName", label: t(lang, "bank.bank_name_label", "Bank Name"), req: true },
        { key: "branchName", label: t(lang, "bank.branch_label", "Branch Name"), req: true },
        { key: "accountTitle", label: t(lang, "bank.account_title", "Account Title"), req: true },
        { key: "accountNumber", label: t(lang, "bank.account_number", "Account Number"), req: true },
        { key: "iban", label: "IBAN", req: false },
        { key: "swiftCode", label: "SWIFT / BIC", req: false },
      ].map(({ key, label, req }) => (
        <div key={key}>
          <label className="block text-sm font-medium text-slate-700 mb-1">{label}{req ? " *" : ""}</label>
          <input
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={(data as any)[key]}
            onChange={e => setData(p => ({ ...p, [key]: e.target.value }))}
            placeholder={label}
          />
        </div>
      ))}
      <button
        onClick={() => onSave(data)}
        disabled={saving || !complete}
        className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {t(lang, "kycs.section_save", "Save This Section")}
      </button>
    </div>
  );
}

function CustomerForm({ lang, onSave, saving }: { lang: Lang; onSave: (d: any) => void; saving: boolean }) {
  const [data, setData] = useState({ fullName: "", fatherName: "", mobile: "", email: "", address: "" });
  const isRtl = RTL_LANGS.includes(lang);
  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      {[
        { key: "fullName", label: t(lang, "common.full_name", "Full Name"), req: true },
        { key: "fatherName", label: t(lang, "common.father_name", "Father Name"), req: false },
        { key: "mobile", label: t(lang, "common.mobile", "Mobile"), req: false },
        { key: "email", label: t(lang, "common.email", "Email"), req: false },
      ].map(({ key, label, req }) => (
        <div key={key}>
          <label className="block text-sm font-medium text-slate-700 mb-1">{label}{req ? " *" : ""}</label>
          <input
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={(data as any)[key]}
            onChange={e => setData(p => ({ ...p, [key]: e.target.value }))}
            placeholder={label}
          />
        </div>
      ))}
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "common.address", "Address")}</label>
        <textarea
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          rows={2}
          value={data.address}
          onChange={e => setData(p => ({ ...p, address: e.target.value }))}
        />
      </div>
      <button
        onClick={() => onSave(data)}
        disabled={saving || data.fullName.trim().length < 2}
        className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {t(lang, "kycs.section_save", "Save This Section")}
      </button>
    </div>
  );
}

function WarehouseForm({ lang, onSave, saving }: { lang: Lang; onSave: (d: any) => void; saving: boolean }) {
  const [data, setData] = useState({ name: "", city: "", address: "", capacity: "" });
  const isRtl = RTL_LANGS.includes(lang);
  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      {[
        { key: "name", label: t(lang, "acct.warehouse_name", "Warehouse Name"), req: true },
        { key: "city", label: t(lang, "common.city", "City"), req: false },
        { key: "capacity", label: t(lang, "whf.capacity_label", "Capacity"), req: false },
      ].map(({ key, label, req }) => (
        <div key={key}>
          <label className="block text-sm font-medium text-slate-700 mb-1">{label}{req ? " *" : ""}</label>
          <input
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={(data as any)[key]}
            onChange={e => setData(p => ({ ...p, [key]: e.target.value }))}
            placeholder={label}
          />
        </div>
      ))}
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">{t(lang, "common.address", "Address")}</label>
        <textarea
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          rows={2}
          value={data.address}
          onChange={e => setData(p => ({ ...p, address: e.target.value }))}
        />
      </div>
      <button
        onClick={() => onSave(data)}
        disabled={saving || data.name.trim().length < 2}
        className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {t(lang, "kycs.section_save", "Save This Section")}
      </button>
    </div>
  );
}

function ContractForm({ lang, onSave, saving }: { lang: Lang; onSave: (d: any) => void; saving: boolean }) {
  const [notes, setNotes] = useState("");
  const isRtl = RTL_LANGS.includes(lang);
  return (
    <div className="space-y-3" dir={isRtl ? "rtl" : "ltr"}>
      <p className="text-sm text-slate-500">{t(lang, "common.notes", "Notes / Remarks")}</p>
      <textarea
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        rows={4}
        value={notes}
        onChange={e => setNotes(e.target.value)}
        placeholder={t(lang, "common.notes", "Notes")}
      />
      <button
        onClick={() => onSave({ notes })}
        disabled={saving}
        className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {t(lang, "kycs.section_save", "Save This Section")}
      </button>
    </div>
  );
}

function FullCustomerForm({ lang, token }: { lang: Lang; token: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function open() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/public/account-kyc/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "customer_form" }) });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      window.location.assign(json.data.url);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{t(lang, "kycs.customer_form_hint", "Open the customer form, fill in your full details and submit. Then you will come back here.")}</p>
      {failed ? <p role="alert" className="text-sm text-red-700">{t(lang, "kycs.save_failed", "Could not save. Please try again.")}</p> : null}
      <button onClick={() => void open()} disabled={busy} data-testid="kyc-open-customer-form" className="w-full bg-blue-600 text-white rounded-lg py-3 text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <User className="w-4 h-4" />}
        {t(lang, "kycs.open_customer_form", "Open Customer Form")}
      </button>
    </div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export function KycSelfServiceClient({ token }: { token: string }) {
  const activeLang = useActiveLanguage();
  const [lang, setLang] = useState<Lang>("en");
  const [linkData, setLinkData] = useState<LinkData | null>(null);
  const [loadingLink, setLoadingLink] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<KycSection | null>(null);
  const [savingSection, setSavingSection] = useState<KycSection | null>(null);
  const [savedSections, setSavedSections] = useState<Record<string, string>>({});
  const [sectionMessages, setSectionMessages] = useState<Record<string, string>>({});

  const isRtl = RTL_LANGS.includes(lang);

  useEffect(() => {
    if (activeLang && activeLang !== "en") setLang(activeLang as Lang);
  }, [activeLang]);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/public/account-kyc/${token}`);
        const json = await res.json();
        if (!json.ok) {
          setLinkError(json.error ?? "Link not found");
          return;
        }
        setLinkData(json.data);
        setSavedSections(json.data.submittedSections ?? {});
        // Auto-open first incomplete section
        const firstIncomplete = (json.data.kycSections as KycSection[]).find(
          s => !json.data.submittedSections?.[s]
        );
        if (firstIncomplete) setOpenSection(firstIncomplete);
      } catch {
        setLinkError("Failed to load form. Please check your link.");
      } finally {
        setLoadingLink(false);
      }
    }
    load();
  }, [token]);

  const saveSection = useCallback(async (section: KycSection, data: any) => {
    setSavingSection(section);
    try {
      const res = await fetch(`/api/public/account-kyc/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, data }),
      });
      const json = await res.json();
      if (!json.ok) {
        setSectionMessages(p => ({ ...p, [section]: json.error === "missing_fields"
          ? t(lang, "kycs.missing_fields", "Please fill in the required fields.")
          : t(lang, "kycs.save_failed", "Could not save. Please try again.") }));
        return;
      }
      const now = new Date().toISOString();
      setSavedSections(p => ({ ...p, [section]: now }));
      setSectionMessages(p => ({ ...p, [section]: t(lang, "kycs.section_saved", "Section saved successfully.") }));
      // Move to next incomplete section
      if (linkData) {
        const next = linkData.kycSections.find(s => s !== section && !savedSections[s] && s !== section);
        if (next) setOpenSection(next);
        else setOpenSection(null);
      }
    } catch {
      setSectionMessages(p => ({ ...p, [section]: t(lang, "kycs.save_failed", "Could not save. Please try again.") }));
    } finally {
      setSavingSection(null);
    }
  }, [token, lang, linkData, savedSections]);

  const completedCount = Object.keys(savedSections).length;
  const totalCount = linkData?.kycSections.length ?? 0;

  if (loadingLink) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (linkError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="text-center space-y-3 max-w-sm">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-800">
            {linkError.includes("expired")
              ? t(lang, "kycs.link_expired", "This link has expired.")
              : linkError.includes("revoked")
              ? t(lang, "kycs.link_revoked", "This link has been revoked.")
              : linkError}
          </h2>
        </div>
      </div>
    );
  }

  if (!linkData) return null;
  const { account, kycSections } = linkData;

  return (
    <div className={`min-h-screen bg-slate-50 ${isRtl ? "font-sans" : ""}`} dir={isRtl ? "rtl" : "ltr"}>
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-700 to-blue-900 text-white px-4 py-6 shadow-md">
        <div className="max-w-2xl mx-auto space-y-1">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">{t(lang, "kycs.page_title", "Account KYC Form")}</h1>
            {/* Language Switcher */}
            <div className="relative">
              <select
                value={lang}
                onChange={e => setLang(e.target.value as Lang)}
                className="bg-blue-800 text-white text-sm rounded-md px-2 py-1 border border-blue-600 focus:outline-none appearance-none pr-6"
              >
                {(Object.keys(LANG_LABELS) as Lang[]).map(l => (
                  <option key={l} value={l}>{LANG_LABELS[l]}</option>
                ))}
              </select>
              <Globe className="w-3 h-3 text-blue-300 absolute end-1 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
          <p className="text-blue-200 text-sm">{t(lang, "kycs.subtitle", "Complete your account details")}</p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* Account Info Banner (read-only) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-slate-500">{t(lang, "kycs.account_number", "Account Number")}</p>
              <p className="font-mono font-semibold text-slate-800">{account.accountNumber}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t(lang, "kycs.account_name", "Account Name")}</p>
              <p className="font-semibold text-slate-800">{account.name}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t(lang, "kycs.account_category", "Account Category")}</p>
              <p className="text-slate-700">{account.category}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t(lang, "common.currency", "Currency")}</p>
              <p className="text-slate-700">{account.currency}</p>
            </div>
          </div>
          <p className="text-xs text-slate-400 italic">{t(lang, "kycs.readonly_notice", "This field cannot be changed.")}</p>
        </div>

        {/* Progress Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-700">
              {completedCount}/{totalCount} {t(lang, "kycs.progress_complete", "Complete")}
            </span>
            <span className="text-xs text-slate-500">
              {totalCount - completedCount > 0
                ? `${totalCount - completedCount} ${t(lang, "kycs.progress_pending", "Pending")}`
                : "✓"}
            </span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all"
              style={{ width: totalCount > 0 ? `${(completedCount / totalCount) * 100}%` : "0%" }}
            />
          </div>
        </div>

        {/* Sections */}
        {kycSections.map((section) => {
          const isComplete = !!savedSections[section];
          const isOpen = openSection === section;
          const isSaving = savingSection === section;
          const msg = sectionMessages[section];

          return (
            <div
              key={section}
              className={`bg-white rounded-xl border shadow-sm overflow-hidden transition-all ${
                isComplete ? "border-green-300" : isOpen ? "border-blue-300" : "border-slate-200"
              }`}
            >
              {/* Section Header */}
              <button
                className="w-full flex items-center justify-between p-4 hover:bg-slate-50 transition"
                onClick={() => setOpenSection(isOpen ? null : section)}
              >
                <div className="flex items-center gap-3">
                  <div className={`${isComplete ? "text-green-600" : "text-blue-600"}`}>
                    {isComplete ? <CheckCircle2 className="w-5 h-5" /> : SECTION_ICONS[section]}
                  </div>
                  <span className="font-medium text-slate-800">{sectionLabel(section, lang)}</span>
                  {isComplete && (
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                      {t(lang, "kycs.progress_complete", "Complete")}
                    </span>
                  )}
                </div>
                {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </button>

              {/* Section Body */}
              {isOpen && (
                <div className="px-4 pb-4">
                  {msg && (
                    <div className={`text-sm mb-3 px-3 py-2 rounded-lg ${
                      msg === t(lang, "kycs.section_saved", "Section saved successfully.")
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-700"
                    }`}>
                      {msg}
                    </div>
                  )}
                  {section === "company" && (
                    <CompanyForm lang={lang} onSave={(d) => saveSection("company", d)} saving={isSaving} />
                  )}
                  {section === "bank" && (
                    <BankForm lang={lang} onSave={(d) => saveSection("bank", d)} saving={isSaving} />
                  )}
                  {section === "customer" && (
                    account.hasCustomer
                      ? <CustomerForm lang={lang} onSave={(d) => saveSection("customer", d)} saving={isSaving} />
                      : isComplete ? <p className="text-sm text-green-700">{t(lang, "kycs.section_saved", "Section saved successfully.")}</p> : <FullCustomerForm lang={lang} token={token} />
                  )}
                  {section === "warehouse" && (
                    <WarehouseForm lang={lang} onSave={(d) => saveSection("warehouse", d)} saving={isSaving} />
                  )}
                  {section === "contract" && (
                    <ContractForm lang={lang} onSave={(d) => saveSection("contract", d)} saving={isSaving} />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Completion */}
        {completedCount > 0 && completedCount === totalCount && (
          <div className="bg-green-50 border border-green-300 rounded-xl p-5 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto" />
            <p className="font-semibold text-green-800">{t(lang, "kycs.progress_complete", "Complete")}!</p>
            <p className="text-sm text-green-700">{t(lang, "kycs.section_saved", "Section saved successfully.")}</p>
          </div>
        )}

        <p className="text-center text-xs text-slate-400 pb-4">Digital Dock ERP</p>
      </div>
    </div>
  );
}
