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
import type { BrandingScope } from "@/lib/reports/resolve-document-branding";
import { useStudioWords } from "../use-studio";
import type { StudioWordKey } from "@/lib/i18n/office-studio";
import s from "../office-studio.module.css";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- register rows are the APIs' loose JSON, as in the registers
type Row = Record<string, any>;
type Bill = { key: string; no: string; party: string; date: string; amount: string; record: Row; scope: BrandingScope; companyId: string | null };

const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("en-GB") : "—");

/** The same record the Purchase Booking register hands to the invoice view. */
function purchaseBooking(r: Row): Bill {
  const form = r.form_data?.form || {};
  const record = {
    ...r, id: r.id, created_at: r.created_at || r.createdAt || r.bookingDate || null,
    purchase_order_no: r.purchaseBookingOrderNumber || r.purchase_order_no, purchase_contract_no: r.purchaseContractNo || r.purchase_contract_no,
    currency_code: r.currency || r.finalCurrency || r.currency_code, exchange_rate: r.exchange_rate,
    country_id: form.countryId ?? null, country_branch_id: form.countryBranchId ?? null, city_branch_id: form.cityBranchId ?? null,
    country_name: r.countryName, branch_name: r.branchName, form_data: r.form_data,
  };
  return {
    key: `pb:${r.id}`, no: String(record.purchase_order_no || "—"), party: String(r.supplierName || form.supplierName || "—"), date: day(record.created_at),
    amount: [r.finalCurrency || r.currency, r.finalAmount ?? r.totalAmount].filter((x) => x != null && x !== "").join(" "), record,
    scope: { countryId: form.countryId || null, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null, countryName: r.countryName || null, branchName: r.branchName || null },
    companyId: form.purchaseCompanyId || null,
  };
}

/** The same record the Sales Booking register hands to the invoice view. */
function salesBooking(r: Row): Bill {
  const form = r.form_data?.form || {};
  const record = r.order_date !== undefined ? r : {
    ...r, id: r.id, created_at: r.createdAt || r.bookingDate || null, sales_order_no: r.salesBookingOrderNumber || r.sales_order_no,
    sales_contract_no: r.sales_contract_no, currency_code: r.currency || r.finalCurrency, exchange_rate: r.exchange_rate,
    country_id: form.countryId ?? null, country_branch_id: r.countryBranchId ?? form.countryBranchId ?? null, city_branch_id: r.cityBranchId ?? form.cityBranchId ?? null,
    country_name: r.countryName, branch_name: r.branchName, customer_name: r.customerName, form_data: r.form_data,
  };
  return {
    key: `sb:${r.id}`, no: String(record.sales_order_no || r.salesBookingOrderNumber || "—"), party: String(r.customerName || "—"), date: day(record.created_at),
    amount: [r.finalCurrency || r.currency, r.finalAmount ?? r.totalAmount].filter((x) => x != null && x !== "").join(" "), record,
    scope: { countryId: form.countryId || null, countryBranchId: r.countryBranchId ?? form.countryBranchId ?? null, cityBranchId: r.cityBranchId ?? form.cityBranchId ?? null, countryName: r.countryName || null, branchName: r.branchName || null },
    companyId: form.salesCompanyId || null,
  };
}

/** A Local Purchase row is already the record the invoice view takes. */
function localPurchase(r: Row): Bill {
  return {
    key: `lp:${r.id}`, no: String(r.journal_serial_no || r.manual_bill_no || r.bill_no || r.serial_no || "—"), party: String(r.supplier_name || r.supplierName || "—"),
    date: day(r.purchase_date || r.created_at), amount: [r.currency || r.currency_code, r.final_amount ?? r.total_amount].filter((x) => x != null && x !== "").join(" "), record: r,
    scope: { countryId: r.country_id || null, countryBranchId: r.country_branch_id || null, cityBranchId: r.city_branch_id || null, countryName: r.country_name || r.countryName || null, branchName: r.branch_name || r.branchName || null },
    companyId: null,
  };
}

const SOURCES: Array<{ id: InvoiceSource; word: string; fb: string }> = [
  { id: "purchase_order", word: "rb_purchase_booking", fb: "Purchase Booking" },
  { id: "local_purchase", word: "rb_local_purchase", fb: "Local Purchase" },
  { id: "sales_order", word: "rb_sales_booking", fb: "Sales Booking" },
];

async function loadBills(source: InvoiceSource): Promise<Bill[]> {
  if (source === "purchase_order") {
    const res = await fetch("/api/erp/purchases/booking-journal-report?limit=300", { cache: "no-store" }).then((r) => r.json());
    return ((res?.data?.reports ?? []) as Row[]).map(purchaseBooking);
  }
  if (source === "sales_order") {
    const res = await apiGet<{ reports: Row[] }>("/api/erp/sales/booking-journal-report?limit=250");
    return (res?.reports ?? []).map(salesBooking);
  }
  const res = await fetch("/api/erp/purchases/local-purchase", { cache: "no-store" }).then((r) => r.json());
  return ((res?.data?.purchases ?? []) as Row[]).map(localPurchase);
}

export function RealBillPrint() {
  const { w, dir } = useStudioWords();
  const T = (k: string, _fb: string) => w(k as StudioWordKey);
  const [source, setSource] = useState<InvoiceSource>("purchase_order");
  const [bills, setBills] = useState<Bill[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Bill | null>(null);

  useEffect(() => {
    let live = true;
    setBusy(true); setFailed(false); setBills([]);
    loadBills(source).then((b) => { if (live) setBills(b); }).catch(() => { if (live) setFailed(true); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [source]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? bills.filter((b) => `${b.no} ${b.party} ${b.date}`.toLowerCase().includes(t)) : bills).slice(0, 60);
  }, [bills, q]);

  return (
    <section className={s.panel} dir={dir} data-testid="real-bill-print" style={{ marginBottom: 14 }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>{T("rb_title", "Real bill")}</h2>
      <p className={s.quiet} style={{ margin: 0 }}>{T("rb_hint", "Choose a real bill: it opens in its print design with its own data. Print and PDF from there.")}</p>
      <div className={s.seg} role="tablist">
        {SOURCES.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={source === x.id} className={s.b} onClick={() => setSource(x.id)}>{T(x.word, x.fb)}</button>
        ))}
      </div>
      <label className={s.f} style={{ position: "relative" }}>
        <span className="sr-only">{T("rb_search", "Bill no. / party / date")}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T("rb_search", "Bill no. / party / date")} aria-label={T("rb_search", "Bill no. / party / date")} />
        <Search aria-hidden="true" style={{ position: "absolute", insetInlineEnd: 10, top: 10, width: 16, height: 16, opacity: 0.5 }} />
      </label>
      {busy ? (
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
      {open && (
        <InvoiceDocumentView
          isOpen
          onClose={() => setOpen(null)}
          title={`${T(SOURCES.find((x) => x.id === source)?.word ?? "", SOURCES.find((x) => x.id === source)?.fb ?? "")} — ${open.no}`}
          source={source}
          record={open.record}
          scope={open.scope}
          companyId={open.companyId}
          fullScreen
        />
      )}
    </section>
  );
}
