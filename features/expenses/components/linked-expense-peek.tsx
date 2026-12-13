"use client";

import { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Line = {
  id: string;
  grandAmount: number;
  postingStatus: string;
  expenseBill: { id: string; serialNo: string } | null;
  expenseAccount: { code: string | null; name: string | null } | null;
  counterAccount: { code: string | null; name: string | null } | null;
};
type Item = { key: string; expenseBillId: string | null; serialNo: string; total: number; posted: boolean; dr: string; cr: string };

const account = (a: Line["expenseAccount"]) => (a ? [a.code, a.name].filter(Boolean).join(" — ") : "—");

/** The "(2)" beside a bill's expense total: lists each expense bill with its debit and credit accounts. */
export function LinkedExpensePeek({ billId, count, s, onOpen }: {
  billId: string;
  count: number;
  s: { dir: "rtl" | "ltr"; t: (key: string, fallback: string) => string };
  onOpen: (expenseBillId?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [currency, setCurrency] = useState("");
  const [failed, setFailed] = useState(false);
  const closing = useRef<number | undefined>(undefined);

  async function load() {
    setFailed(false);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${billId}/drilldown`);
      const body = await res.json();
      if (!res.ok || !body?.ok) throw new Error("load failed");
      const byBill = new Map<string, Item>();
      for (const l of (body.data.expenseLines || []) as Line[]) {
        const key = l.expenseBill?.id ?? l.id;
        const item = byBill.get(key) ?? {
          key, expenseBillId: l.expenseBill?.id ?? null, serialNo: l.expenseBill?.serialNo || "—",
          total: 0, posted: true, dr: account(l.expenseAccount), cr: account(l.counterAccount)
        };
        item.total += Number(l.grandAmount || 0);
        item.posted = item.posted && l.postingStatus === "posted";
        byBill.set(key, item);
      }
      setCurrency(body.data.functionalCurrency || "");
      setItems([...byBill.values()]);
    } catch {
      setFailed(true);
    }
  }

  const show = () => {
    window.clearTimeout(closing.current);
    if (!open) { setOpen(true); void load(); }
  };
  // a short delay lets the pointer travel from the count into the list
  const hideSoon = () => { closing.current = window.setTimeout(() => setOpen(false), 200); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" onMouseEnter={show} onMouseLeave={hideSoon} onClick={(e) => { e.preventDefault(); show(); }}
          className="ms-1 rounded px-1 text-[11px] font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:bg-blue-50 dark:text-blue-300">
          ({count})
        </button>
      </PopoverTrigger>
      <PopoverContent dir={s.dir} onMouseEnter={show} onMouseLeave={hideSoon} onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-80 max-w-[calc(100vw-1rem)] p-1 text-start font-sans">
        <div className="px-2 py-1 text-[11px] font-bold text-slate-500">{s.t("dd_s_expenses", "Related Expense Bills")}</div>
        {failed && <div className="px-2 py-2 text-xs text-rose-600">{s.t("dd_not_found", "Bill not found.")}</div>}
        {!failed && !items && <div className="px-2 py-2 text-xs text-slate-500">{s.t("loading", "Loading…")}</div>}
        {!failed && items?.map((item) => (
          <button key={item.key} type="button" onClick={() => { setOpen(false); onOpen(item.expenseBillId ?? undefined); }}
            className="block w-full rounded-md border-t border-slate-100 px-2 py-1.5 text-start text-xs font-normal hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800">
            <span className="flex justify-between gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <span dir="ltr" className="font-mono">{item.serialNo}</span>
              <bdi className="font-mono">{currency} {item.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</bdi>
            </span>
            <span className="block text-emerald-700">{s.t("dd_col_dr", "DR Account (Debit)")}: <bdi>{item.dr}</bdi></span>
            <span className="block text-rose-700">{s.t("dd_col_cr", "CR Account (Credit)")}: <bdi>{item.cr}</bdi></span>
            {!item.posted && <span className="block text-amber-700">{s.t("posting_unposted", "Not posted")}</span>}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
