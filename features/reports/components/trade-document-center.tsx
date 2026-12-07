"use client";

/**
 * Commercial Document Center — from ONE Purchase / Sales transaction, generate a
 * Commercial Invoice, Packing List or Proforma Invoice. No duplicate
 * transactions; the same source record feeds every document.
 *
 * The live preview and print action use the same booking, settings and renderer.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchSalesInvoiceBuyer } from "@/lib/sales/invoice-buyer-client";
import type { TradeParty } from "@/lib/reports/trade-documents/types";
import { FileText, Package, FileSpreadsheet, Loader2, Star, CheckCircle2, Eye } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { Button } from "@/components/ui/button";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { apiGet } from "@/lib/api/client";
import { resolveDocumentBranding, type BrandingScope } from "@/lib/reports/resolve-document-branding";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import {
  purchaseOrderToTradeInput,
  salesOrderToTradeInput,
  localPurchaseToTradeInput,
  type TradeDocType,
  type TradeTxnKind,
  type BeneficiaryBank,
  type MapOptions,
} from "@/lib/reports/trade-documents";
import {
  INVOICE_TEMPLATES,
  DEFAULT_TEMPLATE_FLAGS,
  openInvoiceDocument,
  resolveInvoiceTemplateDefault,
  saveInvoiceTemplateDefault,
  type InvoiceTemplateId,
} from "@/lib/reports/invoice-templates";

type Source = "purchase_order" | "sales_order" | "local_purchase";

export type TradeDocumentCenterProps = {
  open: boolean;
  onClose: () => void;
  txnKind: TradeTxnKind;
  source?: Source;
  /** the full transaction record (purchase_orders / sales_orders / local_purchases row incl. form_data) */
  record: Record<string, any>;
  /** branding entity — used to look up the entity's own bank accounts */
  companyId?: string | null;
  scope?: BrandingScope;
  /** pre-select a document type when the panel opens (defaults to commercial invoice) */
  initialDocType?: TradeDocType;
};

const DOC_TYPES: Array<{ key: TradeDocType; labelKey: string; en: string; icon: typeof FileText }> = [
  { key: "commercial_invoice", labelKey: "tdoc.t_commercial_invoice", en: "Commercial Invoice", icon: FileText },
  { key: "packing_list", labelKey: "tdoc.t_packing_list", en: "Packing List", icon: Package },
  { key: "proforma_invoice", labelKey: "tdoc.t_proforma_invoice", en: "Proforma Invoice", icon: FileSpreadsheet },
  { key: "contract", labelKey: "tdoc.t_contract", en: "Contract", icon: FileText },
  { key: "purchase_invoice", labelKey: "tdoc.t_purchase_invoice", en: "Purchase Invoice", icon: FileText },
  { key: "sales_invoice", labelKey: "tdoc.t_sales_invoice", en: "Sales Invoice", icon: FileText },
  { key: "tax_invoice", labelKey: "tdoc.t_tax_invoice", en: "Tax Invoice", icon: FileSpreadsheet },
  { key: "export_invoice", labelKey: "tdoc.t_export_invoice", en: "Export Invoice", icon: FileText },
  { key: "purchase_order", labelKey: "tdoc.t_purchase_order", en: "Purchase Order", icon: FileText },
];

// Language names are shown in their own native script — not translatable UI chrome.
const LANGS: Array<{ code: "en" | "ur" | "ps" | "fa" | "ar"; nativeName: string }> = [
  { code: "en", nativeName: "English" }, { code: "ur", nativeName: "اردو" }, { code: "ps", nativeName: "پښتو" },
  { code: "fa", nativeName: "فارسی" }, { code: "ar", nativeName: "العربية" },
];

export const DEFAULT_SAVABLE_DOC_TYPES: ReadonlyArray<TradeDocType> = [
  "commercial_invoice", "export_invoice", "packing_list", "proforma_invoice", "contract",
];

