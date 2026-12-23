"use client";

/**
 * Purchase / Sales Expenses — the expense bills of ONE source bill shown as numbers 1 2 3 … and "n times"
 * (owner design v3, 23-Dec-2026). A click on a number opens a small list: where each bill went (its credit account,
 * or the agent's branch), type, serial, date, amount, posted or saved, and the total. A number inside the list opens
 * that expense bill. Display only: nothing here saves or posts.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t as uiT } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

export type TxLinkedBill = {
  id: string; serialNo: string; kind: string | null; billDate?: string | null; createdAt?: string | null;
  currency?: string | null; posted?: boolean; total?: number; toName?: string | null; branchName?: string | null;
};

type Screen = { t: (k: string, fb: string) => string; lang: string; dir: "ltr" | "rtl" };

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB") : "—");

export function timesLabel(s: Screen, n: number) {
  return n === 1 ? s.t("tx_time_1", "1 time") : s.t("tx_times_n", "{n} times").replace("{n}", String(n));
}

export function ExpenseTxNumbers({ s, billNo, bills, onOpenBill, testId = "row-tx-numbers" }: {
  s: Screen; billNo: string | null; bills: TxLinkedBill[]; onOpenBill: (id: string) => void; testId?: string;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [active, setActive] = useState(0);
  const pop = useRef<HTMLDivElement>(null);
  const kindLabel = (k: string | null) => uiT(s.lang as SupportedLanguage, `ebl.kind_${k || "other"}` as never, (k || "other").replace(/_/g, " "));

  useEffect(() => {
    if (!pos) return;
    const close = (e: MouseEvent) => { if (pop.current && !pop.current.contains(e.target as Node)) setPos(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPos(null); };
    const gone = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", gone, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", gone, true); };
  }, [pos]);

  if (bills.length === 0) {
    return <span className="inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-extrabold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" data-testid={`${testId}-none`}>{timesLabel(s, 0)}</span>;
  }

  const open = (i: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const w = Math.min(440, window.innerWidth - 16);
    setActive(i);
    setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 40), left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) });
  };
  const currency = bills.find((b) => b.currency)?.currency ?? "";
  const total = bills.reduce((a, b) => a + Number(b.total || 0), 0);

  return (
    <span className="inline-flex flex-nowrap items-center gap-1 whitespace-nowrap" data-testid={testId}>
      {bills.map((b, i) => (
        <button
          key={b.id}
          type="button"
          onClick={(e) => open(i, e.currentTarget)}
          aria-label={`${i + 1} · ${kindLabel(b.kind)} · ${b.serialNo}`}
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-violet-600 text-[11.5px] font-extrabold underline underline-offset-2 ${pos && active === i ? "bg-violet-600 text-white" : "bg-white text-violet-700 hover:bg-violet-50 dark:bg-slate-900 dark:text-violet-300"}`}
          dir="ltr"
        >
          {i + 1}
        </button>
      ))}
      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-extrabold text-violet-700 dark:bg-violet-950/50 dark:text-violet-200">{timesLabel(s, bills.length)}</span>
      {pos && typeof document !== "undefined" && createPortal(
        <div
          ref={pop}
          role="dialog"
          dir={s.dir}
          data-testid="tx-numbers-popover"
          style={{ position: "fixed", top: pos.top, left: pos.left, width: "min(440px, calc(100vw - 16px))", zIndex: 1000 }}
          className="max-h-[70vh] overflow-y-auto rounded-2xl border-[1.5px] border-violet-300 bg-white p-3.5 text-start text-[12.5px] shadow-2xl dark:border-violet-800 dark:bg-slate-900"
        >
          <p className="mb-2 text-[13px] font-extrabold text-slate-900 dark:text-slate-100">
            <bdi dir="ltr">{billNo || "—"}</bdi> · {s.t("tx_went_to", "expense bills — went to:")}
          </p>
          {bills.map((b, i) => (
            <div key={b.id} className={`grid grid-cols-[30px_1fr_auto] items-center gap-x-2.5 gap-y-0.5 border-t border-slate-100 py-2 dark:border-slate-800 ${active === i ? "bg-violet-50/70 dark:bg-violet-950/30" : ""}`}>
              <button
                type="button"
                onClick={() => { setPos(null); onOpenBill(b.id); }}
                title={s.t("tx_open_bill", "Open this expense bill")}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-violet-600 text-[11.5px] font-extrabold underline ${active === i ? "bg-violet-600 text-white" : "bg-white text-violet-700 dark:bg-slate-900"}`}
                dir="ltr"
              >
                {i + 1}
              </button>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                → <bdi>{b.toName || (b.branchName ? `${s.t("tx_agent", "Agent")} · ${b.branchName}` : kindLabel(b.kind))}</bdi>
                <span className="ms-1 text-[11px] font-semibold text-slate-500">· {kindLabel(b.kind)}{b.branchName && b.toName ? ` · ${b.branchName}` : ""}</span>
              </span>
              <b className="font-mono tabular-nums" dir="ltr">{b.total == null ? "—" : money(Number(b.total))}</b>
              <span className="col-start-2 text-[10.5px] text-slate-500" dir="auto">
                <bdi dir="ltr" className="font-mono">{b.serialNo || "—"}</bdi> · <bdi dir="ltr">{day(b.billDate ?? b.createdAt)}</bdi> · {b.posted ? s.t("tx_posted", "Posted ✓") : s.t("tx_saved", "Saved")}
              </span>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t-2 border-violet-200 pt-2 font-extrabold text-violet-700 dark:border-violet-800 dark:text-violet-300">
            <span>{s.t("tx_total", "Total")} · {timesLabel(s, bills.length)}</span>
            <span className="font-mono tabular-nums" dir="ltr">{currency} {money(total)}</span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">{s.t("tx_click_number", "Click a number → opens that expense bill")}</p>
        </div>,
        document.body
      )}
    </span>
  );
}
