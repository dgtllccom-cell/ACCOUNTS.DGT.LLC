"use client";

/** ERP Links / Registration Details of a person, opened from the customer list, General Office, HR, trucks and the directory. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Mail, MapPin, Phone, Printer, X } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { rtlLanguages, type SupportedLanguage } from "@/lib/i18n/languages";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { openCompany360Report } from "@/lib/reports/open-company-360-report-window";
import { CUSTOMER_VIEW_CSS, PartyLinks, PartyLinksNav, usePartyGroups, type LinkTab } from "./customer-view";

export type Party360ModalProps = {
  customerId?: string;
  name?: string;
  /** Name already resolved for the selected language by the caller (lib/i18n/customer-name.ts). */
  displayName?: string;
  employeeId?: string;
  lang?: SupportedLanguage;
  onClose: () => void;
};

/** The dossier print of the linked records. */
export function printDossier(summary: PartyAffiliationSummary | null, displayName: string, lang: SupportedLanguage) {
  const urduName = displayName;
    openCompany360Report({
      company: {
        name: summary?.companies?.[0]?.name || displayName,
        legalName: summary?.companies?.[0]?.legalName || summary?.companies?.[0]?.name || displayName,
        nameUrdu: urduName,
        businessType: summary?.companies?.[0]?.businessType || null,
        countryName: summary?.countryName || null,
        cityName: summary?.cityName || null,
        address: summary?.address || "—",
        phone: summary?.mobile || summary?.phone || "—",
        email: summary?.email || "—"
      },
      owner: {
        name: displayName,
        fatherName: summary?.fatherName,
        customerCode: summary?.customerCode,
        employeeCode: summary?.employees?.[0]?.employeeCode,
        phone: summary?.mobile || summary?.phone,
        email: summary?.email,
        country: summary?.countryName,
        city: summary?.cityName,
        address: summary?.address
      },
      manager: summary?.employees?.[0] ? {
        name: summary.employees[0].fullName,
        fatherName: summary.employees[0].fatherName,
        customerCode: summary.employees[0].employeeCode,
        employeeCode: summary.employees[0].employeeCode,
        phone: summary.mobile,
        email: summary.email
      } : null,
      sisterCompanies: summary?.companies || [],
      banks: summary?.banks || [],
      lang
    });
}

export function Party360Modal({
  customerId,
  name,
  displayName: displayNameProp,
  employeeId,
  lang: langProp = "en",
  onClose
}: Party360ModalProps) {
  const router = useRouter();
  const lang = useActiveLanguage(langProp);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<PartyAffiliationSummary | null>(null);
  const [activeTab, setActiveTab] = useState<LinkTab>("all");

  useEffect(() => {
    let isMounted = true;
    (async () => {
      setLoading(true);
      try {
        const queryParams = new URLSearchParams();
        if (customerId) queryParams.set("customerId", customerId);
        if (name) queryParams.set("name", name);
        if (employeeId) queryParams.set("employeeId", employeeId);
        queryParams.set("lang", lang);

        const res = await apiGet<{ summary: PartyAffiliationSummary }>(
          `/api/erp/parties/360-summary?${queryParams.toString()}`
        );
        if (isMounted && res?.summary) {
          setSummary(res.summary);
        }
      } catch (err) {
        console.error("Failed to load Party 360 summary:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [customerId, name, employeeId, lang]);

  // The saved (legal) name is never re-spelled: an authorized translation in the selected language, otherwise the saved name.
  const displayName = displayNameProp || summary?.customerDisplayName || summary?.customerName || name || t(lang, "p360.title_fallback", "Party 360");
  const fatherName = summary?.fatherName || null;
  const go = (href: string) => { onClose(); router.push(href as Route); };
  const groups = usePartyGroups(lang, summary, go);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  return (
    <div className="cvw fixed inset-0 z-[80] overflow-y-auto bg-slate-950/70 p-2 sm:p-5" role="dialog" data-full-page aria-modal="true" aria-label={displayName} dir={rtlLanguages.includes(lang) ? "rtl" : "ltr"} data-testid="party-360">
      <style dangerouslySetInnerHTML={{ __html: CUSTOMER_VIEW_CSS }} />
      <div className="mx-auto max-w-6xl rounded-2xl bg-[#eef2f8] p-2 sm:p-3">
        <header className="bar">
          <h1>{t(lang, "p360.erp_links_title", "Person Master — ERP Links & Registration Details")}</h1><span className="st"><bdi>{summary?.customerCode ?? ""}</bdi></span>
          <button type="button" className="b wh" disabled={!summary} onClick={() => printDossier(summary, displayName, lang)}><Printer className="h-3.5 w-3.5" aria-hidden />{t(lang, "creg.print_dossier", "Print Dossier")}</button>
          <button type="button" className="b sq" aria-label={t(lang, "party360.close", "Close")} onClick={onClose}><X className="h-4 w-4" aria-hidden /></button>
        </header>
        <div className="g">
          <main className="sh">
            <div className="hd"><div><h2><bdi>{displayName}</bdi></h2>{fatherName ? <small>{t(lang, "p360.father_prefix", "S/o")}: <bdi>{fatherName}</bdi></small> : null}</div></div>
            {loading ? <p role="status" className="nl mt-4">{t(lang, "p360.aggregating_records", "Aggregating 360° cross-system records...")}</p>
              : !summary ? <p className="nl mt-4">{t(lang, "p360.no_linkages_found", "No cross-module linkages found.")}</p>
              : <>
                <div className="my-3 flex flex-wrap gap-x-6 gap-y-1 font-semibold" aria-label={t(lang, "party360.master_identity_contact", "Master Identity & Contact Details")}>
                  <span className="inline-flex items-center gap-2"><Phone className="h-3.5 w-3.5" aria-hidden /><bdi dir="ltr">{summary.mobile || summary.phone || "—"}</bdi></span>
                  <span className="inline-flex items-center gap-2 break-all"><Mail className="h-3.5 w-3.5" aria-hidden /><bdi>{summary.email || "—"}</bdi></span>
                  <span className="inline-flex items-center gap-2"><MapPin className="h-3.5 w-3.5 flex-none" aria-hidden /><bdi>{[summary.address, summary.cityName, summary.stateName, summary.countryName].filter(Boolean).join(", ") || "—"}</bdi></span>
                </div>
                <PartyLinks lang={lang} groups={groups} tab={activeTab} go={go} />
              </>}
          </main>
          {summary ? <aside className="pn"><PartyLinksNav lang={lang} groups={groups} tab={activeTab} onTab={setActiveTab} x={summary} /><div className="ac"><p>{t(lang, "party360.auto_unified_note", "All linkages automatically unified from Master Database.").replace(/^[^\p{L}]+/u, "")}</p><button type="button" onClick={onClose}>{t(lang, "party360.close", "Close")}</button></div></aside> : null}
        </div>
      </div>
    </div>
  );
}
