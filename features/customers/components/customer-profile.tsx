"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Building2, PencilLine, Printer, User, MapPin, Phone, FileText, Mail, MessageSquare, Send, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api/client";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { getLabel } from "./translations";
import { Th } from "@/components/ui/translated-th";
import { t } from "@/lib/i18n/ui";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import { openMasterProfile } from "@/lib/reports/master-profiles";
import { Party360Modal, printDossier } from "./party-360-modal";
import { CustomerView, isFile } from "./customer-view";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";
import { SendToCustomerModal } from "./send-to-customer-modal";
import { CustomerAutoReplyPanel } from "./customer-auto-reply-panel";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";

type CustomerRow = {
  id: string;
  country_id: string;
  state_province_id: string | null;
  city_id: string | null;
  area_location_id: string | null;
  customer_name: string;
  first_name: string | null;
  last_name: string | null;
  father_name: string | null;
  person_code: string | null;
  company_name: string | null;
  contact_person: string | null;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // joined display fields returned by GET /api/erp/customers/[id]
  customer_type?: string | null;
  country_name?: string | null;
  address_country_name?: string | null;
  district_name?: string | null;
  state_province_name?: string | null;
  city_name?: string | null;
  photo_url?: string | null;
};

export function CustomerProfile({
  lang: langProp,
  customerId,
  isDrawer = false
}: {
  lang: SupportedLanguage;
  customerId: string;
  isDrawer?: boolean;
}) {
  const router = useRouter();
  // Prefer the reactive client-side language store over the server-rendered prop — otherwise
  // switching language after this page has loaded (without a full navigation) leaves it stuck
  // on whatever language was active at SSR time. See CLAUDE.md's i18n component pattern.
  const lang = useActiveLanguage(langProp);
  const [loading, setLoading] = useState(true);
  const [customer, setCustomer] = useState<CustomerRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showErpLinks, setShowErpLinks] = useState(false);
  // records linked to this person, limited by the server to the user's own country / branch; undefined while being read
  const [summary, setSummary] = useState<PartyAffiliationSummary | null | undefined>(undefined);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [showSendModal, setShowSendModal] = useState(false);
  const [handoffModalOpen, setHandoffModalOpen] = useState(false);

  useEffect(() => {
    if (!customerId) return;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        // Profile is a display view → resolve names into the viewer's language.
        const res = await apiGet<{ customer: CustomerRow }>(`/api/erp/customers/${customerId}?lang=${encodeURIComponent(lang || "en")}`);
        setCustomer(res.customer);
      } catch (e: any) {
        setError(e.message || getLabel("failedToLoadCustomerProfile", lang));
      } finally {
        setLoading(false);
      }
    })();
  }, [customerId, lang]);

  useEffect(() => {
    if (!customerId || isDrawer) return;
    let live = true;
    setSummary(undefined); setSummaryFailed(false);
    apiGet<{ summary: PartyAffiliationSummary | null }>(`/api/erp/parties/360-summary?customerId=${encodeURIComponent(customerId)}&lang=${encodeURIComponent(lang || "en")}`)
      .then((r) => { if (live) setSummary(r?.summary ?? null); })
      .catch(() => { if (live) { setSummary(null); setSummaryFailed(true); } });
    return () => { live = false; };
  }, [customerId, lang, isDrawer]);

  const parsedMeta = useMemo(() => {
    if (!customer) return null;

    let meta = {
      customerType: customer.company_name ? "Business" : "Male",
      firstName: customer.customer_name.split(" ")[0] || customer.customer_name,
      lastName: customer.customer_name.split(" ").slice(1).join(" ") || "",
      fatherName: customer.father_name || customer.contact_person || "",
      customerAccountNumber: "",
      country: "",
      stateProvince: "",
      city: "",
      cityCode: "-",
      contacts: [] as Array<{ type: string; value: string }>,
      documents: [] as Array<{ type: string; number: string; upload: string }>,
      status: "Active",
      remarks: customer.notes || "",
      accountName: "",
      accountNumber: "",
      manualReference: "",
      branchName: "",
      branchCode: "",
      cityBranch: "",
      companyName: "",
      companyRegNo: "",
      companyTaxNo: "",
      companyBusinessType: "",
      companyPhone: "",
      companyEmail: "",
      companyCountry: "",
      companyCity: "",
      companyState: "",
      companyAddress: ""
    };

    if (customer.notes) {
      try {
        const parsed = JSON.parse(customer.notes);
        if (parsed && typeof parsed === "object") {
          meta = { ...meta, ...parsed };
        }
      } catch {
        // Fallback
      }
    }

    if (!meta.fatherName && customer.father_name) meta.fatherName = customer.father_name;
    if (customer.address_country_name) meta.country = customer.address_country_name;
    else if (!meta.country && customer.country_name && (customer.city_name || customer.state_province_name || customer.district_name)) {
      meta.country = customer.country_name;
    }
    if (!meta.stateProvince && customer.state_province_name) meta.stateProvince = customer.state_province_name;
    if (!meta.city && customer.city_name) meta.city = customer.city_name;

    // Clean customerType: ensure it only holds customer types (Male, Female, Corporate, Individual)
    const rawType = String((meta as any).personType || meta.customerType || (customer.company_name ? "Corporate" : "Male")).toLowerCase();
    let cleanCustomerType = "Male";
    if (rawType.includes("female") || rawType === "woman") cleanCustomerType = "Female";
    else if (rawType.includes("corp") || rawType.includes("business") || customer.company_name) cleanCustomerType = "Corporate";
    else if (rawType.includes("male") || rawType === "man") cleanCustomerType = "Male";
    else cleanCustomerType = "Male";

    meta.customerType = cleanCustomerType;

    // Backwards compatibility fallbacks
    if (!meta.contacts || !meta.contacts.length) {
      const fallback = [];
      if (customer.mobile) fallback.push({ type: "Mobile", value: customer.mobile });
      if (customer.whatsapp) fallback.push({ type: "WhatsApp", value: customer.whatsapp });
      if (customer.email) fallback.push({ type: "Email", value: customer.email });
      if (fallback.length === 0) fallback.push({ type: "Mobile", value: "" });
      meta.contacts = fallback;
    }

    if (!meta.documents || !meta.documents.length) {
      meta.documents = [
        {
          type: (meta as any).documentType || "CNIC",
          number: (meta as any).documentNumber || "-",
          upload: (meta as any).documentUpload || ""
        }
      ];
    }

    // Use real person_code when available; fall back to UUID-derived code for pre-migration rows.
    meta.customerAccountNumber = customer.person_code || ("CUST-" + customer.id.slice(0, 6).toUpperCase());

    return meta;
  }, [customer]);

  const isRtl = lang !== "en";

  if (loading) {
    return (
      <div className="flex h-[400px] items-center justify-center text-sm text-slate-500 font-medium">
        {getLabel("loadingCustomerProfilePreview", lang)}
      </div>
    );
  }

  if (error || !customer || !parsedMeta) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 m-6">
        {error || getLabel("customerProfileNotFound", lang)}
        <div className="mt-3">
          <Button type="button" onClick={() => router.push("/dashboard/settings/customers" as Route)}>
            {getLabel("backToList", lang)}
          </Button>
        </div>
      </div>
    );
  }

  // The Customer Account Profile of the owner's form. The linked records come from the server already limited to what this user may see;
  // the usage and the company registration are read from the person's first account with the user's own rights.
  const handlePrint = async () => {
    if (!customer) return;
    const c: any = customer;
    const m: any = parsedMeta || {};
    const linked = summary !== undefined ? summary : await apiGet<{ summary: PartyAffiliationSummary | null }>(`/api/erp/parties/360-summary?customerId=${encodeURIComponent(c.id)}&lang=${encodeURIComponent(lang || "en")}`).then((r) => r?.summary ?? null).catch(() => null);
    const first = linked?.accounts?.[0]?.id;
    const account = first ? await apiGet<{ account: Record<string, unknown> }>(`/api/erp/accounting/accounts/${encodeURIComponent(first)}?usage=1&language=${encodeURIComponent(lang)}`).then((r) => r?.account ?? null).catch(() => null) : null;
    try {
      await openMasterProfile({
        entity: "customer",
        layout: "profile_card",
        lang,
        autoPrint: true,
        record: { customer: c, meta: m, summary: linked, account },
        scope: {
          countryId: c.country_id,
          countryBranchId: c.country_branch_id,
          cityBranchId: c.city_branch_id,
          countryName: c.country_name || m.country,
          branchName: m.branchName,
        },
      });
      return;
    } catch {
      // fall through to the classic customer master profile
    }
    void openMasterProfile({
      entity: "customer",
      lang,
      autoPrint: true,
      record: {
        id: c.id,
        customer_name: c.customer_name,
        customer_number: c.customer_number,
        company_name: c.company_name || m.companyName,
        contact_person: c.contact_person,
        father_name: c.father_name || m.fatherName,
        customer_type: m.customerType,
        national_id: c.national_id || m.nationalId,
        trn: c.trn || m.companyTaxNo,
        kyc_date: c.kyc_date,
        is_active: c.is_active,
        created_at: c.created_at,
        updated_at: c.updated_at,
        created_by_name: c.created_by_name,
        notes: c.notes,
        mobile: c.mobile,
        whatsapp: c.whatsapp,
        email: c.email,
        address: c.address || m.companyAddress,
        state_province_name: c.state_province_name,
        district_name: c.district_name,
        city_name: c.city_name || m.city,
        country_name: c.country_name || m.country,
        address_country_name: c.address_country_name || m.country,
        country_id: c.country_id,
        country_branch_id: c.country_branch_id,
        city_branch_id: c.city_branch_id,
        branch_name: m.branchName,
        companyRegNo: m.companyRegNo,
        companyTaxNo: m.companyTaxNo,
        businessRelationship: m.companyBusinessType,
        contacts: Array.isArray(m.contacts) ? m.contacts : [],
        documents: Array.isArray(m.documents)
          ? m.documents.map((d: any) => ({ type: d.type, number: d.number, issue: d.issue, expiry: d.expiry }))
          : [],
      },
      scope: {
        countryId: c.country_id,
        countryName: c.country_name || m.country,
        branchName: m.branchName,
      },
    });
  };

  // WhatsApp contact click Action
  const shareWhatsApp = () => {
    const primaryMobile = parsedMeta.contacts.find(c => c.type === "WhatsApp" || c.type === "Mobile")?.value || "";
    const cleanNo = primaryMobile.replace(/[^0-9]/g, "");
    if (cleanNo) {
      window.open(`https://wa.me/${cleanNo}`, "_blank");
    } else {
      alert(getLabel("noWhatsAppNumberMsg", lang));
    }
  };

  // Email contact Action
  const shareEmail = () => {
    const emailAddr = parsedMeta.contacts.find(c => c.type === "Email")?.value || customer.email || "";
    if (emailAddr) {
      window.location.href = `mailto:${emailAddr}?subject=Customer Profile Certificate&body=Please find attached details for ${customer.customer_name}`;
    } else {
      alert(getLabel("noEmailRegisteredMsg", lang));
    }
  };

  if (isDrawer) {
    const cType = parsedMeta.customerType || "Male";
    return (
      <div className="bg-slate-50/50 text-slate-900 relative select-text flex flex-col justify-between min-h-full dark:bg-slate-950 dark:text-slate-100" dir={isRtl ? "rtl" : "ltr"}>
        {/* Subtle Watermark */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.02] overflow-hidden select-none">
          <Building2 className="w-[180px] h-[180px] text-slate-900 dark:text-slate-100" />
        </div>

        <div className="space-y-4 p-4 pb-20">
          {/* Quick Action Top Bar inside Drawer */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => router.push(`/dashboard/settings/customers/setup?customerId=${customer.id}` as Route)}
                className="gap-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs h-9 px-4 rounded-xl shadow-xs"
              >
                <PencilLine className="h-4 w-4" />
                {lang === "ur" ? "کسٹمر ڈیٹا ایڈٹ کریں" : lang === "ar" ? "تعديل بيانات العميل" : lang === "fa" ? "ویرایش اطلاعات مشتری" : lang === "ps" ? "د پیرودونکي معلومات سم کړئ" : "Edit Customer"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handlePrint}
                className="gap-1.5 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs h-9 px-3 rounded-xl shadow-xs"
              >
                <Printer className="h-4 w-4 text-amber-500" />
                <span className="hidden sm:inline">{t(lang, "wh.print_report", "Print / Report")}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setHandoffModalOpen(true)}
                className="gap-1.5 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs h-9 px-3 rounded-xl shadow-xs"
              >
                <Send className="h-4 w-4 text-purple-500" />
                <span className="hidden sm:inline">{t(lang, "tc.handover_btn", "Handover")}</span>
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={shareWhatsApp}
                title={getLabel("openWhatsAppChatTitle", lang)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-slate-200 dark:border-slate-800"
              >
                <MessageSquare className="h-4 w-4" />
              </button>
              <button
                onClick={shareEmail}
                title={getLabel("composeEmailTitle", lang)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-slate-200 dark:border-slate-800"
              >
                <Mail className="h-4 w-4" />
              </button>
              <Button
                type="button"
                onClick={() => setShowSendModal(true)}
                className="h-8 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold gap-1 px-2.5 shadow-xs cursor-pointer"
                title={t(lang, "cprof.send_resend_link", "Send / Re-send Form Link")}
              >
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t(lang, "cprof.send_link", "Send Link")}</span>
              </Button>
              <Button
                type="button"
                onClick={() => setShowErpLinks(true)}
                className="h-8 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold gap-1 px-2.5 shadow-xs"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t(lang, "cprof.erp_360_short", "360° ERP")}</span>
              </Button>
            </div>
          </div>

          {/* Hero Profile Banner Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-700 flex items-center justify-center text-white font-black text-lg shadow-md">
                  {customer.customer_name?.charAt(0)?.toUpperCase() || "C"}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-slate-900 tracking-tight dark:text-slate-100">
                      {customer.customer_name}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                        parsedMeta.status === "Active"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                          : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {parsedMeta.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 px-2 py-0.5 rounded-md border border-teal-200 dark:border-teal-900/50 whitespace-nowrap">
                      {parsedMeta.customerAccountNumber}
                    </span>
                    <span className="text-xs font-extrabold px-2 py-0.5 rounded-md border bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
                      {cType === "Female" ? "👩 Female" : cType === "Corporate" ? "🏢 Corporate" : "👨 Male"}
                    </span>
                    {(customer.father_name || parsedMeta.fatherName) && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-900/50 whitespace-nowrap">
                        <span className="text-[11px] uppercase font-black text-blue-500">S/O / D/O:</span>
                        <span>{customer.father_name || parsedMeta.fatherName}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Location Badge */}
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/60">
                <MapPin className="h-4 w-4 text-rose-500 shrink-0" />
                <span>{[customer.city_name || parsedMeta.city, customer.state_province_name || parsedMeta.stateProvince, customer.address_country_name || parsedMeta.country].filter(Boolean).join(", ") || "-"}</span>
              </div>
            </div>
          </div>

          {/* Details Grids */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Customer & Personal Information Card */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-xs space-y-2">
              <h3 className="text-xs font-bold text-teal-800 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 pb-2 dark:text-teal-400 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-teal-600" />
                {getLabel("personalInfo", lang)}
              </h3>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{getLabel("customerName", lang)}</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{customer.customer_name}</span>
                </div>
                {(customer.father_name || parsedMeta.fatherName) && (
                  <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                    <span className="text-slate-500 font-medium">{getLabel("fatherNameOnly", lang) || "Father / Guardian Name"}</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{customer.father_name || parsedMeta.fatherName}</span>
                  </div>
                )}
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{getLabel("customerType", lang)}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{parsedMeta.customerType || customer.customer_type || "-"}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{t(lang, "roz.cef_customer_number", "Customer Code")}</span>
                  <span className="font-bold text-slate-800 font-mono dark:text-slate-200">{customer.person_code || parsedMeta.customerAccountNumber}</span>
                </div>
                <div className="flex justify-between pb-0.5">
                  <span className="text-slate-500 font-medium">{getLabel("status", lang)}</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{parsedMeta.status || "Active"}</span>
                </div>
              </div>
            </div>

            {/* Location & Address overview Card */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-xs space-y-2">
              <h3 className="text-xs font-bold text-teal-800 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 pb-2 dark:text-teal-400 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-teal-600" />
                {getLabel("locationInfo", lang)}
              </h3>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{getLabel("country", lang)}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{customer.address_country_name || parsedMeta.country || "-"}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{t(lang, "branch.state_label", "State / Province")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{customer.state_province_name || parsedMeta.stateProvince || "-"}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100/70 pb-1.5 dark:border-slate-800/70">
                  <span className="text-slate-500 font-medium">{getLabel("city", lang)}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{customer.city_name || parsedMeta.city || "-"}</span>
                </div>
                <div className="flex justify-between pb-0.5">
                  <span className="text-slate-500 font-medium">{t(lang, "purchase.f_address", "Full Address")}</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100 text-right whitespace-normal break-words max-w-[200px]" title={customer.address || ""}>{customer.address || "-"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Contacts & Documents side-by-side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Contacts Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-xs space-y-2">
              <h3 className="text-xs font-bold text-teal-800 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 pb-2 dark:text-teal-400 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-teal-600" />
                {getLabel("contacts", lang)}
              </h3>
              <div className="border rounded-xl overflow-x-auto dark:border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase font-bold border-b dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-800">
                    <tr>
                      <Th className="px-3 py-1.5">{getLabel("typeLabel", lang)}</Th>
                      <Th className="px-3 py-1.5 font-mono">{t(lang, "god.asset_value", "Value")}</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedMeta.contacts.map((contact, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                        <td className="px-3 py-1.5 font-bold text-slate-700 dark:text-slate-300">{translateOptionLabel(lang, contact.type)}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100">{contact.value || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Documents Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-xs space-y-2">
              <h3 className="text-xs font-bold text-teal-800 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 pb-2 dark:text-teal-400 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-teal-600" />
                {getLabel("documents", lang)}
              </h3>
              <div className="border rounded-xl overflow-x-auto dark:border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase font-bold border-b dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-800">
                    <tr>
                      <Th className="px-3 py-1.5">{getLabel("typeLabel", lang)}</Th>
                      <Th className="px-3 py-1.5 font-mono">{getLabel("numberLabel", lang)}</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedMeta.documents.map((doc, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                        <td className="px-3 py-1.5 font-bold text-slate-700 dark:text-slate-300">{doc.type}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100">{doc.number || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Remarks */}
          {parsedMeta.remarks && (
            <div className="space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 bg-white dark:bg-slate-900 shadow-xs">
              <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{getLabel("remarksRegistryNotes", lang)}</h4>
              <p className="text-xs text-slate-700 leading-relaxed font-medium dark:text-slate-300">{parsedMeta.remarks}</p>
            </div>
          )}

          {/* Customer Auto-Reply — editable 5-language replies + send log */}
          <CustomerAutoReplyPanel customerId={customer.id} lang={lang} countryId={customer.country_id} />
        </div>

        {/* Sticky Bottom Action Bar inside Drawer */}
        <div className="sticky bottom-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={() => router.push(`/dashboard/settings/customers/setup?customerId=${customer.id}` as Route)}
              className="gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs h-10 px-5 rounded-xl shadow-md"
            >
              <PencilLine className="h-4 w-4" />
              {t(lang, "cprof.edit_profile", "Edit Profile")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handlePrint}
              className="gap-1.5 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs h-10 px-4 rounded-xl"
            >
              <Printer className="h-4 w-4 text-amber-500" />
              {t(lang, "wh.print_report", "Print / Report")}
            </Button>
          </div>
          <Button
            type="button"
            onClick={() => setShowSendModal(true)}
            className="gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-10 px-4 rounded-xl shadow-md"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{t(lang, "cprof.send_to_customer", "SEND TO CUSTOMER")}</span>
          </Button>
        </div>

        {/* 360 ERP Links modal */}
        {showErpLinks && (
          <Party360Modal
            customerId={customer.id}
            name={customer.customer_name}
            lang={lang}
            onClose={() => setShowErpLinks(false)}
          />
        )}

        {/* Send to customer modal */}
        <SendToCustomerModal
          isOpen={showSendModal}
          onClose={() => setShowSendModal(false)}
          lang={lang}
          defaultFormType="customer"
        />

        {handoffModalOpen && (
          <TaskHandoverModal
            open={handoffModalOpen}
            onClose={() => setHandoffModalOpen(false)}
            orderReference={customer.person_code || customer.customer_name}
            sourceTable="customers"
            sourceId={customer.id}
            targetUrl={`/dashboard/settings/customers/setup?customerId=${customer.id}`}
            defaultTask={t(lang, "tc.please_complete_work", "Please review and complete assigned work.")}
            sourceCountryId={customer.country_id || null}
            sourceCountryBranchId={null}
            sourceCityBranchId={null}
            domain="business"
            customerPartyName={customer.customer_name}
            onSuccess={() => setHandoffModalOpen(false)}
            lang={lang}
          />
        )}
      </div>
    );
  }

  const go = (href: string) => router.push(href as Route);
  const edit = () => go(`/dashboard/settings/customers/setup?customerId=${customer.id}`);
  // the first saved scan that is a real file; a bare file name cannot be opened
  const openScan = () => {
    const scan = parsedMeta.documents.find((d) => d.upload && isFile(d.upload));
    if (scan) window.open(scan.upload, "_blank", "noopener,noreferrer"); else alert(getLabel("noDocumentFilesUploadedMsg", lang));
  };
  return (
    <div dir={isRtl ? "rtl" : "ltr"}>
      <CustomerView lang={lang} summary={summary} summaryFailed={summaryFailed} go={go} onPrint={handlePrint}
        onBack={() => (window.history.length > 1 ? router.back() : go("/dashboard/settings/customers"))}
        onDossier={() => printDossier(summary ?? null, summary?.customerDisplayName || customer.customer_name, lang)}
        c={{
          name: customer.customer_name, father: customer.father_name || parsedMeta.fatherName, type: parsedMeta.customerType || customer.customer_type, number: customer.person_code || parsedMeta.customerAccountNumber, status: parsedMeta.status || "Active", photoUrl: customer.photo_url,
          country: customer.address_country_name || parsedMeta.country, state: customer.state_province_name || parsedMeta.stateProvince, city: customer.city_name || parsedMeta.city, address: customer.address,
          phone: customer.mobile || parsedMeta.contacts.find((x) => x.type !== "Email")?.value, email: customer.email || parsedMeta.contacts.find((x) => x.type === "Email")?.value, contacts: parsedMeta.contacts, documents: parsedMeta.documents, remarks: parsedMeta.remarks,
        }}
        menu={[
          { key: "print", label: t(lang, "jbc.print_view", "Print view"), run: handlePrint },
          { key: "dossier", label: t(lang, "creg.print_dossier", "Print Dossier"), run: () => printDossier(summary ?? null, summary?.customerDisplayName || customer.customer_name, lang) },
          { key: "whatsapp", label: getLabel("openWhatsAppChatTitle", lang), run: shareWhatsApp },
          { key: "email", label: getLabel("composeEmailTitle", lang), run: shareEmail },
          { key: "scan", label: getLabel("downloadDocumentScanTitle", lang), run: openScan },
          { key: "form", label: t(lang, "cprof.send_resend_link", "Send / Re-send Form Link"), run: () => setShowSendModal(true) },
          { key: "edit", label: getLabel("editCustomerRecordTitle", lang), run: edit },
          { key: "links", label: t(lang, "erp.person_links_title", "ERP Links / Registration Details"), run: () => undefined },
          { key: "handover", label: t(lang, "tc.handover_task", "Handover / Delegate Task to User"), run: () => setHandoffModalOpen(true) },
        ]} />

      <SendToCustomerModal
        isOpen={showSendModal}
        onClose={() => setShowSendModal(false)}
        lang={lang}
        defaultFormType="customer"
      />

      {handoffModalOpen && (
        <TaskHandoverModal
          open={handoffModalOpen}
          onClose={() => setHandoffModalOpen(false)}
          orderReference={customer.person_code || customer.customer_name}
          sourceTable="customers"
          sourceId={customer.id}
          targetUrl={`/dashboard/settings/customers/setup?customerId=${customer.id}`}
          defaultTask={t(lang, "tc.please_complete_work", "Please review and complete assigned work.")}
          sourceCountryId={customer.country_id || null}
          sourceCountryBranchId={null}
          sourceCityBranchId={null}
          domain="business"
          customerPartyName={customer.customer_name}
          onSuccess={() => setHandoffModalOpen(false)}
          lang={lang}
        />
      )}
    </div>
  );
}
