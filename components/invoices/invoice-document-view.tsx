"use client";

/**
 * View a Purchase Booking / Sales Booking / Local Purchase record as its COMPLETE invoice — the same Damaan document the
 * Commercial Document Center prints (company header and TRN, parties, shipping / loading / receiving, goods with HS code,
 * rate, taxable value, VAT, totals, amount in words, bank details, terms, signatory) — full screen, as one A4 page.
 *
 * Read-only: it maps the saved record with the existing mappers (lib/reports/trade-documents/from-transaction.ts) and
 * renders it with the existing template engine (renderInvoiceHtml). Nothing is saved while viewing; Print uses the
 * normal invoice pipeline (openInvoiceDocument), exactly as the Document Center does.
 */

import { withGroupSeal } from "@/lib/print-templates/group-seal";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Loader2, Printer, SlidersHorizontal, X } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { supportedLanguages, type SupportedLanguage } from "@/lib/i18n/languages";
import { resolveDocumentBranding, type BrandingScope } from "@/lib/reports/resolve-document-branding";
import {
  purchaseOrderToTradeInput,
  salesOrderToTradeInput,
  localPurchaseToTradeInput,
  type MapOptions,
} from "@/lib/reports/trade-documents/from-transaction";
import type { BeneficiaryBank, TradeDocType, TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import { applyLoadingOverride, type LoadingDocOverride } from "@/lib/reports/trade-documents/loading-documents";
import { DGT_TEMPLATE_ID, isInvoicePaper } from "@/lib/reports/invoice-templates/dgt-layout";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { hasReports, normalizeReportLayout, REPORT_LAYOUTS, REPORT_LAYOUT_STORAGE_KEY, type ReportLayoutChoice } from "@/lib/reports/invoice-templates/booking-reports-block";
import { openInvoiceDocument } from "@/lib/reports/invoice-templates/open-invoice-document";
import { invoiceFormKey, OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { DocumentEditPanel, ExtraLines } from "@/components/invoices/document-edit-panel";
import { applyDocumentTranslations, fetchTranslationMap, type TranslationMap } from "@/lib/reports/trade-documents/localize-document";
import { applyDocumentEdits, type DocumentEdits } from "@/lib/reports/trade-documents/document-edits";
import { documentName, groupedNames, nameOfType, namesFor } from "@/lib/reports/trade-documents/document-names";
import { FormDesignPanel, PanelButtons, PanelSection, useSidePanel } from "@/features/office-studio/components/form-design-panel";
import { formSheetMm, readParts } from "@/lib/print-templates/form-design";
import { columnHeadings } from "@/lib/print-templates/form-columns";
import { studioWord } from "@/lib/i18n/office-studio";
import { useFormDesign } from "@/features/office-studio/use-form-design";
import { resolveInvoiceTemplateDefault } from "@/lib/reports/invoice-templates/resolve-default";
import { DEFAULT_TEMPLATE_FLAGS, type InvoiceTemplateFlags } from "@/lib/reports/invoice-templates/types";
import { fetchSalesInvoiceBuyer } from "@/lib/sales/invoice-buyer-client";
import { apiGet } from "@/lib/api/client";
import { billAccounts, purchaseSupplierName, type BillAccounts } from "@/lib/purchases/bill-accounts";

export type InvoiceSource = "purchase_order" | "sales_order" | "local_purchase";

export function defaultDocTypeFor(source: InvoiceSource): TradeDocType {
  return source === "sales_order" ? "sales_invoice" : "purchase_invoice";
}

export function mapRecordToInvoice(source: InvoiceSource, record: Record<string, any>, opts: MapOptions): TradeDocumentInput {
  if (source === "sales_order") return salesOrderToTradeInput(record, opts);
  if (source === "local_purchase") return localPurchaseToTradeInput(record, opts);
  return purchaseOrderToTradeInput(record, opts);
}

export interface InvoiceDocumentViewProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  source: InvoiceSource;
  record: Record<string, any>;
  scope: BrandingScope;
  companyId?: string | null;
  docType?: TradeDocType;
  /** extra toolbar buttons (e.g. "View Full Bill") */
  actions?: React.ReactNode;
  /** print for ONE loading: the bill narrowed to what that loading carried (loading documents) */
  loading?: LoadingDocOverride | null;
  /** kept for callers; the document always uses the whole screen */
  fullScreen?: boolean;
}

type Built = { input: TradeDocumentInput; flags: InvoiceTemplateFlags; accounts: BillAccounts };

/** fill a missing account name from the account master (read only); the code stays as saved */
async function withAccountNames(accounts: BillAccounts): Promise<BillAccounts> {
  const fill = async (a: BillAccounts["debit"]) => {
    if (a.name || !a.code) return a;
    try {
      const res = await apiGet<any>(`/api/erp/accounting/accounts/lookup?q=${encodeURIComponent(a.code)}&limit=50`);
      const acc = res?.account ?? res?.data?.account;
      const name = acc?.accountName || acc?.ledgerName || acc?.name || "";
      return { ...a, name: String(name || "") };
    } catch {
      return a;
    }
  };
  const [debit, credit] = await Promise.all([fill(accounts.debit), fill(accounts.credit)]);
  return { debit, credit };
}

export function InvoiceDocumentView({ isOpen, onClose, title, source, record, scope, companyId, docType, actions, loading }: InvoiceDocumentViewProps) {
  const lang = useActiveLanguage() as SupportedLanguage;
  const [built, setBuilt] = useState<Built | null>(null);
  const [error, setError] = useState(false);
  const [height, setHeight] = useState(1123);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const kind = source === "sales_order" ? "sales" : "purchase";
  const opened = nameOfType(docType ?? defaultDocTypeFor(source), kind);
  // the heading chosen on top; every heading shows the same saved figures and keeps its own design
  const [nameId, setNameId] = useState(opened);
  const side = useSidePanel(isOpen);
  const panel = side.open;
  const [edits, setEdits] = useState<DocumentEdits>({});
  const [copy, setCopy] = useState<TradeDocumentInput | null>(null);
  // owner 25-Dec-2026: the DGT invoice layout (goods · brand · size, HS code, origin; bill details + bank | totals) for
  // Purchase and Sales Booking alike, with the Damaan Business Group seal in the centre
  const [layoutChoice, setLayout] = useState<"office" | "dgt" | null>(null);
  const layout = layoutChoice ?? "dgt";
  // owner 31-Dec-2026: the booking reports (loading, goods, payment, final) print on every document in a layout of the
  // user's choice; the choice is remembered on this browser
  const [reportsLayout, setReportsLayoutState] = useState<ReportLayoutChoice>("stacked");
  useEffect(() => { try { setReportsLayoutState(normalizeReportLayout(window.localStorage.getItem(REPORT_LAYOUT_STORAGE_KEY))); } catch { /* storage unavailable */ } }, []);
  const setReportsLayout = (v: ReportLayoutChoice) => { setReportsLayoutState(v); try { window.localStorage.setItem(REPORT_LAYOUT_STORAGE_KEY, v); } catch { /* storage unavailable */ } };
  const recordId = record?.id;
  useEffect(() => { setNameId(opened); setEdits({}); setCopy(null); }, [opened, recordId, isOpen]);
  const type: TradeDocType = documentName(nameId)?.docType ?? docType ?? defaultDocTypeFor(source);
  const form = useFormDesign(invoiceFormKey(type, nameId), isOpen);
  const invoicePaper = isInvoicePaper(type, nameId);
  const templateId = invoicePaper && layout === "dgt" ? DGT_TEMPLATE_ID : OFFICE_TEMPLATE_ID;
  const { design } = form;
  // the designs and colours (Classic, Modern blue, Black and gold ...) belong to the Office layout: choosing one on
  // screen shows it at once, so the paper switches to the Office layout (owner 25-Dec-2026)
  const lookRef = useRef<string | null>(null);
  const look = `${design.design}|${design.accent ?? ""}|${design.pageColour ?? ""}`;
  useEffect(() => { lookRef.current = null; }, [isOpen, nameId]);
  useEffect(() => {
    // only a design the user picks on screen (form.isChanged); a saved design that loads after opening keeps the DGT paper
    if (lookRef.current !== null && lookRef.current !== look && form.isChanged) setLayout("office");
    lookRef.current = look;
  }, [look, form.isChanged]); // eslint-disable-line react-hooks/exhaustive-deps

  // the language of THIS document: the ERP language by default (the saved reports, sizes and brands are read in it too), changeable here without touching the ERP language
  const [docLang, setDocLang] = useState<SupportedLanguage | null>(null);
  const dl: SupportedLanguage = docLang ?? lang;
  useEffect(() => { setDocLang(null); }, [recordId, isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setBuilt(null);
    setError(false);
    (async () => {
      try {
        const [branding, def, salesInvoiceBuyer] = await Promise.all([
          resolveDocumentBranding(scope || {}, dl),
          resolveInvoiceTemplateDefault({
            documentType: type,
            companyId: companyId ?? null,
            countryId: scope?.countryId ?? null,
            countryBranchId: scope?.countryBranchId ?? null,
            cityBranchId: scope?.cityBranchId ?? null,
          }),
          source === "sales_order" ? fetchSalesInvoiceBuyer(record.id).catch(() => null) : null,
        ]);
        // the country's default tax from Settings → Tax Rate Management (read only); its name labels the tax columns
        let configuredTaxName: string | null = null;
        if (scope?.countryId) {
          try {
            const res = await apiGet<any>(`/api/erp/tax?countryId=${encodeURIComponent(scope.countryId)}`);
            const taxes: any[] = Array.isArray(res?.taxes) ? res.taxes : [];
            const kind = source === "sales_order" ? "sales" : "purchase";
            const usable = taxes.filter((x) => x?.isActive !== false && (!x?.appliesTo || x.appliesTo === "both" || x.appliesTo === kind));
            configuredTaxName = (usable.find((x) => x?.isDefault) || usable[0])?.taxName ?? null;
          } catch { /* no tax master: the country's standard word is used */ }
        }
        let bank: BeneficiaryBank | null = branding.bank ?? null;
        if (!bank && companyId) {
          try {
            const res = await apiGet<any>(`/api/erp/companies/${companyId}/bank-accounts`);
            bank = (Array.isArray(res?.banks) ? res.banks[0] : null) ?? null;
          } catch { /* no bank block */ }
        }
        // the two accounts of the bill, shown separately above the document (Purchase Dr / Supplier Cr, or Customer Dr / Sales Cr)
        const savedAccounts = billAccounts(source, record);
        const accounts = await withAccountNames(salesInvoiceBuyer ? {
          ...savedAccounts,
          debit: {
            code: savedAccounts.debit.code || salesInvoiceBuyer.accountCode || "",
            name: savedAccounts.debit.name || salesInvoiceBuyer.accountName || "",
          },
        } : savedAccounts);
        // a purchase invoice's supplier is the Cr party — never our own purchase office (often saved in supplierName)
        const savedSupplier = source === "local_purchase" ? record?.supplier_name : (record?.form_data?.form?.supplierName ?? record?.supplier_name);
        const supplier = source === "sales_order" ? "" : purchaseSupplierName(accounts, savedSupplier);
        const overrides: MapOptions["overrides"] = source === "purchase_order" ? {
          seller: { accountCode: accounts.credit.code, accountName: accounts.credit.name },
          buyer: { accountCode: accounts.debit.code, accountName: accounts.debit.name },
        } : {
          seller: {
            ...(supplier ? { name: supplier } : {}),
            accountCode: source === "sales_order" ? accounts.credit.code : accounts.credit.code || accounts.debit.code,
            accountName: source === "sales_order" ? accounts.credit.name : accounts.credit.name || accounts.debit.name,
          },
          buyer: {
            accountCode: source === "sales_order" ? accounts.debit.code : accounts.debit.code || accounts.credit.code,
            accountName: source === "sales_order" ? accounts.debit.name : accounts.debit.name || accounts.credit.name,
          },
        };
        const input = applyLoadingOverride(mapRecordToInvoice(source, record, { docType: type, lang: dl, branding, bank, orientation: "portrait", autoPrint: false, configuredTaxName, salesInvoiceBuyer, overrides }), loading);
        if (source === "purchase_order" && input.seller && !input.seller.name) {
          input.seller.name = accounts.credit.name || undefined;
        }
        const flags: InvoiceTemplateFlags = { ...DEFAULT_TEMPLATE_FLAGS, showLogo: def.showLogo, showBankDetails: def.showBankDetails, showTerms: def.showTerms };
        if (alive) setBuilt({ input, flags, accounts });
      } catch {
        if (alive) setError(true);
      }
    })();
    return () => { alive = false; };
  }, [isOpen, source, record, scope, companyId, type, dl, loading]);

  const names = namesFor(kind, Boolean(loading));
  const shown = useMemo(() => (built ? copy ?? applyDocumentEdits({ ...built.input, nameId }, edits) : null), [built, copy, edits, nameId]);
  // the bill's saved words (goods, units, packing, ports, addresses) in all five languages, from the ERP dictionary
  const [dict, setDict] = useState<TranslationMap>({});
  const textsKey = shown ? JSON.stringify([shown.goods, shown.seller?.address, shown.buyer?.address, shown.transport, shown.delivery, shown.bank]) : "";
  useEffect(() => {
    if (!shown) return;
    let alive = true;
    void fetchTranslationMap(shown).then((m) => { if (alive) setDict(m); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the words that get translated matter
  }, [textsKey]);
  const print = () => {
    if (!built || !shown) return;
    if (form.isChanged) form.keep(); // the design on screen is the one that prints
    const { copyName: _copy, ...doc } = shown;
    void openInvoiceDocument({ ...doc, lang: dl, reportsLayout }, templateId, built.flags);
  };

  const html = useMemo(() => {
    if (!built || !shown) return "";
    // phones must not enlarge the invoice's text inside the frame (text autosizing breaks the A4 table layout)
    const noAutosize = "<style>html,body{-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important}</style>";
    return renderInvoiceHtml({ ...applyDocumentTranslations(shown, dl, dict), lang: dl, reportsLayout }, templateId, { ...built.flags, design, finalColumns: true }).replace("</head>", () => `${noAutosize}</head>`);
  }, [built, shown, dict, design, dl, templateId, reportsLayout]);

  // the headings of every column, the hidden ones included, so that a hidden one can be brought back
  const headings = useMemo(() => {
    if (!isOpen || !built || typeof DOMParser === "undefined") return [];
    const all = renderInvoiceHtml({ ...built.input, nameId, lang }, OFFICE_TEMPLATE_ID, { ...built.flags, design: { ...design, hideColumns: undefined, addColumns: undefined, hideParts: undefined }, finalColumns: true });
    return columnHeadings(new DOMParser().parseFromString(all, "text/html"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colours and paper do not change the headings
  }, [isOpen, built, nameId, lang]);

  // the QR code is made when the bill is printed, so the paper on screen cannot name it yet
  const withQr = built?.flags.showQr === true;
  const parts = useMemo(() => { const p = readParts(html); return p && withQr && !p.parts.some((x) => x.id === "qr") ? { ...p, parts: [...p.parts, { id: "qr" }] } : p; }, [html, withQr]);

  const orientation = design.orientation ?? (type === "bilty" ? "landscape" : "portrait");
  const sheet = formSheetMm(design, orientation);
  const sheetW = Math.round((sheet.w * 96) / 25.4), sheetH = Math.round((sheet.h * 96) / 25.4);
  // the sheet fills the space beside the panel
  const areaRef = useRef<HTMLDivElement>(null);
  const [areaW, setAreaW] = useState(0);
  useEffect(() => {
    const el = areaRef.current;
    if (!isOpen || !el) return;
    const read = () => setAreaW(el.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, panel]);
  const scale = areaW > 0 ? Math.min(1.3, Math.max(0.25, (areaW - (areaW < 700 ? 16 : 64)) / sheetW)) : 1;
  useEffect(() => {
    if (!isOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", onKey); };
  }, [isOpen, onClose]);

  // the iframe grows to the document's own height, so the viewer scrolls the whole A4 page (no inner scrollbar)
  // (re-measured whenever the document resizes: web fonts and Urdu / Arabic text settle after the load event)
  const observerRef = useRef<ResizeObserver | null>(null);
  const fitHeight = () => {
    const doc = frameRef.current?.contentDocument;
    if (!doc?.documentElement) return;
    const measure = () => setHeight(doc.documentElement.scrollHeight);
    measure();
    observerRef.current?.disconnect();
    if (typeof ResizeObserver !== "undefined") {
      observerRef.current = new ResizeObserver(measure);
      observerRef.current.observe(doc.documentElement);
      if (doc.body) observerRef.current.observe(doc.body);
    }
    (doc as any).fonts?.ready?.then?.(measure).catch?.(() => {});
  };
  useEffect(() => () => observerRef.current?.disconnect(), []);

  if (!isOpen) return null;
  const rtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const dark = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-3 text-[13px] font-bold text-slate-100 hover:bg-slate-700 aria-expanded:border-blue-400 aria-expanded:bg-blue-900";
  const nameNow = copy ? String(copy.copyName) : t(lang, (documentName(nameId)?.titleKey ?? "dname.names") as never);

  return (
    <div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} data-a4-viewer="" data-testid="invoice-document-view" dir={rtl ? "rtl" : "ltr"}
      className="fixed inset-0 !m-0 z-[200] flex flex-col bg-[#1e293b] text-slate-100 print:hidden">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-slate-700 bg-[#0f172a] px-3 py-2">
        <button type="button" onClick={onClose} aria-label={t(lang, "common.close", "Close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-200 hover:bg-slate-700"><X className="h-5 w-5" /></button>
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold text-white">{title}</h2>
        {actions}
        {invoicePaper && (
          <div role="group" aria-label={t(lang, "idv.layout")} className="inline-flex h-10 overflow-hidden rounded-lg border border-slate-600">
            {(["dgt", "office"] as const).map((l) => (
              <button key={l} type="button" data-testid={`bar-layout-${l}`} aria-pressed={layout === l} onClick={() => setLayout(l)}
                className="px-3 text-[13px] font-bold text-slate-200 hover:bg-slate-700 aria-pressed:bg-emerald-600 aria-pressed:text-white">
                {t(lang, l === "dgt" ? "idv.layout_dgt_short" : "idv.layout_office")}
              </button>
            ))}
          </div>
        )}
        <button type="button" data-testid="show-names" aria-expanded={panel && side.section === "names"} onClick={() => side.show("names")} className={`${dark} max-w-[42vw]`}><FileText className="h-4 w-4 shrink-0" /><bdi className="truncate">{nameNow}</bdi></button>
        <PanelButtons panel={side} className={dark} />
        <button type="button" data-testid="toggle-panel" aria-expanded={panel} onClick={() => side.setOpen(!panel)} className={dark}><SlidersHorizontal className="h-4 w-4" />{studioWord("settings", lang)}</button>
        <select aria-label={t(lang, "idv.doc_language", "Document language")} data-testid="doc-language" value={dl} onChange={(e) => setDocLang(e.target.value as SupportedLanguage)} className="h-10 rounded-lg border border-slate-600 bg-slate-800 px-2 text-[13px] font-bold text-slate-100">
          {supportedLanguages.map((l) => <option key={l.code} value={l.code}>{l.nativeName}</option>)}
        </select>
        <button type="button" disabled={!built} onClick={print} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-[13px] font-bold text-white hover:bg-blue-500 disabled:opacity-50"><Printer className="h-4 w-4" /> {t(lang, "common.print", "Print")}</button>
      </header>
      <div className="flex min-h-0 flex-1 overflow-hidden max-md:flex-col">
        {panel && (
          <FormDesignPanel form={form} formKey={invoiceFormKey(type, nameId)} canDesign hasOriginal={false} panel={side} parts={parts} headings={headings} orientation={orientation} onOrientation={(o) => form.change({ orientation: o })} onClose={() => side.setOpen(false)}
            extra={built && shown ? <ExtraLines lines={shown.extraLines ?? []} lang={lang} onLines={(extraLines) => { if (copy) setCopy(applyDocumentEdits(copy, { extraLines })); else setEdits((e) => ({ ...e, extraLines })); }} /> : undefined}
            before={<>
              <PanelSection id="layout" title={t(lang, "idv.layout")} testId="invoice-layout">
                {(["office", "dgt"] as const).map((l) => (
                  <button key={l} type="button" data-testid={`layout-${l}`} aria-pressed={layout === l} onClick={() => setLayout(l)}
                    className="min-h-9 rounded px-3 text-start text-sm font-semibold text-slate-100 hover:bg-slate-700 aria-pressed:bg-blue-600 aria-pressed:text-white">
                    {t(lang, l === "dgt" ? "idv.layout_dgt" : "idv.layout_office")}
                  </button>
                ))}
              </PanelSection>
              {built && hasReports(built.input.bookingReports) && type !== "bilty" && (
                <PanelSection id="reports" title={t(lang, "brx.layout")} testId="report-layout">
                  {([...REPORT_LAYOUTS, "none"] as const).map((l) => (
                    <button key={l} type="button" data-testid={`report-layout-${l}`} aria-pressed={reportsLayout === l} onClick={() => setReportsLayout(l)}
                      className="min-h-9 rounded px-3 text-start text-sm font-semibold text-slate-100 hover:bg-slate-700 aria-pressed:bg-blue-600 aria-pressed:text-white">
                      {t(lang, `brx.layout_${l}` as never)}
                    </button>
                  ))}
                </PanelSection>
              )}
              <PanelSection id="names" title={t(lang, "dname.names")} note={nameNow} testId="document-names">
                {groupedNames(names, built?.input.transport?.mode).map((g) => (
                  <div key={g.group} role="group" aria-label={t(lang, `dname.g_${g.group}` as never)} data-testid={`names-${g.group}`} className="flex flex-col gap-1">
                    <h3 className={`flex items-center justify-between gap-2 border-b pb-1 text-xs font-bold ${g.own ? "border-amber-400 text-amber-300" : "border-slate-700 text-blue-300"}`}><span>{t(lang, `dname.g_${g.group}` as never)}</span>{g.own && <span>{t(lang, "dname.g_own")}</span>}</h3>
                    {g.names.map((d) => (
                      <button key={d.id} type="button" data-testid={`name-${d.id}`} aria-pressed={!copy && nameId === d.id} onClick={() => { setCopy(null); setEdits((e) => ({ ...e, title: undefined })); setNameId(d.id); }}
                        className="min-h-9 rounded px-3 text-start text-sm font-semibold text-slate-100 hover:bg-slate-700 aria-pressed:bg-blue-600 aria-pressed:text-white">
                        {t(lang, d.titleKey as never)}
                      </button>
                    ))}
                  </div>
                ))}
              </PanelSection>
              {built && shown && (
                <PanelSection id="edit" title={t(lang, "dname.edit")} testId="open-edit">
                  <DocumentEditPanel key={`${nameId}|${copy?.copyName ?? ""}`} base={copy ?? { ...built.input, nameId }} heading={shown.customTitle || t(lang, (documentName(shown.nameId)?.titleKey ?? "dname.names") as never)} edits={copy ? {} : edits}
                    onEdits={(e) => { if (copy) { setCopy(applyDocumentEdits(copy, e)); } else setEdits(e); }}
                    onOpenCopy={(c) => { setCopy(c.snapshot); if (documentName(c.snapshot.nameId)) setNameId(c.snapshot.nameId!); }} flags={{ ...built.flags, design }} templateId={OFFICE_TEMPLATE_ID} lang={lang} />
                </PanelSection>
              )}
            </>} />
        )}
        <div ref={areaRef} className="min-h-0 min-w-0 flex-1 overflow-auto py-4">
          {error ? (
            <p className="p-8 text-center text-sm font-semibold text-rose-300">
              {t(lang, "tdoc.preview_failed", "Could not build this document. Please try again.")}
            </p>
          ) : !built ? (
            <div className="flex items-center justify-center gap-2 p-16 text-sm font-semibold text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" /> {t(lang, "common.loading", "Loading...")}
            </div>
          ) : (
            <div className="mx-auto" style={{ width: sheetW * scale }}>
              {copy && <p className="mb-2 text-[13px] font-semibold text-amber-200" data-testid="copy-shown">{t(lang, "dname.copy_shown")}: <bdi>{copy.copyName}</bdi></p>}
              {(built.accounts.debit.code || built.accounts.debit.name || built.accounts.credit.code || built.accounts.credit.name) && (
                <div className="mb-3 grid grid-cols-2 gap-2" data-testid="invoice-accounts">
                  {([
                    ["debit", source === "sales_order" ? t(lang, "idv.acc_customer", "Customer Account (Dr)") : t(lang, "idv.acc_purchase", "Purchase Account (Dr)"), built.accounts.debit],
                    ["credit", source === "sales_order" ? t(lang, "idv.acc_sales", "Sales Account (Cr)") : t(lang, "idv.acc_supplier", "Sales / Supplier Account (Cr)"), built.accounts.credit],
                  ] as const).map(([side, label, a]) => (
                    <div key={side} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2">
                      <div className={`text-[12px] font-bold ${side === "debit" ? "text-sky-300" : "text-amber-300"}`}>{label}</div>
                      <div className="break-words text-[13px] font-bold text-white"><bdi>{a.code ? `${a.code} ` : ""}{a.name || "—"}</bdi></div>
                    </div>
                  ))}
                </div>
              )}
              <div dir="ltr" className="shadow-2xl" style={{ width: sheetW * scale, height: Math.max(sheetH, height) * scale }}>
                <iframe
                  ref={frameRef}
                  title={typeof title === "string" ? title : "invoice"}
                  srcDoc={withGroupSeal(html)}
                  sandbox="allow-same-origin"
                  onLoad={fitHeight}
                  className="block border-0 bg-white"
                  style={{ width: sheetW, height: Math.max(sheetH, height), transform: `scale(${scale})`, transformOrigin: "top left" }}
                  data-testid="invoice-document-frame"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
