"use client";

/**
 * Loading documents (owner, 08-Dec-2026): Invoice, Packing List, BL Receipt, Truck Receipt, Bilty and Loading Slip
 * for ONE loading, from the Purchase Booking, Local Purchase, Sales Booking and Local Sales loading screens.
 *
 * Read-only. The bill is read with its existing GET route (or passed in by the screen), narrowed to the loading
 * (lib/reports/trade-documents/loading-documents.ts) and shown in the normal invoice viewer, so the layout is the
 * template chosen in Invoice Templates (default or per scope) and Print / PDF work as for every invoice.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText } from "lucide-react";
import { InvoiceDocumentView, type InvoiceSource } from "@/components/invoices/invoice-document-view";
import { apiGet } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { LOADING_DOCUMENTS, type LoadingDocOverride, type LoadingDocParties, type LoadingDocType } from "@/lib/reports/trade-documents/loading-documents";

export type LoadingDocRequest = {
  source: InvoiceSource;
  docType: LoadingDocType;
  /** the bill's id; read with GET /api/erp/{purchases|sales}/orders/[id] when `record` is not given */
  billId?: string | null;
  /** the bill record when the screen already holds it (Local Purchase) */
  record?: Record<string, any> | null;
  loading?: LoadingDocOverride | null;
  billNo?: string | null;
};

/** The six menu entries, under a "Loading Documents" heading; drop into any 3-dot menu. */
export function LoadingDocumentsMenuItems({ onPick, itemClassName, first }: { onPick: (docType: LoadingDocType) => void; itemClassName?: string; first?: { label: string; onPick: () => void } }) {
  const lang = useActiveLanguage() as SupportedLanguage;
  return (
    <div data-testid="loading-documents-menu" role="group" aria-label={t(lang, "ldoc.menu", "Loading Documents")}>
      <div className="px-2.5 pb-1 pt-2 text-[10px] font-black uppercase tracking-wider text-slate-500" title={t(lang, "ldoc.help", "Printed for this loading only, with the template chosen in Invoice Templates.")}>
        {t(lang, "ldoc.menu", "Loading Documents")}
      </div>
      {first ? <button type="button" role="menuitem" data-testid="loading-doc-first" onClick={first.onPick} className={itemClassName ?? "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"}><FileText className="h-3.5 w-3.5 text-indigo-600" /><span>{first.label}</span></button> : null}
      {LOADING_DOCUMENTS.map((d, i) => (
        <React.Fragment key={d.docType}>
        {d.group !== LOADING_DOCUMENTS[i - 1]?.group && <div className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">{t(lang, `dname.g_${d.group}` as never)}</div>}
        <button
          type="button"
          role="menuitem"
          data-testid={`loading-doc-${d.docType}`}
          onClick={() => onPick(d.docType)}
          className={itemClassName ?? "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"}
        >
          <FileText className="h-3.5 w-3.5 text-indigo-600" />
          <span>{t(lang, d.labelKey as never)}</span>
        </button>
        </React.Fragment>
      ))}
    </div>
  );
}

/** A "Documents" button with the six entries in a floating menu (fixed position, so a scrolling table never clips it). */
export function LoadingDocumentsButton({ onPick }: { onPick: (docType: LoadingDocType) => void }) {
  const lang = useActiveLanguage() as SupportedLanguage;
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement | null)?.closest?.("[data-loading-docs-pop]") && e.target !== btn.current) setPos(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPos(null); };
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", () => setPos(null), { once: true, capture: true });
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey); };
  }, [pos]);
  const open = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = 208;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width));
    const top = r.bottom + 372 > window.innerHeight ? Math.max(8, r.top - 374) : r.bottom + 4;
    setPos((p) => (p ? null : { top, left }));
  };
  return (
    <>
      <button ref={btn} type="button" onClick={open} aria-haspopup="menu" aria-expanded={!!pos} data-testid="loading-docs-button"
        title={t(lang, "ldoc.menu", "Loading Documents")}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">
        <FileText className="h-3.5 w-3.5" /> {t(lang, "ldoc.menu", "Loading Documents")}
      </button>
      {pos && typeof document !== "undefined" && createPortal(
        <div data-loading-docs-pop role="menu" style={{ position: "fixed", top: pos.top, left: pos.left, width: 208 }}
          className="z-[130] rounded-lg border border-slate-200 bg-white p-1 shadow-2xl dark:border-slate-700 dark:bg-slate-950">
          <LoadingDocumentsMenuItems onPick={(d) => { setPos(null); onPick(d); }} />
        </div>, document.body)}
    </>
  );
}

