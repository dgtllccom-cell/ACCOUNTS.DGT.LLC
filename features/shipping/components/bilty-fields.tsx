"use client";

/** Step 4 of the Truck Entry: what the route bilty and the freight bilty need beyond the entry itself. Empty fields show what will be printed. */
import { Plus, Printer, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { openBiltyPrint } from "@/lib/reports/bilty-print-window";
import { biltyFacts, type Bilty, type BiltyHead, type BiltyKind } from "@/lib/shipping/bilty";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm } from "@/lib/shipping/transport-entries";

const box = "h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-[12px] text-slate-900 placeholder:text-slate-500 dark:border-slate-700 dark:bg-[#0d1627] dark:text-slate-100";
const cap = "grid min-w-0 gap-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400";

export function BiltyButtons({ lang, bilty, form, goods, className }: { lang: string; bilty: Bilty; form: EntryForm; goods: readonly BlGoodsItem[]; className: string }) {
  return <>{([["route", "Route Bilty"], ["freight", "Freight Bilty"]] as Array<[BiltyKind, string]>).map(([k, en]) => (
    <button key={k} type="button" data-testid={`bilty-${k}`} className={className} onClick={() => void openBiltyPrint(k, lang as never, bilty, form, goods)}><Printer className="h-3.5 w-3.5" />{t(lang, `bilty.${k}` as never, en)}</button>
  ))}</>;
}

