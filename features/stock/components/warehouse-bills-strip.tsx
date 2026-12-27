"use client";

/**
 * Read-only "Warehouse bills" strip on the stock side (Warehouse Account Register warehouse window, and per lot).
 * Bills are made and paid in Daily Cash Roznamcha → Warehouse Expenses Bill (owner 27-Dec-2026); here they are only shown:
 * bill no., period, lots covered, amount, paid, due, status and "Transferred to ledger ✓ (Roznamcha entry no.)".
 * Amounts stay in each bill's own currency; totals are never added across currencies. No create / pay button here.
 */
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { sumWarehouseBillsByCurrency } from "@/lib/stock/warehouse-bill";
import { dmy } from "@/lib/reports/warehouse-bill-print";

type StripBill = {
  id: string; billNo: string; dateFrom: string; dateTo: string; currency: string; totalAmount: number; paid: number; due: number;
  status: "paid" | "part" | "due"; roznamchaEntryId: string | null; entryNo: string | null; lotRefs: string[];
};

const n2 = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const th = "border border-slate-300 bg-slate-100 px-2 py-1.5 text-start text-[11px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
const td = "border border-slate-300 px-2 py-1.5 align-top text-xs dark:border-slate-700";

export function WarehouseBillsStrip({ warehouseId, lotRef, lang }: { warehouseId: string; lotRef?: string; lang?: string }) {
  const s = useErpScreen("whb", lang);
  const [bills, setBills] = useState<StripBill[] | null>(null);

  useEffect(() => {
    let alive = true;
    apiGet<{ bills: StripBill[] }>(`/api/erp/stock/warehouse-bill?warehouseId=${encodeURIComponent(warehouseId)}&view=bills`)
      .then((r) => { if (alive) setBills(r.bills ?? []); })
      .catch(() => { if (alive) setBills([]); });
    return () => { alive = false; };
  }, [warehouseId]);

  if (bills === null) return null;
  const shown = lotRef ? bills.filter((b) => b.lotRefs.includes(lotRef)) : bills;
  const totals = sumWarehouseBillsByCurrency(shown);

  return (
    <section data-testid="wh-bills-strip" dir={s.dir} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
        <h3 className="m-0 text-sm font-extrabold">{s.t("strip_title", "Warehouse bills")}</h3>
        <span className="text-[11px] font-semibold text-slate-500">{s.t("strip_hint", "made and paid in Daily Cash Roznamcha → Warehouse Expenses Bill")}</span>
        <span className="ms-auto flex flex-wrap gap-2 text-[11px] font-bold">
          {totals.map((t) => (
            <span key={t.currency} className="rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
              {t.currency} · {s.t("k_paid", "Paid")} {n2(t.paid)} · {s.t("k_due", "Due")} <b className={t.due > 0 ? "text-rose-700" : ""}>{n2(t.due)}</b>
            </span>
          ))}
        </span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className={th}>{s.t("th_bill_no", "Bill no.")}</th><th className={th}>{s.t("f_period", "Bill period")}</th>
            <th className={th}>{s.t("strip_lots", "Lots covered")}</th><th className={`${th} text-end`}>{s.t("th_bill_amount", "Bill amount")}</th>
            <th className={`${th} text-end`}>{s.t("k_paid", "Paid")}</th><th className={`${th} text-end`}>{s.t("k_due", "Due")}</th>
            <th className={th}>{s.t("th_status", "Status")}</th><th className={th}>{s.t("strip_ledger", "Ledger")}</th>
          </tr></thead>
          <tbody>
            {shown.length === 0 ? <tr><td className={`${td} text-center text-slate-500`} colSpan={8}>{s.t("bills_empty", "No warehouse bills yet.")}</td></tr> : null}
            {shown.map((b) => (
              <tr key={b.id}>
                <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{b.billNo}</bdi></td>
                <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(b.dateFrom)} – {dmy(b.dateTo)}</bdi></td>
                <td className={`${td} font-mono`}><bdi dir="ltr">{b.lotRefs.join(", ") || "—"}</bdi></td>
                <td className={`${td} whitespace-nowrap text-end font-bold tabular-nums`}>{b.currency} {n2(b.totalAmount)}</td>
                <td className={`${td} text-end tabular-nums`}>{n2(b.paid)}</td>
                <td className={`${td} text-end font-bold tabular-nums ${b.due > 0 ? "text-rose-700" : ""}`}>{n2(b.due)}</td>
                <td className={td}>
                  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold ${b.status === "paid" ? "bg-emerald-100 text-emerald-700" : b.status === "part" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700"}`}>
                    {b.status === "paid" ? s.t("st_paid", "Paid") : b.status === "part" ? s.t("st_part", "Part paid") : s.t("st_due_short", "Due")}
                  </span>
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  {b.roznamchaEntryId ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{s.t("strip_transferred", "Transferred to ledger")} <bdi dir="ltr" className="font-mono">({b.entryNo || "—"})</bdi></span>
                  ) : <span className="text-slate-500">{s.t("strip_not_transferred", "Not transferred yet")}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
