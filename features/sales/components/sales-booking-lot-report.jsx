"use client";

/** Lot Report under the entry form: how much the lot holds, how much of it is sold (this booking included) and what is left. */
import React, { useEffect, useMemo, useState } from "react";
import { Boxes } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { lotBalance } from "@/lib/sales/booking-options";
import { SbkCard } from "./sales-booking-shell";

// the stock lists a goods line can come from (same groups as Step 2)
const GROUP_SOURCES = { warehouse: ["warehouse_all"], booking: ["booking"], export: ["export_all"], endorse: ["endorse"], journal: ["journal"] };

/** One row per lot of the bill. */
export function lotsOfBill(goodsEntries = []) {
  const lots = new Map();
  for (const item of goodsEntries) {
    const no = item.lotNo || item.itemId;
    if (!no) continue;
    const row = lots.get(no) || { no, goods: item.goodsName || item.productName || "", unit: item.qtyName || item.unit || "", group: GROUP_SOURCES[item.stockGroup] ? item.stockGroup : "warehouse", source: item.lotSource || "", own: 0, leftAtPick: null };
    row.own += Number(item.qtyNo ?? item.quantity) || 0;
    if (Number(item.lotAvailableQty) > 0) row.leftAtPick = Number(item.lotAvailableQty);
    lots.set(no, row);
  }
  return [...lots.values()];
}

async function readLot(row, orderId, lang) {
  // a Local Sales line knows the exact list its lot came from
  for (const source of row.source ? [row.source] : GROUP_SOURCES[row.group]) {
    const qs = new URLSearchParams({ source, q: row.no, limit: "50", lang });
    if (orderId) qs.set("excludeOrderId", orderId);
    const res = await fetch(`/api/erp/sales/available-lots?${qs}`, { credentials: "same-origin" });
    const json = await res.json().catch(() => null);
    const hit = res.ok ? (json?.data?.lots ?? []).filter((l) => l.lotNo === row.no) : [];
    if (hit.length) return { total: hit.reduce((n, l) => n + (Number(l.totalQty ?? l.availableQty) || 0), 0), sold: hit.reduce((n, l) => n + (Number(l.soldQty) || 0), 0) };
  }
  return null;
}

export function SbkLotReport({ goodsEntries = [], lang, orderId = "", posted = false }) {
  const lots = useMemo(() => lotsOfBill(goodsEntries), [goodsEntries]);
  const key = lots.map((l) => `${l.source || l.group}:${l.no}`).join("|");
  const [stock, setStock] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    // a posted booking is already inside the stock figures; an open one is left out there and added below
    void Promise.all(lots.map(async (row) => [row.no, await readLot(row, posted ? "" : orderId, lang).catch(() => null)]))
      .then((list) => { if (live) setStock(Object.fromEntries(list)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, orderId, posted, lang]);
  if (!lots.length) return null;
  const qty = (value, unit) => (value == null ? "—" : `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ""}`);
  return (
    <SbkCard testId="sbk-lot-report" title={t(lang, "sbk.lot_report")} icon={Boxes} className="print:hidden">
      <div className="-mx-4 -my-3 divide-y divide-slate-200 dark:divide-slate-700">
        {lots.map((row) => {
          const found = stock[row.no];
          // stock no longer lists a lot that is used up: fall back to what was left when the line was picked
          const figures = found ? { total: found.total, ...lotBalance({ total: found.total, sold: found.sold, own: row.own, posted }) }
            : { total: null, sold: row.own, balance: row.leftAtPick == null ? null : Math.max(0, row.leftAtPick - row.own) };
          return (
            <dl key={row.no} data-testid="sbk-lot-row" className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {[
                ["sbk.col_lot", <bdi key="n" className="break-all font-mono">{row.no}</bdi>],
                ["sbk.col_goods", <bdi key="g">{row.goods || "—"}</bdi>],
                ["sbk.lot_total", <bdi key="t">{qty(figures.total, row.unit)}</bdi>],
                ["sbk.lot_sold", <bdi key="s">{qty(figures.sold, row.unit)}</bdi>],
                ["sbk.lot_balance", <bdi key="b" data-testid="sbk-lot-balance" className="text-base text-blue-700 dark:text-blue-300">{qty(figures.balance, row.unit)}</bdi>],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-1.5">
                  <dt className="shrink-0 font-semibold text-slate-600 dark:text-slate-300">{t(lang, label)}</dt>
                  <dd className="min-w-0 text-end font-bold text-slate-900 dark:text-slate-100">{value}</dd>
                </div>
              ))}
            </dl>
          );
        })}
      </div>
    </SbkCard>
  );
}
