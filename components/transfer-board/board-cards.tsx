"use client";

/** Three small cards of the transfer lists: bills, payment, and countries → branches → the branch's own bills (owner, 31 Dec 2026). */
import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { countryFlag, type BreakdownRow, type MoneyLine, type RegisterLevel } from "@/components/registers/register-chrome";
import { mf, nf } from "@/lib/bill-check/sections";

const DOT = { green: "bg-emerald-600", red: "bg-red-600", amber: "bg-amber-600", blue: "bg-blue-600", violet: "bg-violet-600" } as const;
export type CardCount = { key: string; label: string; count: number; dot: keyof typeof DOT; on?: boolean; pick?: () => void };
const box = "min-w-0 rounded-lg border border-t-[3px] border-[#c3cedd] bg-white px-3 pb-1.5 pt-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const Big = ({ lines, pick, red }: { lines: MoneyLine[]; pick: "amount" | "balance"; red?: boolean }) => (
  <strong className={`ms-auto text-end text-[15px] font-bold leading-5 tabular-nums ${red ? "text-[#b42318] dark:text-red-400" : "text-slate-900 dark:text-white"}`} dir="ltr">
    {lines.length ? lines.map((l) => <span key={l.currency} className="block">{l.currency} {mf(l[pick])}</span>) : "—"}
  </strong>
);
function Counts({ items }: { items: CardCount[] }) {
  return <>{items.map((c) => c.pick
    ? <button key={c.key} type="button" aria-pressed={c.on} onClick={c.pick} className={`inline-flex min-h-6 items-center gap-1.5 hover:underline ${c.on ? "font-bold underline" : ""}`}><i className={`h-2 w-2 rounded-full ${DOT[c.dot]}`} />{c.label} <b>{nf(c.count)}</b></button>
    : <span key={c.key} className="inline-flex min-h-6 items-center gap-1.5"><i className={`h-2 w-2 rounded-full ${DOT[c.dot]}`} />{c.label} <b>{nf(c.count)}</b></span>)}</>;
}

export function BoardCards({ bills, lines, stages, netKg, paid, view, rows, title, onPick, onBack, backLabel }: {
  bills: number; lines: MoneyLine[]; stages: CardCount[]; netKg: number; paid: CardCount[];
  view: RegisterLevel; rows: BreakdownRow[]; title: string; onPick?: (key: string) => void; onBack?: () => void; backLabel?: string;
}) {
  const s = useErpScreen("jbc");
  const [find, setFind] = useState("");
  const list = useMemo(() => rows.filter((r) => r.label.toLowerCase().includes(find.trim().toLowerCase())), [rows, find]);
  const total = lines.reduce((t, l) => t + l.amount, 0), done = lines.reduce((t, l) => t + l.paid, 0);
  const one = lines.length === 1 && total > 0 ? `, ${Math.round((done / total) * 100)}% ${s.t("paid_pct", "paid")}` : "";
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-2.5 print:hidden" data-testid="tpb-cards">
      <section className={box} style={{ borderTopColor: "#2563eb" }} data-testid="tpb-summary">
        <div className="flex flex-wrap items-baseline gap-x-2"><b className="text-[12.5px]">{s.t("bill_summary", "Bill summary")}</b><span className="text-slate-600 dark:text-slate-300">{nf(bills)} {s.t("bills", "bills")}</span><Big lines={lines} pick="amount" /></div>
        <div className="flex flex-wrap gap-x-3.5"><Counts items={stages} /><span className="inline-flex min-h-6 items-center gap-1.5">{s.t("net_weight", "Net weight")} <b dir="ltr">{nf(netKg)} KG</b></span></div>
      </section>
      <section className={box} style={{ borderTopColor: "#d97706" }} data-testid="tpb-status">
        <div className="flex flex-wrap items-baseline gap-x-2"><b className="text-[12.5px]">{s.t("payment", "Payment")}</b><span className="text-slate-600 dark:text-slate-300">{s.t("balance", "Balance")}{one}</span><Big lines={lines} pick="balance" red /></div>
        <div className="flex flex-wrap gap-x-3.5"><span className="inline-flex min-h-6 items-center gap-1.5">{s.t("paid", "Paid")} <b dir="ltr">{lines.map((l) => `${l.currency} ${mf(l.paid)}`).join(" · ") || "—"}</b></span><Counts items={paid} /></div>
      </section>
      <section className={box} style={{ borderTopColor: "#7c3aed" }} data-testid="tpb-breakdown">
        <div className="flex flex-wrap items-center gap-x-2"><b className="text-[12.5px]">{title}</b>
          {onBack ? <button type="button" onClick={onBack} className="ms-auto min-h-6 font-semibold text-blue-700 hover:underline dark:text-blue-300">← {backLabel}</button>
            : rows.length > 3 ? <input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label={s.t("find", "Search")} placeholder={s.t("find", "Search")} className="!ms-auto !h-6 !min-h-0 w-32 rounded border border-slate-300 bg-white !px-2 !py-0 !text-[11.5px] text-slate-900" /> : null}</div>
        <div className="-mx-1.5 mt-px max-h-[78px] overflow-y-auto">
          {list.length ? list.map((r) => {
            const inside = <>{view === "super" ? <span aria-hidden>{countryFlag(r.label)}</span> : null}<span className="flex-1 text-start"><bdi>{r.label}</bdi></span><span className="text-end text-[#0d5132] dark:text-emerald-300" dir="ltr">{r.lines.map((l) => `${l.currency} ${mf(l.balance)}`).join(" · ") || "—"}</span><span className="min-w-[22px] rounded-full bg-[#e4e9fb] px-1.5 text-center text-[#1b2660]">{nf(r.bills)}</span></>;
            return onPick ? <button key={r.key} type="button" onClick={() => { setFind(""); onPick(r.key); }} className="flex min-h-[26px] w-full items-center gap-1.5 rounded px-1.5 font-semibold hover:bg-indigo-50 dark:hover:bg-slate-800">{inside}<ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden /></button>
              : <div key={r.key} className="flex min-h-[26px] items-center gap-1.5 px-1.5 font-semibold">{inside}</div>;
          }) : <p className="px-1.5 py-1 text-slate-600">—</p>}
        </div>
      </section>
    </div>
  );
}
