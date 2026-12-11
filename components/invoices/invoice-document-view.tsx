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

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Printer } from "lucide-react";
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
import { toStudioData } from "@/lib/reports/invoice-templates/studio-data";
import { listTemplatesForDocType } from "@/lib/reports/invoice-templates/registry";
import { resolveInvoiceTemplateDefault } from "@/lib/reports/invoice-templates/resolve-default";
import { DEFAULT_TEMPLATE_FLAGS, type InvoiceTemplateFlags } from "@/lib/reports/invoice-templates/types";
import { normalizeTemplateColor } from "@/lib/ui/template-colors";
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
  /** open with this template instead of the saved default (the "Invoice Template" menu item opens with "studio") */
  initialTemplateId?: string | null;
  /** open the full Invoice Template Studio (settings, design, print) on this bill instead of the plain document */
  studio?: boolean;
}

type Built = { input: TradeDocumentInput; html: string; templateId: string; flags: InvoiceTemplateFlags; accounts: BillAccounts };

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

export function InvoiceDocumentView({ isOpen, onClose, title, source, record, scope, companyId, docType, actions, loading, initialTemplateId, studio }: InvoiceDocumentViewProps) {
  const lang = useActiveLanguage() as SupportedLanguage;
  const [built, setBuilt] = useState<Built | null>(null);
  const [error, setError] = useState(false);
  const [height, setHeight] = useState(1123);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const studioRef = useRef<HTMLIFrameElement>(null);
  const studioInput = built?.input ?? null;
  useEffect(() => {
    if (!studio || !isOpen || !studioInput) return;
    const send = () => studioRef.current?.contentWindow?.postMessage({ type: "dgt-studio-data", data: toStudioData(studioInput) }, window.location.origin);
    const onMsg = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "dgt-studio-ready") send(); };
    window.addEventListener("message", onMsg);
    send();
    return () => window.removeEventListener("message", onMsg);
  }, [studio, isOpen, studioInput]);
  const type = docType ?? defaultDocTypeFor(source);
  const [pick, setPick] = useState<string | null>(initialTemplateId ?? null);
  useEffect(() => { if (isOpen) setPick(initialTemplateId ?? null); }, [isOpen, initialTemplateId]);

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
        let colorId: string | null = null;
        try { colorId = normalizeTemplateColor(window.localStorage.getItem("erp_color")); } catch { /* default colour */ }
        // phones must not enlarge the invoice's text inside the frame (text autosizing breaks the A4 table layout)
        const noAutosize = "<style>html,body{-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important}</style>";
        const templateId = pick || def.templateId;
        const raw = renderInvoiceHtml(input, templateId, flags, colorId);
        const html = raw.includes("</head>") ? raw.replace("</head>", noAutosize + "</head>") : noAutosize + raw;
        if (alive) setBuilt({ input, html, templateId, flags, accounts });
      } catch {
        if (alive) setError(true);
      }
    })();
    return () => { alive = false; };
  }, [isOpen, source, record, scope, companyId, type, lang, loading, pick]);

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

  if (studio && isOpen) {
    return (
      <div className="fixed inset-0 z-[100] bg-white" data-testid="invoice-studio">
        <button
          type="button"
          onClick={onClose}
          className="absolute end-3 top-2 z-10 inline-flex h-8 items-center rounded-lg bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-900"
        >
          {t(lang, "common.close", "Close")}
        </button>
        {error ? (
          <p className="p-8 text-center text-sm font-semibold text-rose-600">{t(lang, "tdoc.preview_failed", "Could not build this document. Please try again.")}</p>
        ) : !built ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {t(lang, "common.loading", "Loading...")}</div>
        ) : (
          <iframe ref={studioRef} title="Invoice Template Studio" src="/invoice-studio/index.html" className="h-full w-full border-0" onLoad={() => studioRef.current?.contentWindow?.postMessage({ type: "dgt-studio-data", data: toStudioData(built.input) }, window.location.origin)} />
        )}
      </div>
    );
  }

  return (
    <A4DocumentViewer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      fit="page"
      bodyClassName="!p-0"
      testId="invoice-document-view"
      actions={
        <>
          {actions}
          <select
            aria-label={t(lang, "invtpl.picker_label", "Invoice Template")}
            value={built?.templateId ?? pick ?? ""}
            onChange={(e) => setPick(e.target.value)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700"
          >
            {listTemplatesForDocType(type).map((d) => (
              <option key={d.id} value={d.id}>{t(lang, d.nameKey as never, d.nameFallback)}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!built}
            onClick={() => { if (built) void openInvoiceDocument(built.input, built.templateId, built.flags); }}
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
          srcDoc={built.html}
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
