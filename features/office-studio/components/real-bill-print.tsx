"use client";

/**
 * Print Templates → "Real bill" (owner 25-Dec-2026): choose a real Purchase Booking, Local Purchase or Sales Booking bill
 * and open it as its complete invoice in the same design system the forms print with (InvoiceDocumentView: design panel,
 * paper, language, columns, Print and PDF through the one print pipe). Read only: nothing is saved by looking.
 */

import { useEffect, useMemo, useState } from "react";
import { FileText, Loader2, Search } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { InvoiceDocumentView, type InvoiceSource } from "@/components/invoices/invoice-document-view";
import { localPurchase, purchaseBooking, salesBooking, type Bill, type Row } from "@/lib/invoices/real-bill";
import { useStudioWords } from "../use-studio";
import type { StudioWordKey } from "@/lib/i18n/office-studio";
import s from "../office-studio.module.css";

/**
 * The bill types of the "Invoice Template" drop-down (owner 25-Dec-2026). The four booking / local types open real bills
 * now; the other bills are listed so the owner can say, one by one, what each must show — they open nothing yet.
 */
type BillType = { id: string; word: StudioWordKey; group: "invoice" | "other"; source?: InvoiceSource; local?: boolean };
const BILL_TYPES: BillType[] = [
  { id: "purchase_booking", word: "rb_purchase_booking", group: "invoice", source: "purchase_order" },
  { id: "sales_booking", word: "rb_sales_booking", group: "invoice", source: "sales_order" },
  { id: "local_purchase", word: "rb_local_purchase", group: "invoice", source: "local_purchase" },
  { id: "local_sales", word: "rb_local_sales", group: "invoice", source: "sales_order", local: true },
  { id: "customers_bill", word: "rb_customers_bill", group: "other" },
  { id: "customs_clearing_bill", word: "rb_customs_clearing_bill", group: "other" },
  { id: "shipping_line_bill", word: "rb_shipping_line_bill", group: "other" },
  { id: "trucks_bill", word: "rb_trucks_bill", group: "other" },
  { id: "cash_entry_bills", word: "rb_cash_entry_bills", group: "other" },
];

async function loadBills(type: BillType): Promise<Bill[]> {
  if (type.source === "purchase_order") {
    const res = await fetch("/api/erp/purchases/booking-journal-report?limit=300", { cache: "no-store" }).then((r) => r.json());
    return ((res?.data?.reports ?? []) as Row[]).map(purchaseBooking);
  }
  if (type.source === "sales_order") {
    const res = await apiGet<{ reports: Row[] }>(`/api/erp/sales/booking-journal-report?limit=250${type.local ? "&source=local" : ""}`);
    return (res?.reports ?? []).map(salesBooking);
  }
  if (type.source === "local_purchase") {
    const res = await fetch("/api/erp/purchases/local-purchase", { cache: "no-store" }).then((r) => r.json());
    return ((res?.data?.purchases ?? []) as Row[]).map(localPurchase);
  }
  return [];
}

export function RealBillPrint() {
  const { w, dir } = useStudioWords();
  const T = (k: string, _fb: string) => w(k as StudioWordKey);
  const [typeId, setTypeId] = useState(BILL_TYPES[0].id);
  const type = BILL_TYPES.find((x) => x.id === typeId) ?? BILL_TYPES[0];
  const [bills, setBills] = useState<Bill[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Bill | null>(null);

  useEffect(() => {
    let live = true;
    setBusy(true); setFailed(false); setBills([]); setQ("");
    if (!type.source) { setBusy(false); return () => { live = false; }; }
    loadBills(type).then((b) => { if (live) setBills(b); }).catch(() => { if (live) setFailed(true); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [type]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? bills.filter((b) => `${b.no} ${b.party} ${b.date}`.toLowerCase().includes(t)) : bills).slice(0, 60);
  }, [bills, q]);

  return (
    <section className={s.panel} dir={dir} data-testid="real-bill-print" style={{ marginBottom: 14 }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>{T("rb_title", "Real bill")}</h2>
      <p className={s.quiet} style={{ margin: 0 }}>{T("rb_hint", "Choose a real bill: it opens in its print design with its own data. Print and PDF from there.")}</p>
      <label className={s.f}>{w("rb_template")}
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} data-testid="bill-type-select">
          <optgroup label={w("rb_template")}>
            {BILL_TYPES.filter((x) => x.group === "invoice").map((x) => <option key={x.id} value={x.id}>{w(x.word)}</option>)}
          </optgroup>
          <optgroup label={w("rb_other_bills")}>
            {BILL_TYPES.filter((x) => x.group === "other").map((x) => <option key={x.id} value={x.id}>{w(x.word)}</option>)}
          </optgroup>
        </select>
      </label>
      {type.source && <label className={s.f} style={{ position: "relative" }}>
        <span className="sr-only">{T("rb_search", "Bill no. / party / date")}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T("rb_search", "Bill no. / party / date")} aria-label={T("rb_search", "Bill no. / party / date")} />
        <Search aria-hidden="true" style={{ position: "absolute", insetInlineEnd: 10, top: 10, width: 16, height: 16, opacity: 0.5 }} />
      </label>}
      {!type.source ? (
        <p className={s.note} data-testid="bill-type-pending">{w("rb_pending").replace("{name}", w(type.word))}</p>
      ) : busy ? (
        <p className={s.quiet}><Loader2 className="inline h-4 w-4 animate-spin" aria-hidden="true" /> {T("rb_loading", "Loading bills…")}</p>
      ) : failed ? (
        <p className={s.warn}>{T("rb_failed", "The bills could not be loaded.")}</p>
      ) : shown.length === 0 ? (
        <p className={s.quiet}>{T("rb_none", "No bill found.")}</p>
      ) : (
        <div style={{ display: "grid", gap: 6, maxHeight: 320, overflowY: "auto" }}>
          {shown.map((b) => (
            <button key={b.key} type="button" className={s.b} onClick={() => setOpen(b)} data-testid="real-bill-row"
              style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "2px 10px", textAlign: "start", alignItems: "center", padding: "8px 10px" }}>
              <FileText aria-hidden="true" style={{ gridRow: "span 2" }} />
              <b dir="ltr" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{b.no}</b>
              <span dir="ltr" style={{ fontSize: 12, opacity: 0.75 }}>{b.date}</span>
              <span style={{ fontSize: 12, opacity: 0.8 }}><bdi>{b.party}</bdi></span>
              <span dir="ltr" style={{ fontSize: 12, opacity: 0.8 }}>{b.amount}</span>
            </button>
          ))}
        </div>
      )}
      {open && type.source && (
        <InvoiceDocumentView
          isOpen
          onClose={() => setOpen(null)}
          title={`${w(type.word)} — ${open.no}`}
          source={type.source}
          record={open.record}
          scope={open.scope}
          companyId={open.companyId}
          fullScreen
        />
      )}
    </section>
  );
}