export function canSaveDefaultFor(docType: TradeDocType): boolean {
  return DEFAULT_SAVABLE_DOC_TYPES.includes(docType);
}

export function resolveTradeSource(input: {
  source?: Source;
  txnKind: TradeTxnKind;
  record: Record<string, any> | null | undefined;
}): Source {
  if (input.source) return input.source;
  if (input.txnKind === "sales") return "sales_order";
  const rec = input.record ?? {};
  return rec.goods_name && !rec.form_data ? "local_purchase" : "purchase_order";
}

export function resolveBankCompanyId(input: {
  companyId?: string | null;
  source: Source;
  record: Record<string, any> | null | undefined;
}): string | null {
  if (input.companyId) return input.companyId;
  const rec = input.record ?? {};
  const form = (rec.form_data?.form ?? rec.form_data ?? {}) as Record<string, any>;
  if (input.source === "sales_order") return form.salesCompanyId || null;
  if (input.source === "purchase_order") return form.purchaseCompanyId || null;
  return rec.company_id || null;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-2">
      {children}
    </div>
  );
}

function Divider() {
  return <div className="border-t border-slate-100 dark:border-slate-800" />;
}

export function TradeDocumentCenter(props: TradeDocumentCenterProps) {
  const { open, onClose, txnKind, record, companyId } = props;
  const scopeKey = JSON.stringify(props.scope || {});
  const scope = props.scope;
  const activeLang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(activeLang, key as never, fallback);
  const source: Source = resolveTradeSource({ source: props.source, txnKind, record });
  const buyerOrderId = source === "sales_order" ? record.id : undefined;
  const bankCompanyId = resolveBankCompanyId({ companyId, source, record });

  const [docType, setDocType] = useState<TradeDocType>(props.initialDocType ?? "commercial_invoice");
  useEffect(() => { if (open && props.initialDocType) setDocType(props.initialDocType); }, [open, props.initialDocType]);
  const [lang, setLang] = useState<"en" | "ur" | "ps" | "fa" | "ar">(activeLang as never);
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [banks, setBanks] = useState<BeneficiaryBank[]>([]);
  const [bankIdx, setBankIdx] = useState<number>(-1);
  const [loading, setLoading] = useState(true);
  const [branding, setBranding] = useState<Awaited<ReturnType<typeof resolveDocumentBranding>> | null>(null);
  const [buyerSnapshot, setBuyerSnapshot] = useState<{ orderId: string; details: TradeParty | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const [templateId, setTemplateId] = useState<InvoiceTemplateId>("classic");
  const [showLogo, setShowLogo] = useState(true);
  const [showBankDetails, setShowBankDetails] = useState(true);
  const [showTerms, setShowTerms] = useState(true);
  const [matchedScope, setMatchedScope] = useState<string | null>(null);
  const [savingDefault, setSavingDefault] = useState(false);
  const [defaultSavedMsg, setDefaultSavedMsg] = useState<string | null>(null);
  const [resolvingDefault, setResolvingDefault] = useState(true);
  const [defaultLoadFailed, setDefaultLoadFailed] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const templateChosenRef = useRef(false);

  useEffect(() => { setLang(activeLang as never); }, [activeLang, open]);

  useEffect(() => {
    if (!open) return;
    templateChosenRef.current = false;
    setPreviewError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setResolvingDefault(true);
    (async () => {
      try {
        const resolved = await resolveInvoiceTemplateDefault({
          documentType: docType,
          companyId,
          countryId: scope?.countryId,
          countryBranchId: scope?.countryBranchId,
          cityBranchId: scope?.cityBranchId,
        });
        if (!alive) return;
        setDefaultLoadFailed(Boolean(resolved.loadFailed));
        setDefaultSavedMsg(null);
        if (templateChosenRef.current) return;
        setTemplateId("tax_invoice");
        setShowLogo(resolved.showLogo);
        setShowBankDetails(resolved.showBankDetails);
        setShowTerms(resolved.showTerms);
        setMatchedScope(resolved.matchedScope);
      } finally {
        if (alive) setResolvingDefault(false);
      }
    })();
    return () => { alive = false; };
  }, [open, docType, companyId, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function markTemplateChosen() {
    templateChosenRef.current = true;
    setMatchedScope(null);
  }

  async function handleSetDefault() {
    if (!canSaveDefaultFor(docType) || resolvingDefault || defaultLoadFailed) return;
    setSavingDefault(true);
    setDefaultSavedMsg(null);
    try {
      const scopeType = scope?.cityBranchId ? "city_branch"
        : scope?.countryBranchId ? "country_branch"
        : scope?.countryId ? "country"
        : "global";
      const scopeId = scope?.cityBranchId || scope?.countryBranchId || scope?.countryId || null;
      await saveInvoiceTemplateDefault({
        scopeType, scopeId, documentType: docType,
        templateId, showLogo, showBankDetails, showTerms,
      });
      setDefaultSavedMsg(tt("invtpl.default_saved", "Default template saved"));
    } catch {
      setDefaultSavedMsg(tt("invtpl.default_save_failed", "Could not save default template"));
    } finally {
      setSavingDefault(false);
    }
  }

  useEffect(() => {
    if (!open) { setBanks([]); setBranding(null); setBuyerSnapshot(null); return; }
    let alive = true;
    setLoading(true);
    setBranding(null);
    (async () => {
      const list: BeneficiaryBank[] = [];
      const buyerRequest = fetchSalesInvoiceBuyer(buyerOrderId).catch(() => null);
      try {
        const brand = await resolveDocumentBranding(scope || {}, lang);
        if (alive) setBranding(brand);
        if (brand.bank) list.push(brand.bank);
      } catch { /* ignore */ }
      if (bankCompanyId) {
        try {
          const res = await apiGet<any>(`/api/erp/companies/${bankCompanyId}/bank-accounts`);
          for (const b of (Array.isArray(res?.banks) ? res.banks : [])) {
            if (!list.some((x) => x.accountNumber && x.accountNumber === b.accountNumber)) list.push(b);
          }
        } catch { /* ignore */ }
      }
      const buyer = await buyerRequest;
      if (!alive) return;
      setBuyerSnapshot(buyerOrderId ? { orderId: buyerOrderId, details: buyer } : null);
      setBanks(list);
      setBankIdx(list.length ? 0 : -1);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [open, bankCompanyId, scopeKey, lang, buyerOrderId]); // eslint-disable-line react-hooks/exhaustive-deps

  const invoice = useMemo(() => {
    if (!open || loading || resolvingDefault || !branding || (buyerOrderId && buyerSnapshot?.orderId !== buyerOrderId)) return null;
    try {
      const opts: MapOptions = {
        docType, lang, branding, orientation, autoPrint: false,
        salesInvoiceBuyer: buyerOrderId ? buyerSnapshot?.details : null,
        bank: bankIdx >= 0 ? banks[bankIdx] : null,
      };
      const input = source === "sales_order" ? salesOrderToTradeInput(record, opts)
        : source === "local_purchase" ? localPurchaseToTradeInput(record, opts)
        : purchaseOrderToTradeInput(record, opts);
      const flags = { ...DEFAULT_TEMPLATE_FLAGS, showLogo, showBankDetails, showTerms };
      const colorId = typeof window === "undefined" ? null : window.localStorage.getItem("erp_color");
      return { input, flags, html: renderInvoiceHtml(input, templateId, flags, colorId) };
    } catch {
      return null;
    }
  }, [open, loading, resolvingDefault, branding, docType, lang, orientation, bankIdx, banks,
    source, record, buyerOrderId, buyerSnapshot, templateId, showLogo, showBankDetails, showTerms]);
  const previewHtml = invoice?.html;

  async function handlePreview() {
    if (busy || !invoice) return;
    setBusy(true);
    setPreviewError(null);
    try {
      await openInvoiceDocument(invoice.input, templateId, invoice.flags);
      onClose();
    } catch {
      setPreviewError(tt("tdoc.preview_failed", "Could not build this document. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const isRtl = ["ur", "ar", "fa", "ps"].includes(activeLang);

  return (
    <SimpleModal
      title={tt("invtpl.invoice_templates", "Invoice Templates")}
      onClose={onClose}
      className="w-full max-w-[1440px]"
    >
      {/* Full-bleed split panel — escape the parent's p-4 sm:p-6 padding */}
      <div
        className="-mx-4 -my-4 flex flex-col overflow-hidden rounded-b-2xl sm:-mx-6 sm:-my-6 lg:flex-row"
        dir={isRtl ? "rtl" : "ltr"}
        style={{ minHeight: "520px" }}
      >
        <section className="min-w-0 flex-1 bg-slate-200/80 p-3 dark:bg-slate-900 sm:p-5" aria-label={tt("tdoc.preview", "Preview Document")}>
          <div className="mx-auto max-w-[1100px] overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-700">
            {previewHtml ? (
              <iframe
                title={tt("tdoc.preview", "Preview Document")}
                sandbox=""
                srcDoc={previewHtml}
                className="block h-[min(52dvh,620px)] w-full bg-white lg:h-[min(72dvh,900px)]"
              />
            ) : (
              <div className="grid min-h-44 place-items-center p-4 text-center text-sm text-slate-600" role="status">
                {loading || resolvingDefault
                  ? <Loader2 aria-label={tt("common.loading", "Loading")} className="h-5 w-5 animate-spin" />
                  : tt("tdoc.preview_failed", "Could not build this document. Please try again.")}
              </div>
            )}
          </div>
        </section>

        {/* Document settings */}
        <div className="shrink-0 space-y-4 border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-slate-950 lg:max-h-[min(78dvh,960px)] lg:w-[360px] lg:overflow-y-auto lg:border-s">

          {/* Hint */}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {tt("tdoc.center_hint", "Generate a professional document from this transaction. The same source record is used — no duplicate transaction is created.")}
          </p>

          {/* Document Type */}
          <div>
            <SectionLabel>{tt("tdoc.document_type", "Document Type")}</SectionLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {DOC_TYPES.map((d) => {
                const Icon = d.icon;
                const on = docType === d.key;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDocType(d.key)}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[10px] font-semibold transition-all leading-tight ${
                      on
                        ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 shadow-sm"
                        : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${on ? "text-blue-600 dark:text-blue-400" : "text-slate-400"}`} />
                    <span className="text-center leading-tight">{tt(d.labelKey, d.en)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <Divider />

          {/* Language + Orientation */}
          <div>
            <SectionLabel>{tt("tdoc.language", "Language")} &amp; {tt("tdoc.orientation", "Orientation")}</SectionLabel>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as never)}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {LANGS.map((l) => <option key={l.code} value={l.code}>{l.nativeName}</option>)}
              </select>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as never)}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                <option value="portrait">{tt("tdoc.portrait", "Portrait")}</option>
                <option value="landscape">{tt("tdoc.landscape", "Landscape")}</option>
              </select>
            </div>
          </div>

          {/* Beneficiary Bank */}
          {docType !== "packing_list" && (
            <>
              <Divider />
              <div>
                <SectionLabel>{tt("tdoc.beneficiary_bank", "Beneficiary Bank")}</SectionLabel>
                {loading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {tt("common.loading", "Loading…")}
                  </div>
                ) : banks.length === 0 ? (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {tt("tdoc.no_bank", "No bank account on the company master — the bank section will be omitted.")}
                  </p>
                ) : (
                  <select
                    value={bankIdx}
                    onChange={(e) => setBankIdx(Number(e.target.value))}
                    className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    <option value={-1}>{tt("tdoc.no_bank_selected", "— none —")}</option>
                    {banks.map((b, i) => (
                      <option key={i} value={i}>
                        {[b.bankName, b.accountNumber || b.iban, b.currency].filter(Boolean).join(" · ")}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}

          <Divider />

          {/* Template Picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel>{tt("invtpl.choose_template", "Choose Template")}</SectionLabel>
              {matchedScope && (
                <span className="text-[10px] text-slate-400 truncate ms-2">
                  {tt("invtpl.matched_scope_hint", "Using the default set for")}: {matchedScope}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {INVOICE_TEMPLATES.map((def) => {
                const on = templateId === def.id;
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() => { markTemplateChosen(); setTemplateId(def.id); }}
                    title={tt(def.descKey, def.descFallback)}
                    className={`relative flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all ${
                      on
                        ? "border-blue-500 ring-2 ring-blue-200 dark:ring-blue-900 bg-blue-50 dark:bg-blue-950/30"
                        : "border-slate-200 dark:border-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    {on && (
                      <CheckCircle2 className="absolute -top-1.5 -end-1.5 h-4 w-4 text-blue-600 bg-white dark:bg-slate-900 rounded-full" />
                    )}
                    <span
                      className="w-full aspect-[3/4] rounded overflow-hidden border border-slate-100 dark:border-slate-800"
                      dangerouslySetInnerHTML={{ __html: def.thumbnail }}
                    />
                    <span className={`text-[10px] font-bold ${on ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}>
                      {tt(def.nameKey, def.nameFallback)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Divider />

          {/* Display Options */}
          <div>
            <SectionLabel>{tt("invtpl.display_options", "Display Options")}</SectionLabel>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) => { markTemplateChosen(); setShowLogo(e.target.checked); }}
                  className="h-4 w-4 rounded accent-blue-600"
                />
                {tt("invtpl.show_logo", "Logo")}
              </label>
              {docType !== "packing_list" && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBankDetails}
                    onChange={(e) => { markTemplateChosen(); setShowBankDetails(e.target.checked); }}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                  {tt("invtpl.show_bank", "Bank Details")}
                </label>
              )}
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTerms}
                  onChange={(e) => { markTemplateChosen(); setShowTerms(e.target.checked); }}
                  className="h-4 w-4 rounded accent-blue-600"
                />
                {tt("invtpl.show_terms", "Terms")}
              </label>
            </div>
          </div>

          {/* Warnings */}
          {defaultLoadFailed && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-400">
              {tt("invtpl.default_load_failed", "The saved default could not be loaded, so Classic is shown. Reopen this window to try again.")}
            </div>
          )}
          {!canSaveDefaultFor(docType) && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {tt("invtpl.default_unsupported_doc", "Default templates are not available for this document type yet.")}
            </p>
          )}

          {/* Set Default + saved msg */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSetDefault}
              disabled={savingDefault || resolvingDefault || defaultLoadFailed || !canSaveDefaultFor(docType)}
              className="text-xs h-8"
            >
              {savingDefault
                ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                : <Star className="h-3.5 w-3.5 me-1.5" />}
              {tt("invtpl.set_default", "Set Default")}
            </Button>
            {defaultSavedMsg && (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">{defaultSavedMsg}</span>
            )}
          </div>

          {/* Error */}
          {previewError && (
            <div role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400">
              {previewError}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
            <Button variant="outline" size="sm" onClick={onClose} className="text-xs h-8">
              {tt("common.cancel", "Cancel")}
            </Button>
            <Button
              size="sm"
              onClick={handlePreview}
              disabled={busy || !invoice}
              className="text-xs h-8 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {busy
                ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                : <Eye className="h-3.5 w-3.5 me-1.5" />}
              {tt("tdoc.preview", "Preview Document")}
            </Button>
          </div>
        </div>

      </div>
    </SimpleModal>
  );
}
