"use client";

/**
 * Scanned documents waiting to be completed (owner 31-Dec-2026): every prepared Document Intake draft for this screen is
 * listed in red at the top of the register — supplier / customer, contract, amount, date. "Open & complete" opens the
 * screen's own form already filled from the draft; the user completes and saves it there (the form's own checks, serials
 * and approvals run as always). Nothing is saved, posted or transferred from here.
 */
import React, { useEffect, useState } from "react";
import { FileWarning, ArrowRight } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { DRAFT_PREFILL_KEY } from "@/features/document-intelligence/components/entry-method-selector";

type DraftRow = {
  id: string; draft_no: string; job_no?: string | null; original_filename?: string | null; created_at?: string | null; created_by_name?: string | null;
  draft_payload?: Record<string, unknown> | null; line_items?: unknown[] | null; link_mode?: string | null; linked_source_id?: string | null; currency?: string | null;
};

const text = (v: unknown) => (v == null ? "" : String(v).trim());
const amount = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ""; };

export function ScannedDraftsStrip({ targetModule, lang, onOpen }: {
  /** document_intake_drafts.target_module, e.g. "purchase_orders" */
  targetModule: string; lang?: string;
  /** opens the form; the form reads the draft on mount. Without it the page reloads so the form mounts fresh. */
  onOpen?: () => void;
}) {
  const s = useErpScreen("sdr", lang);
  const [rows, setRows] = useState<DraftRow[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`/api/erp/document-intelligence/drafts?targetModule=${encodeURIComponent(targetModule)}&status=prepared`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live) setRows(Array.isArray(j?.data?.rows) ? j.data.rows : []); })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [targetModule]);
  if (!rows.length) return null;

  const open = (d: DraftRow) => {
    try {
      sessionStorage.setItem(DRAFT_PREFILL_KEY, JSON.stringify({
        targetModule, draftId: d.id, draftNo: d.draft_no, payload: d.draft_payload ?? {}, goodsEntries: d.line_items ?? [],
        linkMode: d.link_mode ?? null, linkedSourceId: d.linked_source_id ?? null,
      }));
    } catch { /* storage unavailable */ }
    if (onOpen) onOpen(); else window.location.reload();
  };

  return (
    <section dir={s.dir} data-testid="scanned-drafts" className="rounded-xl border-2 border-red-300 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/30">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-black text-red-800 dark:text-red-200">
        <FileWarning className="h-4 w-4" aria-hidden="true" />
        {s.t("title", "Scanned documents waiting to be completed")} <span className="rounded-full bg-red-600 px-2 text-xs text-white">{rows.length}</span>
      </h2>
      <ul className="space-y-1.5">
        {rows.map((d) => {
          const p = d.draft_payload ?? {};
          const party = text(p.supplierName) || text(p.customerName) || text(p.salesAccountName) || text(p.purchaseAccountName);
          const contract = text(p.purchaseContractNo) || text(p.salesContractNo) || text(p.contractNo);
          const total = amount(p.totalAmount ?? p.orderTotal);
          const cur = text(p.purchaseCurrency) || text(p.currency) || text(d.currency);
          return (
            <li key={d.id} data-testid="scanned-draft-row" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-900 dark:bg-slate-900">
              <span dir="ltr" className="font-mono font-bold text-red-700 dark:text-red-300">{d.draft_no}</span>
              {party && <span className="font-semibold" dir="auto">{party}</span>}
              {contract && <span className="text-slate-600 dark:text-slate-300">{s.t("contract", "Contract")}: <bdi dir="ltr">{contract}</bdi></span>}
              {total && <span dir="ltr" className="font-mono font-semibold">{cur} {total}</span>}
              {d.created_at && <span dir="ltr" className="text-xs text-slate-500">{String(d.created_at).slice(0, 10).split("-").reverse().join("-")}</span>}
              {d.original_filename && <span className="truncate text-xs text-slate-500" dir="auto" title={d.original_filename}>{d.original_filename}</span>}
              <span className="flex-1" />
              <button type="button" data-testid="scanned-draft-open" onClick={() => open(d)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700">
                {s.t("open", "Open & complete")}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-red-700 dark:text-red-300">{s.t("note", "Nothing is posted until you complete the form, save it and press Transfer.")}</p>
    </section>
  );
}