const pick = (...vals: unknown[]) => {
  for (const v of vals) if (v != null && String(v).trim() !== "") return String(v);
  return null;
};

/** Opens the chosen loading document for one loading; renders nothing while `request` is null. */
export function LoadingDocumentsDialog({ request, onClose }: { request: LoadingDocRequest | null; onClose: () => void }) {
  const lang = useActiveLanguage() as SupportedLanguage;
  const [record, setRecord] = useState<Record<string, any> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!request) { setRecord(null); return; }
    if (request.record) { setRecord(request.record); return; }
    if (!request.billId || request.source === "local_purchase") { setRecord(null); setFailed(true); return; }
    let alive = true;
    setRecord(null);
    const base = request.source === "sales_order" ? "/api/erp/sales/orders" : "/api/erp/purchases/orders";
    apiGet<any>(`${base}/${encodeURIComponent(request.billId)}`)
      .then((res) => {
        const order = res?.order ?? res?.data?.order ?? null;
        if (!alive) return;
        if (order) setRecord(order); else setFailed(true);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [request]);

  // address, phone and tax number of the chosen companies; without them the document still prints their names
  const [parties, setParties] = useState<LoadingDocParties | null>(null);
  const [partiesReady, setPartiesReady] = useState(false);
  useEffect(() => {
    const chosen = request?.loading?.parties ?? null;
    setParties(chosen);
    if (!chosen) { setPartiesReady(true); return; }
    let alive = true;
    setPartiesReady(false);
    void Promise.all((Object.keys(chosen) as Array<keyof LoadingDocParties>).map(async (role) => {
      const x = chosen[role]!;
      const c = x.companyId ? await apiGet<any>(`/api/erp/companies/${x.companyId}/profile?lang=${lang}`).then((r) => r?.profile ?? r?.data?.profile ?? null).catch(() => null) : null;
      return [role, c ? { ...x, name: c.legal_name || c.name || x.name, address: c.address ?? null, phone: c.phone ?? c.mobile ?? null, email: c.email ?? null, taxId: c.trn ?? c.tax_number ?? c.vat_number ?? null, country: c.country_name ?? null } : x] as const;
    })).then((rows) => { if (alive) { setParties(Object.fromEntries(rows)); setPartiesReady(true); } });
    return () => { alive = false; };
  }, [request, lang]);
  const loading = useMemo(() => (request?.loading ? { ...request.loading, parties } : null), [request, parties]);

  if (!request) return null;
  const entry = LOADING_DOCUMENTS.find((d) => d.docType === request.docType);
  const title = `${t(lang, (entry?.labelKey ?? "ldoc.menu") as never)} — ${request.billNo ?? ""}${request.loading?.loadingNo ? ` / ${request.loading.loadingNo}` : ""}`;

  if (failed) {
    return (
      <div role="alertdialog" className="fixed inset-0 z-[210] flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
        <div className="rounded-xl bg-white p-5 text-sm font-semibold text-rose-700 shadow-xl dark:bg-slate-900" data-testid="loading-doc-error">
          {t(lang, "tdoc.preview_failed", "Could not prepare the document.")}
        </div>
      </div>
    );
  }
  if (!record || !partiesReady) return null;

  const form = record.form_data?.form ?? record.form_data ?? {};
  const scope = {
    countryId: pick(record.country_id, form.countryId),
    countryBranchId: pick(record.country_branch_id, form.countryBranchId),
    cityBranchId: pick(record.city_branch_id, form.cityBranchId),
    countryName: pick(record.country_name, record.countryName),
    branchName: pick(record.city_branch_name, record.main_branch_name, record.branch_name, record.branchName),
  };
  return (
    <InvoiceDocumentView
      isOpen
      onClose={onClose}
      title={title}
      source={request.source}
      record={record}
      scope={scope}
      companyId={pick(form.purchaseCompanyId, form.salesCompanyId, form.companyId, record.company_id)}
      docType={request.docType}
      loading={loading}
    />
  );
}