export function BiltyFields({ lang, value: b, onChange, form, goods }: { lang: string; value: Bilty; onChange: (next: Bilty) => void; form: EntryForm; goods: readonly BlGoodsItem[] }) {
  const w = (k: string, en: string) => t(lang, `bilty.${k}` as never, en), x = biltyFacts(b, form, goods), set = (p: Partial<Bilty>) => onChange({ ...b, ...p }), head = (p: Partial<BiltyHead>) => set({ head: { ...b.head, ...p } });
  const field = (k: "routeNo" | "freightNo" | "date" | "sender" | "receiver" | "warehouse" | "phone" | "truckName" | "remarks" | "advance", label: string, o: { type?: string; ltr?: boolean } = {}) => (
    <label className={cap}>{label}<input data-testid={`bilty-in-${k}`} type={o.type ?? "text"} dir={o.ltr && b[k] ? "ltr" : undefined} value={b[k]} placeholder={k === "advance" ? "0" : String(x[k] ?? "") || undefined} onChange={(e) => set({ [k]: e.target.value } as Partial<Bilty>)} className={box} /></label>
  );
  const line = (i: number, p: Partial<Bilty["expenses"][number]>) => set({ expenses: b.expenses.map((e, k) => (k === i ? { ...e, ...p } : e)) });
  return (
    <div className="space-y-2.5" data-testid="bilty-fields">
      <div className="grid grid-cols-2 gap-1.5">
        {field("routeNo", w("bilty_no", "Bilty No."), { ltr: true })}{field("freightNo", w("summary_no", "Summary No."), { ltr: true })}
        {field("date", w("leave_date", "Departure date"), { type: "date" })}{field("truckName", w("truck_name", "Company name written on the truck"))}
        {field("sender", w("sender", "Sender of the goods"))}{field("receiver", w("receiver", "Receiver of the goods"))}
        {field("warehouse", w("unload_warehouse", "Unloading warehouse"))}{field("phone", w("phones", "Phone numbers"), { ltr: true })}
      </div>
      <fieldset className="grid min-w-0 gap-1.5 rounded-lg border border-slate-200 p-2 dark:border-slate-800">
        <legend className="px-1 text-xs font-bold text-slate-800 dark:text-slate-200">{w("freight", "Freight Bilty")}</legend>
        {goods.length ? x.lines.map((l) => (
          <div key={l.id} className="grid gap-1 rounded-md bg-slate-50 p-1.5 dark:bg-slate-900">
            <span className="text-[12px] font-bold text-slate-900 dark:text-slate-100">{l.goods} · <bdi>{l.quantity.toLocaleString("en-US")} {l.unit}</bdi></span>
            <div className="grid grid-cols-2 gap-1.5">
              <label className={cap}>{w("per_bag", "Freight per bag")}<input data-testid="bilty-fare" type="number" min={0} step="any" value={b.fares[l.id] ?? ""} placeholder="0" onChange={(e) => set({ fares: { ...b.fares, [l.id]: e.target.value } })} className={box} /></label>
              <label className={cap}>{w("owner", "Owner of the goods")}<input value={b.owners[l.id] ?? ""} placeholder={l.owner || undefined} onChange={(e) => set({ owners: { ...b.owners, [l.id]: e.target.value } })} className={box} /></label>
            </div>
          </div>
        )) : <p className="m-0 text-xs font-semibold text-slate-600 dark:text-slate-400">{w("need_goods", "Write the goods in step 3 first.")}</p>}
        <div className="grid grid-cols-2 gap-1.5">
          {field("advance", w("advance", "Advance freight"), { type: "number" })}
          <label className={cap}>{w("currency", "Currency")}<select value={b.currency} onChange={(e) => set({ currency: e.target.value })} className={box}>{["PKR", "AFN", "USD", "AED"].map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <p className="m-0 flex flex-wrap justify-between gap-2 text-[12px] font-bold text-slate-900 dark:text-slate-100" data-testid="bilty-total"><span>{w("total_freight", "Total freight")}: <bdi dir="ltr">{x.freight.toLocaleString("en-US")} {b.currency}</bdi></span><span className="text-rose-700 dark:text-rose-300">{w("left", "Freight left to pay")}: <bdi dir="ltr">{x.left.toLocaleString("en-US")} {b.currency}</bdi></span></p>
      </fieldset>
      <fieldset className="grid min-w-0 gap-1.5 rounded-lg border border-slate-200 p-2 dark:border-slate-800">
        <legend className="px-1 text-xs font-bold text-slate-800 dark:text-slate-200">{w("expenses", "Expenses on the way")}</legend>
        {b.expenses.map((e, i) => (
          <div key={i} className="grid grid-cols-[1fr_110px_32px] gap-1.5">
            <input aria-label={w("expense", "Expense")} placeholder={w("expense", "Expense")} value={e.name} onChange={(ev) => line(i, { name: ev.target.value })} className={box} />
            <input aria-label={w("amount", "Amount")} placeholder={w("amount", "Amount")} type="number" min={0} step="any" value={e.amount} onChange={(ev) => line(i, { amount: ev.target.value })} className={box} />
            <button type="button" aria-label={t(lang, "common.delete" as never, "Delete")} onClick={() => set({ expenses: b.expenses.filter((_, k) => k !== i) })} className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 text-rose-700 hover:bg-rose-50 dark:border-slate-700"><X className="h-4 w-4" /></button>
          </div>
        ))}
        <button type="button" data-testid="bilty-add-expense" onClick={() => set({ expenses: [...b.expenses, { name: "", amount: "" }] })} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-blue-300 text-xs font-bold text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"><Plus className="h-4 w-4" />{w("add_expense", "Add an expense")}</button>
      </fieldset>
      {field("remarks", w("remarks", "Remarks"))}
      <details className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200">{w("letterhead", "Top of the paper (company, offices, phones)")}</summary>
        <p className="m-0 mt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">{w("head_hint", "Leave it empty to print the company of the branch.")}</p>
        <div className="mt-1.5 grid gap-1.5">
          <label className={cap}>{w("company_en", "Company name (English)")}<input dir="ltr" value={b.head.name} onChange={(e) => head({ name: e.target.value })} className={box} /></label>
          <label className={cap}>{w("company_ur", "Company name (Urdu)")}<input dir="rtl" value={b.head.nameLocal} onChange={(e) => head({ nameLocal: e.target.value })} className={box} /></label>
          <label className={cap}>{w("offices", "Offices, one on each line")}<textarea dir="rtl" rows={2} value={b.head.offices} onChange={(e) => head({ offices: e.target.value })} className={`${box} h-auto py-1.5`} /></label>
          <label className={cap}>{w("head_phones", "Phone numbers, one on each line")}<textarea data-testid="bilty-phones" dir="ltr" rows={4} value={b.head.phones} onChange={(e) => head({ phones: e.target.value })} className={`${box} h-auto py-1.5`} /></label>
          <label className={cap}>{w("line", "Line under the name")}<input value={b.head.line} onChange={(e) => head({ line: e.target.value })} className={box} /></label>
          <label className={cap}>{w("mark", "Trade mark behind the table")}<input value={b.head.mark} onChange={(e) => head({ mark: e.target.value })} className={box} /></label>
        </div>
      </details>
      <div className="grid grid-cols-2 gap-1.5"><BiltyButtons lang={lang} bilty={b} form={form} goods={goods} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2 text-xs font-bold text-white hover:bg-slate-900" /></div>
    </div>
  );
}
