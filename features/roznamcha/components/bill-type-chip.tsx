"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { CurrencyName } from "@/components/i18n/currency-name";
import { useState } from "react";
import Link from "next/link";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/** P-B = Booking Purchase, P-L = Local Purchase; null for every other kind of entry. */
export function purchaseBillType(row: any): { code: "P-B" | "P-L"; billNo: string; href: string } | null {
  const local = row?.source_module === "local_purchase";
  if (!local && row?.source_transaction_type !== "purchase_booking_transfer") return null;
  const billNo = row.source_reference_no || row.reference_no || "-";
  const id = encodeURIComponent(row.source_transaction_id || "");
  const href = !id ? "" : local
    ? `/dashboard/purchase/local-purchase?edit=${id}`
    : `/dashboard/purchase/new-purchase-booking-order?id=${id}&purchaseOrderNo=${encodeURIComponent(billNo)}`;
  return { code: local ? "P-L" : "P-B", billNo, href };
}

const money = (value: unknown) => Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The bill type and number in the Type column; hover to peek, click to pin the bill card. */
export function BillTypeChip({ row, lang }: { row: any; lang: SupportedLanguage }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const bill = purchaseBillType(row);
  if (!bill) return null;
  const local = bill.code === "P-L";
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const purchase = row.local_purchase;
  const posted = (row.roznamcha_lines || []).reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
  const currency = purchase?.local_currency || row.roznamcha_lines?.[0]?.currency || "";
  const open = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 260), left: Math.max(8, Math.min(r.left, window.innerWidth - 300)) });
  };
  const close = () => { setPinned(false); setPos(null); };
  const facts: Array<[string, string]> = [
    [tt("crm.th_branch", "Branch"), [row.city_branches?.name || row.country_branches?.name, row.countries?.name].filter(Boolean).join(" · ")],
    ...(purchase ? ([
      [tt("lent.v_goods", "Goods"), purchase.goods_name || ""],
      [tt("plr.unknown_supplier", "Supplier"), purchase.supplier_name || ""],
      [tt("lent.v_quantity", "Quantity"), [purchase.numbers ? Number(purchase.numbers).toLocaleString("en-US") : "", purchase.quantity_name].filter(Boolean).join(" ")],
    ] as Array<[string, string]>) : []),
    [tt("lpw.posted_by", "Posted By"), row.profiles?.full_name || ""],
  ];

  return (
    <span className="inline-block" onMouseLeave={() => { if (!pinned) setPos(null); }}>
      <button
        type="button"
        data-testid="bill-type-chip"
        aria-expanded={Boolean(pos)}
        onMouseEnter={(e) => open(e.currentTarget)}
        onClick={(e) => { if (pinned) { close(); return; } open(e.currentTarget); setPinned(true); }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white py-0.5 pe-2 ps-0.5 shadow-sm hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
      >
        <span className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black text-white ${local ? "bg-teal-600" : "bg-indigo-600"}`} dir="ltr">{bill.code}</span>
        <bdi dir="ltr" className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">{bill.billNo}</bdi>
      </button>
      {pos && (
        <div role="dialog" data-testid="bill-type-card" style={{ position: "fixed", top: pos.top, left: pos.left }} className="z-50 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white text-start shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className={`flex items-center justify-between px-3 py-2 text-white ${local ? "bg-teal-600" : "bg-indigo-600"}`}>
            <span className="text-[11px] font-black">{local ? tt("cj.lpBill", "Local Purchase Bill") : tt("tax_einv.cat_booking_purchase", "Booking Purchase")}</span>
            <span className="flex items-center gap-2">
              <bdi dir="ltr" className="font-mono text-[11px] font-bold">{bill.billNo}</bdi>
              <button type="button" aria-label="×" onClick={close} className="cursor-pointer text-sm font-black leading-none">×</button>
            </span>
          </div>
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="text-[10px] font-bold uppercase text-slate-400">{local ? tt("comv.bill_total_label", "Bill Total") : tt("lpw.col_amount", "Amount")}</div>
            <bdi dir="ltr" className="font-mono text-base font-black text-slate-900 dark:text-white"><CurrencyName code={currency} /> {money(purchase?.final_cost ?? posted)}</bdi>
          </div>
          <dl className="space-y-1 px-3 py-2 text-[11px]">
            {facts.filter(([, value]) => value).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-slate-400">{label}</dt>
                <dd className="whitespace-normal break-words font-semibold text-slate-700 dark:text-slate-200" title={value}>{value}</dd>
              </div>
            ))}
          </dl>
          {bill.href && (
            <Link href={bill.href as never} className="block border-t border-slate-100 px-3 py-2 text-center text-[11px] font-black text-blue-600 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800">
              {tt("bexp.btn_open_bill", "Open Bill")}
            </Link>
          )}
        </div>
      )}
    </span>
  );
}
