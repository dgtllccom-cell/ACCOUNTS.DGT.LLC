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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Palette, PenLine, Printer } from "lucide-react";
import { A4DocumentViewer, A4_PAGE_WIDTH_PX } from "@/components/ui/a4-document-viewer";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { resolveDocumentBranding, type BrandingScope } from "@/lib/reports/resolve-document-branding";
import {
  purchaseOrderToTradeInput,
  salesOrderToTradeInput,
  localPurchaseToTradeInput,
  type MapOptions,
} from "@/lib/reports/trade-documents/from-transaction";
import type { BeneficiaryBank, TradeDocType, TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import { applyLoadingOverride, type LoadingDocOverride } from "@/lib/reports/trade-documents/loading-documents";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { openInvoiceDocument } from "@/lib/reports/invoice-templates/open-invoice-document";
import { invoiceFormKey, OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { DocumentEditPanel } from "@/components/invoices/document-edit-panel";
import { applyDocumentEdits, type DocumentEdits } from "@/lib/reports/trade-documents/document-edits";
import { documentName, nameOfType, namesFor } from "@/lib/reports/trade-documents/document-names";
import { DesignPicker, PageColourPicker } from "@/features/office-studio/components/form-design-panel";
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
  /** use the whole screen: the A4 page grows to the screen width */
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

export function InvoiceDocumentView({ isOpen, onClose, title, source, record, scope, companyId, docType, actions, loading, fullScreen }: InvoiceDocumentViewProps) {
  const lang = useActiveLanguage() as SupportedLanguage;
  const [built, setBuilt] = useState<Built | null>(null);
  const [error, setError] = useState(false);
  const [height, setHeight] = useState(1123);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const kind = source === "sales_order" ? "sales" : "purchase";
  const opened = nameOfType(docType ?? defaultDocTypeFor(source), kind);
  // the heading chosen on top; every heading shows the same saved figures and keeps its own design
  const [nameId, setNameId] = useState(opened);
  const [panel, setPanel] = useState<"edit" | "design" | null>(null);
  const [edits, setEdits] = useState<DocumentEdits>({});
  const [copy, setCopy] = useState<TradeDocumentInput | null>(null);
  const recordId = record?.id;
  useEffect(() => { setNameId(opened); setEdits({}); setCopy(null); setPanel(null); }, [opened, recordId, isOpen]);
  const type: TradeDocType = documentName(nameId)?.docType ?? docType ?? defaultDocTypeFor(source);
  const form = useFormDesign(invoiceFormKey(type, nameId), isOpen);
  const { design } = form;

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setBuilt(null);
    setError(false);
    (async () => {
      try {
        const [branding, def, salesInvoiceBuyer] = await Promise.all([
          resolveDocumentBranding(scope || {}, lang),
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
        const input = applyLoadingOverride(mapRecordToInvoice(source, record, { docType: type, lang, branding, bank, orientation: "portrait", autoPrint: false, configuredTaxName, salesInvoiceBuyer, overrides }), loading);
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
  }, [isOpen, source, record, scope, companyId, type, lang, loading]);

  const names = namesFor(kind, Boolean(loading));
  const shown = useMemo(() => (built ? copy ?? applyDocumentEdits({ ...built.input, nameId }, edits) : null), [built, copy, edits, nameId]);
  const print = () => {
    if (!built || !shown) return;
    if (form.isChanged) form.keep(); // the design on screen is the one that prints
    const { copyName: _copy, ...doc } = shown;
    void openInvoiceDocument({ ...doc, lang }, OFFICE_TEMPLATE_ID, built.flags);
  };

  const html = useMemo(() => {
    if (!built || !shown) return "";
    // phones must not enlarge the invoice's text inside the frame (text autosizing breaks the A4 table layout)
    const noAutosize = "<style>html,body{-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important}</style>";
    return renderInvoiceHtml({ ...shown, lang }, OFFICE_TEMPLATE_ID, { ...built.flags, design, finalColumns: true }).replace("</head>", () => `${noAutosize}</head>`);
  }, [built, shown, design, lang]);

  // the iframe grows to the document's own height, so the viewer scrolls the whole A4 page (no inner scrollbar)
  // (re-measured whenever the document resizes: web fonts and Urdu / Arabic text settle after the load event)
  const observerRef = useRef<ResizeObserver | null>(null);
  const fitHeight = () => {
    const doc = frameRef.current?.contentDocument;
    if (!doc?.documentElement) return;
    const measure = () => setHeight(Math.max(1123, doc.documentElement.scrollHeight));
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

  return (
    <A4DocumentViewer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      fit="page"
      fullScreen={fullScreen}
      bodyClassName="!p-0"
      testId="invoice-document-view"
      actions={
        <>
          {actions}
          <button
            type="button"
            disabled={!built}
            onClick={print}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" /> {t(lang, "common.print", "Print")}
          </button>
        </>
      }
    >
      {error ? (
        <p className="p-8 text-center text-sm font-semibold text-rose-600">
          {t(lang, "tdoc.preview_failed", "Could not build this document. Please try again.")}
        </p>
      ) : !built ? (
        <div className="flex items-center justify-center gap-2 p-16 text-sm font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> {t(lang, "common.loading", "Loading...")}
        </div>
      ) : (
        <>
        <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-100 p-3 print:hidden" data-testid="document-names">
          <div role="group" aria-label={t(lang, "dname.names", "Document")} className="flex flex-wrap gap-1.5">
            {names.map((d) => (
              <button key={d.id} type="button" data-testid={`name-${d.id}`} aria-pressed={!copy && nameId === d.id} onClick={() => { setCopy(null); setEdits((e) => ({ ...e, title: undefined })); setNameId(d.id); }}
                className="min-h-9 rounded-md border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-800 hover:border-blue-600 aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white">
                {t(lang, d.titleKey as never)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-testid="open-edit" aria-expanded={panel === "edit"} onClick={() => setPanel(panel === "edit" ? null : "edit")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-slate-800 px-3 text-[13px] font-bold text-white hover:bg-slate-900"><PenLine className="h-4 w-4" />{t(lang, "dname.edit")}</button>
            <button type="button" data-testid="open-design" aria-expanded={panel === "design"} onClick={() => setPanel(panel === "design" ? null : "design")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-[13px] font-bold text-white hover:bg-emerald-800"><Palette className="h-4 w-4" />{t(lang, "dname.design")}</button>
            {copy && <span className="text-[13px] font-semibold text-slate-800" data-testid="copy-shown">{t(lang, "dname.copy_shown")}: <bdi>{copy.copyName}</bdi></span>}
          </div>
        </div>
        {panel === "design" && <div className="grid gap-4 border-b border-slate-200 bg-white p-4 print:hidden" data-testid="document-design"><DesignPicker form={form} hasOriginal={false} light /><PageColourPicker form={form} light /></div>}
        {panel === "edit" && shown && (
          <DocumentEditPanel key={`${nameId}|${copy?.copyName ?? ""}`} base={copy ?? { ...built.input, nameId }} heading={shown.customTitle || t(lang, (documentName(shown.nameId)?.titleKey ?? "dname.names") as never)} edits={copy ? {} : edits}
            onEdits={(e) => { if (copy) { setCopy(applyDocumentEdits(copy, e)); } else setEdits(e); }}
            onOpenCopy={(c) => { setCopy(c.snapshot); if (documentName(c.snapshot.nameId)) setNameId(c.snapshot.nameId!); }} onClose={() => setPanel(null)} flags={{ ...built.flags, design }} templateId={OFFICE_TEMPLATE_ID} lang={lang} />
        )}
        {(built.accounts.debit.code || built.accounts.debit.name || built.accounts.credit.code || built.accounts.credit.name) && (
          <div className="grid grid-cols-2 gap-2 px-3 pt-3 print:hidden" data-testid="invoice-accounts">
            {([
              ["debit", source === "sales_order" ? t(lang, "idv.acc_customer", "Customer Account (Dr)") : t(lang, "idv.acc_purchase", "Purchase Account (Dr)"), built.accounts.debit],
              ["credit", source === "sales_order" ? t(lang, "idv.acc_sales", "Sales Account (Cr)") : t(lang, "idv.acc_supplier", "Sales / Supplier Account (Cr)"), built.accounts.credit],
            ] as const).map(([kind, label, a]) => (
              <div key={kind} className={`rounded-lg border px-3 py-2 ${kind === "debit" ? "border-sky-200 bg-sky-50" : "border-amber-200 bg-amber-50"}`}>
                <div className={`text-[10px] font-black uppercase tracking-wider ${kind === "debit" ? "text-sky-700" : "text-amber-700"}`}>{label}</div>
                <div className="text-xs font-bold text-slate-800 break-words" dir="ltr">
                  {a.code ? <span className="font-mono">{a.code}</span> : null} {a.name || "—"}
                </div>
              </div>
            ))}
          </div>
        )}
        <iframe
          ref={frameRef}
          title={typeof title === "string" ? title : "invoice"}
          srcDoc={html}
          sandbox="allow-same-origin"
          onLoad={fitHeight}
          className="block w-full border-0 bg-white"
          style={{ width: A4_PAGE_WIDTH_PX, height }}
          data-testid="invoice-document-frame"
        />
        </>
      )}
    </A4DocumentViewer>
  );
}
