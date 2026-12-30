"use client";

/**
 * Purchase Loading Booking — ONE bill (detail) — owner-approved demo design (26 Dec 2026, "PD").
 * Four detail cards, six money tiles, the bill's TOTAL / LOADED / BALANCE report and the loading history
 * (one row per loading entry, + opens a compact container table). Presentation only: every figure is passed in
 * by LoadDetailsModal (purchase-loading-records-view.tsx); handlers, lane actions and menus are passed as nodes.
 */
import React, { useState, type ReactNode } from "react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import type { ErpScope } from "@/lib/hooks/use-erp-scope";
import { roleLabel, scopeLevel } from "@/components/layout/top-bar-tools";
import type { BillDetailMoney, LoadingShareAmounts } from "@/lib/purchases/loading-bill-detail";
import { LsHead, LsPanel, LsQty, LsSub, LsTableTitle, LsWeight, fmt2, fmtN, lsG1, lsGroupTh, lsTable, lsTd, lsTdN, lsTh, lsThN } from "./loading-statement-chrome";

const DASH = "—";
const money2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? DASH : fmt2(v));

/**
 * The same one-bill design serves the Purchase Loading Booking and the Sales Loading (owner 26 Dec 11:58).
 * `side` only changes the money words (Purchase / Advance paid ↔ Sale amount / Advance received); the layout is the same.
 */
export type PdSide = "purchase" | "sale";
/** The bill money the tables read. BillDetailMoney (purchase) fits as it is; `single` = one currency only (no Final line). */
export type PdMoney = Pick<BillDetailMoney, "purchaseCurrency" | "finalCurrency" | "rateLabel" | "total" | "final" | "paid" | "paidFinal" | "billRemaining" | "billRemainingFinal"> & { single?: boolean };
function moneyWords(lang: string, side: PdSide = "purchase") {
  return side === "sale"
    ? { amount: t(lang, "pd.sale_amount", "Sale amount"), paid: t(lang, "pd.advance_received", "Advance received") }
    : { amount: t(lang, "lsx.col_purchase", "Purchase"), paid: t(lang, "pd.advance_paid", "Advance paid") };
}

/* ------------------------------------------------------------------ role chip */

export function PdRoleChipView({ level, label }: { level: "super" | "country" | "branch"; label: ReactNode }) {
  const dot = level === "super" ? "bg-indigo-600" : level === "country" ? "bg-emerald-600" : "bg-amber-500";
  return (
    <span data-testid="pd-role" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-[5px] text-xs font-bold text-slate-800">
      <i className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />{label}
    </span>
  );
}

/** The logged-in role and scope (same words as the register pages' role dropdown). */
export function PdRoleChip({ lang, scope }: { lang: string; scope: ErpScope }) {
  if (scope.loading) return <span className="inline-block h-[26px] w-40 animate-pulse rounded-full bg-white/30" aria-hidden />;
  const lv = scopeLevel(scope);
  const where = lv === "super_admin"
    ? t(lang, "tb.scope_all_countries", "All Countries (Global)")
    : lv === "country"
      ? `${t(lang, "tb.scope_all_branches", "All branches")}${scope.countryName ? ` — ${scope.countryName}` : ""}`
      : scope.branchDisplayName || scope.cityBranchName || DASH;
  return <PdRoleChipView level={lv === "super_admin" ? "super" : lv === "country" ? "country" : "branch"} label={`${roleLabel(lang, scope)} · ${where}`} />;
}

/* ------------------------------------------------------------------ cards (3: branch & bill · accounts · loading summary) */

export type PdRow = { label: ReactNode; value: ReactNode; tone?: "r" | "b" | "g" | "a"; key?: string };
const TONE = { r: "text-[#b91c1c]", b: "text-[#1d4ed8]", g: "text-[#047857]", a: "text-[#b45309]" } as const;

export function PdCards({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3 [&>*:last-child]:md:col-span-2 [&>*:last-child]:2xl:col-span-1">{children}</div>;
}

function PdCardShell({ title, icon, color, badge, children, testId }: { title: ReactNode; icon?: ReactNode; color: string; badge?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-t-[3px] border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" style={{ borderTopColor: color }}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <h3 className="m-0 flex items-center gap-1.5 break-words text-[12.5px] font-black uppercase tracking-[0.3px] [&_svg]:h-3.5 [&_svg]:w-3.5" style={{ color }}>{icon}{title}</h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

function PdDl({ rows }: { rows: PdRow[] }) {
  return (
    <dl className="m-0 min-w-0">
      {rows.map((r, i) => (
        <div key={r.key ?? i} className="flex items-start justify-between gap-2.5 border-b border-slate-100 px-3 py-[5px] text-[13px] last:border-0 dark:border-slate-800">
          <dt className="max-w-[48%] shrink-0 text-slate-500">{r.label}</dt>
          <dd className={cn("m-0 min-w-0 break-words text-end font-bold text-slate-900 dark:text-slate-100", r.tone && TONE[r.tone])}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Card 1: the bill and branch fields in two columns. */
export function PdBranchCard({ title, icon, left, right, testId }: { title: ReactNode; icon?: ReactNode; left: PdRow[]; right: PdRow[]; testId?: string }) {
  return (
    <PdCardShell title={title} icon={icon} color="#1e3a8a" testId={testId}>
      <div className="grid grid-cols-1 sm:grid-cols-2 sm:[&>dl:first-child]:border-e sm:[&>dl:first-child]:border-slate-100 dark:sm:[&>dl:first-child]:border-slate-800">
        <PdDl rows={left} /><PdDl rows={right} />
      </div>
    </PdCardShell>
  );
}

export type PdAccount = { tag: "DR" | "CR"; title: ReactNode; code: string; name: string; line: string; extra?: ReactNode };

/** Card 2: Purchase account (DR) and Sales account (CR). */
export function PdAccountsCard({ title, icon, accounts, testId }: { title: ReactNode; icon?: ReactNode; accounts: PdAccount[]; testId?: string }) {
  return (
    <PdCardShell title={title} icon={icon} color="#0f766e" testId={testId}>
      <div>
        {accounts.map((a) => (
          <div key={a.tag} className="flex items-start gap-2.5 border-b border-slate-100 px-3 py-2.5 last:border-0 dark:border-slate-800">
            <span className={cn("mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-black text-white", a.tag === "DR" ? "bg-[#b91c1c]" : "bg-[#1d4ed8]")}>{a.tag}</span>
            <div className="min-w-0 flex-1">
              <b className="block text-[13px] text-slate-900 dark:text-slate-100">{a.title}</b>
              <p className="m-0 break-words text-[13px] text-[#1d4ed8]"><b dir="ltr">{a.code || "—"}</b> · {a.name || "—"}</p>
              <small className="block break-words text-[11.5px] text-slate-500">{a.line || "—"}</small>
              {a.extra}
            </div>
          </div>
        ))}
      </div>
    </PdCardShell>
  );
}

/** Card 3: Contract · Loaded · Remaining with a progress bar. */
export function PdSummaryCard({ title, icon, badge, figures, pct, children, testId }: {
  title: ReactNode; icon?: ReactNode; badge?: ReactNode; pct: number; testId?: string; children?: ReactNode;
  figures: Array<{ label: ReactNode; value: ReactNode; note: ReactNode; color: string }>;
}) {
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return (
    <PdCardShell title={title} icon={icon} badge={badge} color="#7c3aed" testId={testId}>
      <div className="grid grid-cols-3 gap-2 px-3 pt-2.5">
        {figures.map((f, i) => (
          <div key={i} className="min-w-0 border-s-[3px] ps-2" style={{ borderColor: f.color }}>
            <small className="block break-words text-[10.5px] font-extrabold uppercase text-slate-500">{f.label}</small>
            <b className="block break-words text-[20px] font-extrabold leading-tight tabular-nums" style={{ color: f.color }} dir="ltr">{f.value}</b>
            <i className="block break-words text-[11.5px] not-italic text-slate-500">{f.note}</i>
          </div>
        ))}
      </div>
      <div className="mx-3 mb-2 mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><i className="block h-full bg-[linear-gradient(90deg,#2563eb,#059669)]" style={{ width: `${p}%` }} /></div>
      {children ? <div className="space-y-1 border-t border-slate-100 px-3 py-2 dark:border-slate-800">{children}</div> : null}
    </PdCardShell>
  );
}

/* ------------------------------------------------------------------ amounts */

function AmountCell({ v, f, cur, fin, tone, className, testId, single, rowSpan }: { v: number | null; f: number | null; cur: string; fin: string; tone?: string; className?: string; testId?: string; single?: boolean; rowSpan?: number }) {
  return (
    <td className={cn(lsTdN, className)} data-testid={testId} rowSpan={rowSpan}>
      <div className={cn("font-extrabold", tone)} dir="ltr">{money2(v)} {v != null ? <span className="text-[10.5px] font-bold text-slate-500">{cur}</span> : null}</div>
      {single ? null : <small className="block text-[11.5px] font-bold text-[#047857]" dir="ltr">{f == null ? DASH : `${fmt2(f)} ${fin}`}</small>}
    </td>
  );
}

/* ------------------------------------------------------------------ current bill loading report */

type QtyW = { qty: number; gross: number; net: number };
/** One goods line of the bill report. Purchase passes one line through the single props; Sales passes every booking line. */
export type PdBillLine = { goodsName: string; size: string; brand: string; hsCode: string; origin: string; unit: string; total: QtyW; loaded: QtyW; balance: QtyW };

/**
 * The bill's TOTAL / LOADED / BALANCE row, plus AMOUNT (WHOLE BILL) — owner change 26 Dec 10:53: the bill money sits in this
 * table (not in a separate row of tiles): Purchase (final below), Advance paid, Remaining (= bill remaining). No "Advance (N%)"
 * column (owner 10:55): a bill reaches loading only after its advance is paid, so Advance + Advance paid would be double.
 */
export function PdBillReport({ lang, title, note, goodsCount, goodsName = "", size = "", brand = "", hsCode = "", origin = "", unit = "", total, loaded, balance, money, side, lines, testId = "bill-loading-report" }: {
  lang: string; title: ReactNode; note: ReactNode; goodsCount: number; goodsName?: string; size?: string; brand?: string; hsCode?: string; origin?: string; unit?: string;
  total?: QtyW; loaded?: QtyW; balance?: QtyW; money: PdMoney; side?: PdSide; lines?: PdBillLine[]; testId?: string;
}) {
  const g1Th = cn(lsGroupTh, lsG1);
  const cur = money.purchaseCurrency;
  const fin = money.finalCurrency;
  const final = t(lang, "lsx.col_final", "Final");
  const words = moneyWords(lang, side);
  const zero = { qty: 0, gross: 0, net: 0 };
  const rows: PdBillLine[] = lines && lines.length ? lines : [{ goodsName, size, brand, hsCode, origin, unit, total: total || zero, loaded: loaded || zero, balance: balance || zero }];
  const span = rows.length > 1 ? rows.length : undefined;
  const sub = (s: ReactNode) => (money.single ? undefined : s);
  return (
    <div data-testid={testId}>
      <LsPanel>
        <LsTableTitle title={title} count={`${goodsCount} ${t(lang, "pd.goods_count", "goods")}`}
          chips={<span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs text-slate-600">{note}</span>} />
        <div className="overflow-x-auto">
          <table className={cn(lsTable, "min-w-[1320px]")}>
            <thead>
              <tr>
                <th colSpan={5} className={cn(lsGroupTh, "bg-[#e0e7ff]")} />
                <th colSpan={2} className={cn(g1Th, "bg-[#e0e7ff] text-slate-800")}>{t(lang, "lsx.g_total", "Total")}</th>
                <th colSpan={2} className={cn(g1Th, "bg-[#dbeafe] text-[#1d4ed8]")}>{t(lang, "lsx.g_loaded", "Loaded")}</th>
                <th colSpan={2} className={cn(g1Th, "bg-[#fee2e2] text-[#b91c1c]")}>{t(lang, "lsx.g_balance", "Balance")}</th>
                <th colSpan={3} className={cn(g1Th, "bg-[#fef3c7] text-[#b45309]")}>{t(lang, "pd.g_amount_bill", "Amount (whole bill)")}</th>
              </tr>
              <tr>
                <th className={lsTh}>{t(lang, "lsx.col_sr", "SR#")}</th>
                <th className={lsTh}>{t(lang, "pd.goods_name", "Goods name")}</th>
                <th className={lsTh}>{t(lang, "pd.size", "Size")}</th>
                <th className={lsTh}>{t(lang, "pd.brand", "Brand")}</th>
                <LsHead label={t(lang, "pd.hs_code", "HS code")} sub={t(lang, "pd.origin", "Origin")} />
                {[0, 1, 2].map((k) => (
                  <React.Fragment key={k}>
                    <LsHead numeric className={lsG1} label={t(lang, "lsx.col_quantity", "Quantity")} sub={t(lang, "lsx.col_packing", "Packing")} />
                    <LsHead numeric label={t(lang, "lsx.col_gross", "Gross weight")} sub={t(lang, "lsx.col_net_kg", "Net weight (kg)")} />
                  </React.Fragment>
                ))}
                <LsHead numeric className={lsG1} label={words.amount} sub={sub(money.final == null ? final : `${final} · ${t(lang, "pd.rate", "Rate")} ${money.rateLabel}`)} />
                <LsHead numeric label={words.paid} sub={sub(final)} />
                <LsHead numeric label={t(lang, "lsx.col_remaining", "Remaining")} sub={sub(final)} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="bg-white dark:bg-slate-900">
                  <td className={lsTd}><b>{String(i + 1).padStart(2, "0")}</b></td>
                  <td className={cn(lsTd, "min-w-[130px]")}><b className="block">{r.goodsName || DASH}</b></td>
                  <td className={cn(lsTd, "min-w-[90px]")}>{r.size || DASH}</td>
                  <td className={cn(lsTd, "min-w-[90px]")}>{r.brand || DASH}</td>
                  <td className={cn(lsTd, "whitespace-nowrap")}><b className="block" dir="ltr">{r.hsCode || DASH}</b><LsSub>{r.origin || DASH}</LsSub></td>
                  <LsQty qty={r.total.qty} unit={r.unit} className={lsG1} />
                  <LsWeight gross={r.total.gross} net={r.total.net} />
                  <LsQty qty={r.loaded.qty} unit={r.unit} tone="blue" className={lsG1} extra={i === 0 ? <span data-testid="bill-loaded-qty" hidden>{fmtN(r.loaded.qty)}</span> : undefined} />
                  <LsWeight gross={r.loaded.gross} net={r.loaded.net} tone="blue" />
                  <LsQty qty={r.balance.qty} unit={r.unit} tone={r.balance.qty > 0 ? "red" : "green"} className={lsG1} extra={i === 0 ? <span data-testid="bill-remaining-qty" hidden>{fmtN(r.balance.qty)}</span> : undefined} />
                  <LsWeight gross={r.balance.gross} net={r.balance.net} tone={r.balance.qty > 0 ? "red" : "green"} />
                  {i === 0 ? (
                    <>
                      <AmountCell v={money.total} f={money.final} cur={cur} fin={fin} className={lsG1} testId="pd-bill-purchase" single={money.single} rowSpan={span} />
                      <AmountCell v={money.paid} f={money.paidFinal} cur={cur} fin={fin} tone="text-[#047857]" testId="pd-bill-paid" single={money.single} rowSpan={span} />
                      <AmountCell v={money.billRemaining} f={money.billRemainingFinal} cur={cur} fin={fin} tone="text-[#b91c1c]" testId="pd-bill-remaining" single={money.single} rowSpan={span} />
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </LsPanel>
    </div>
  );
}

/* ------------------------------------------------------------------ loading history */

/** One goods line: name, "Size · Brand", HS code, origin. */
export type PdGoods = { name: string; sizeBrand: string; hs: string; origin: string };
export type PdContainer = { id: string; no: string; size: string; seal: string; goods: PdGoods[]; qty: number; gross: number; net: number; amounts: LoadingShareAmounts; menu?: ReactNode };

export type PdEntry = {
  /** loaded but not transferred yet: the row stays red until it is */
  untransferred?: boolean;
  key: string;
  serial: string;
  date: string;
  /** shown in the entry's own columns; the shipper is in the goods table already */
  shipper?: string;
  importer?: string; exporter?: string; notify?: string;
  /** when the Remaining payment is due: date and days from today (negative = overdue) */
  remainingDate?: string; remainingDays?: number | null;
  /** distinct goods of the entry's containers (several = mixed loading) */
  goods: PdGoods[];
  bl: string;
  blDate: string;
  vessel: string;
  qty: number;
  gross: number;
  net: number;
  amounts: LoadingShareAmounts;
  loadCountry: string; loadPort: string; loadDate: string;
  recCountry: string; recPort: string; recDate: string;
  containers: PdContainer[];
  select?: ReactNode;
  lane: ReactNode;
  location: ReactNode;
  next: ReactNode;
  actions: ReactNode;
  testId?: string;
};

function PlaceCell({ country, port, date, className }: { country: string; port: string; date: string; className?: string }) {
  return (
    <td className={cn(lsTd, "whitespace-nowrap", className)}>
      <b className="block text-[12.5px]">{country || DASH}</b>
      <LsSub>{port || DASH}</LsSub>
      <small className="mt-0.5 block text-[11.5px] font-bold text-slate-700 dark:text-slate-300"><span aria-hidden>📅 </span><span dir="ltr">{date || DASH}</span></small>
    </td>
  );
}

export function PdHistory({ lang, title, unit, money, entries, headerButtons, footer, empty, initialOpen, side, testId = "loading-history" }: {
  lang: string; title: ReactNode; unit: string; money: PdMoney; entries: PdEntry[];
  headerButtons?: ReactNode; footer?: ReactNode; empty: ReactNode; initialOpen?: string[]; side?: PdSide; testId?: string;
}) {
  const words = moneyWords(lang, side);
  const single = money.single;
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries((initialOpen || []).map((k) => [k, true])));
  const cur = money.purchaseCurrency;
  const fin = money.finalCurrency;
  const lq = entries.reduce((s, e) => s + e.qty, 0);
  const lg = entries.reduce((s, e) => s + e.gross, 0);
  const ln = entries.reduce((s, e) => s + e.net, 0);
  const lp = entries.reduce((s, e) => s + (e.amounts.purchase ?? 0), 0);
  const final = t(lang, "lsx.col_final", "Final");
  const chip = "rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs text-slate-600 [&_b]:text-slate-900";
  const g1Th = cn(lsGroupTh, lsG1);
  return (
    <div data-testid={testId}>
      <LsPanel>
        <LsTableTitle title={title} count={<span data-testid="history-count">{entries.length} {t(lang, "lsx.loadings", "loadings")}</span>}
          chips={<>
            <span className={chip}>{t(lang, "lsx.g_loaded", "Loaded")} <b dir="ltr">{fmtN(lq)} {unit}</b></span>
            <span className={chip}>{t(lang, "pd.gross_net", "Gross / Net")} <b dir="ltr">{fmtN(lg)} / {fmtN(ln)} kg</b></span>
            <span className={chip}>{words.amount} <b dir="ltr">{money.total == null ? DASH : `${fmt2(lp)} ${cur}`}</b></span>
            {headerButtons}
          </>} />
        {footer}
        <div className="overflow-x-auto">
          <table className={cn(lsTable, "min-w-[1700px]")}>
            <thead>
              <tr>
                <th colSpan={7} className={cn(lsGroupTh, "bg-[#e0e7ff]")} />
                <th colSpan={2} className={cn(g1Th, "bg-[#ecfeff] text-[#0e7490]")}>{t(lang, "lsx.g_shipping", "Shipping")}</th>
                <th colSpan={2} className={cn(g1Th, "bg-[#e0e7ff] text-slate-800")}>{t(lang, "lsx.g_loaded", "Loaded")}</th>
                <th colSpan={4} className={cn(g1Th, "bg-[#fef3c7] text-[#b45309]")}>{t(lang, "pd.g_amount_this", "Amount (this loading)")}</th>
                <th colSpan={2} className={cn(g1Th, "bg-[#e0e7ff] text-slate-800")}>{t(lang, "lsx.g_route", "Route")}</th>
                <th colSpan={4} className={cn(g1Th, "bg-[#e0e7ff]")} />
              </tr>
              <tr>
                <th className={cn(lsTh, "w-[64px]")} />
                <LsHead label={t(lang, "pd.loading_serial", "Loading serial")} sub={t(lang, "lsx.col_loading_date", "Loading date")} />
                <th className={lsTh}>{t(lang, "pd.importer", "Importer")}</th>
                <th className={lsTh}>{t(lang, "pd.exporter", "Exporter")}</th>
                <th className={lsTh}>{t(lang, "pd.notify_party", "Notify party")}</th>
                <LsHead label={t(lang, "pd.goods_name", "Goods name")} sub={t(lang, "pd.size_brand", "Size · Brand")} />
                <LsHead label={t(lang, "pd.hs_code", "HS code")} sub={t(lang, "pd.origin", "Origin")} />
                <LsHead className={lsG1} label={t(lang, "lsx.col_bl_no", "B/L no.")} sub={t(lang, "pd.bl_date_vessel", "B/L date · Vessel")} />
                <th className={lsThN}>{t(lang, "lsx.containers_cap", "Containers")}</th>
                <LsHead numeric className={lsG1} label={t(lang, "lsx.col_quantity", "Quantity")} sub={t(lang, "lsx.col_packing", "Packing")} />
                <LsHead numeric label={t(lang, "lsx.col_gross", "Gross weight")} sub={t(lang, "lsx.col_net_kg", "Net weight (kg)")} />
                <LsHead numeric className={lsG1} label={words.amount} sub={single ? undefined : final} />
                <LsHead numeric label={words.paid} sub={single ? undefined : final} />
                <LsHead numeric label={t(lang, "lsx.col_remaining", "Remaining")} sub={single ? undefined : final} />
                <LsHead label={t(lang, "pd.remaining_date", "Remaining date")} />
                <LsHead className={lsG1} label={t(lang, "lsx.col_loading_country", "Loading country")} sub={t(lang, "lsx.col_loading_port_date", "Loading port · Loading date")} />
                <LsHead label={t(lang, "lsx.col_received_country", "Received country")} sub={t(lang, "lsx.col_received_port_date", "Received port · Received date")} />
                <th className={cn(lsTh, lsG1)}>{t(lang, "plr.col_lane_status", "Lane Status")}</th>
                <th className={lsTh}>{t(lang, "plr.col_location", "Current Location")}</th>
                <th className={lsTh}>{t(lang, "plr.col_next_action", "Next Action")}</th>
                <th className={lsTh}>{t(lang, "common.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.length ? entries.map((e) => {
                const isOpen = Boolean(open[e.key]);
                return (
                  <React.Fragment key={e.key}>
                    <tr className={e.untransferred ? "bg-rose-50 shadow-[inset_4px_0_0_#e11d48] hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/60" : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"} data-untransferred={e.untransferred ? "true" : undefined} data-testid={e.testId}>
                      <td className={cn(lsTd, "text-center")}>
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" data-testid="pd-expand" aria-expanded={isOpen}
                            aria-label={isOpen ? t(lang, "pd.hide_containers", "Hide containers") : t(lang, "pd.show_containers", "Show containers")}
                            title={isOpen ? t(lang, "pd.hide_containers", "Hide containers") : t(lang, "pd.show_containers", "Show containers")}
                            onClick={() => setOpen((o) => ({ ...o, [e.key]: !o[e.key] }))}
                            className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[7px] border border-slate-300 bg-white font-black text-[#1d4ed8] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900">
                            {isOpen ? "−" : "+"}
                          </button>
                          {e.select}
                        </div>
                      </td>
                      <td className={cn(lsTd, "whitespace-nowrap")}><b className="block text-[#1d4ed8]" dir="ltr">{e.serial || DASH}</b><LsSub><span dir="ltr">{e.date || DASH}</span></LsSub></td>
                      <td className={cn(lsTd, "min-w-[120px]")} title={e.importer || ""} data-testid="row-importer"><b className="break-words">{e.importer || DASH}</b></td>
                      <td className={cn(lsTd, "min-w-[120px]")} title={e.exporter || ""} data-testid="row-exporter"><b className="break-words">{e.exporter || DASH}</b></td>
                      <td className={cn(lsTd, "min-w-[100px]")} title={e.notify || ""} data-testid="row-notify"><b className="break-words">{e.notify || t(lang, "pd.no_notify", "No")}</b></td>
                      <td className={cn(lsTd, "min-w-[130px] whitespace-nowrap")}>
                        {e.goods.length > 1 ? (
                          <><b className="block text-[#b45309]">{t(lang, "pd.mixed", "Mixed")} · {e.goods.length} {t(lang, "pd.goods_count", "goods")}</b>{e.goods.map((g, k) => <LsSub key={k}>{g.name || DASH}</LsSub>)}</>
                        ) : (<><b className="block">{e.goods[0]?.name || DASH}</b><LsSub>{e.goods[0]?.sizeBrand || DASH}</LsSub></>)}
                      </td>
                      <td className={cn(lsTd, "whitespace-nowrap")}>
                        {e.goods.length > 1
                          ? e.goods.map((g, k) => <small key={k} className="block text-[11.5px]"><b dir="ltr">{g.hs || DASH}</b> · {g.origin || DASH}</small>)
                          : (<><b className="block" dir="ltr">{e.goods[0]?.hs || DASH}</b><LsSub>{e.goods[0]?.origin || DASH}</LsSub></>)}
                      </td>
                      <td className={cn(lsTd, lsG1, "whitespace-nowrap")} data-testid="row-bl"><b className="block" dir="ltr">{e.bl || DASH}</b><LsSub><span dir="ltr">{e.blDate || DASH}</span></LsSub><LsSub>{e.vessel || DASH}</LsSub></td>
                      <td className={lsTdN}><div className="text-[13.5px] font-extrabold">{e.containers.length}</div><small className="block text-[11.5px] text-slate-500">{t(lang, "lsx.containers", "containers")}</small></td>
                      <LsQty qty={e.qty} unit={unit} className={lsG1} />
                      <LsWeight gross={e.gross} net={e.net} />
                      <AmountCell v={e.amounts.purchase} f={e.amounts.final} cur={cur} fin={fin} className={lsG1} single={single} />
                      <AmountCell v={e.amounts.paid} f={e.amounts.paidFinal} cur={cur} fin={fin} tone="text-[#047857]" single={single} />
                      <AmountCell v={e.amounts.remaining} f={e.amounts.remainingFinal} cur={cur} fin={fin} tone="text-[#b91c1c]" single={single} />
                      <td className={cn(lsTd, "whitespace-nowrap")} data-testid="row-remaining-date">
                        <b className="block" dir="ltr"><span aria-hidden>📅 </span>{e.remainingDate || DASH}</b>
                        {e.remainingDays == null ? null : (
                          <LsSub>{e.remainingDays === 0 ? t(lang, "pd.due_today", "due today") : e.remainingDays > 0
                            ? t(lang, "pd.days_left", "in {n} days").replace("{n}", String(e.remainingDays))
                            : t(lang, "pd.days_overdue", "{n} days overdue").replace("{n}", String(-e.remainingDays))}</LsSub>
                        )}
                      </td>
                      <PlaceCell country={e.loadCountry} port={e.loadPort} date={e.loadDate} className={lsG1} />
                      <PlaceCell country={e.recCountry} port={e.recPort} date={e.recDate} />
                      <td className={cn(lsTd, lsG1)} data-testid="row-lane-status">{e.lane}</td>
                      <td className={cn(lsTd, "min-w-[120px]")} data-testid="row-location">{e.location}</td>
                      <td className={cn(lsTd, "min-w-[120px] text-[12px]")} data-testid="row-next">{e.next}</td>
                      <td className={lsTd}>{e.actions}</td>
                    </tr>
                    {isOpen ? (
                      <tr className="bg-slate-50 dark:bg-slate-900/60" data-testid="pd-containers">
                        {/* owner 26-Dec-2026: the container entries start under the B/L column, next to it */}
                        <td colSpan={7} className="bg-slate-50 dark:bg-slate-900/60" />
                        <td colSpan={14} className="bg-slate-50 px-2.5 py-2 dark:bg-slate-900/60">
                          <table className="w-auto border-collapse text-[12px] [&_td]:whitespace-nowrap [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1.5 [&_th]:whitespace-nowrap [&_th]:border [&_th]:border-slate-300 [&_th]:bg-[#e0e7ff] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-[11px] [&_th]:font-extrabold dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700 dark:[&_th]:bg-slate-800">
                            <thead>
                              <tr>
                                <th className="text-start">#</th>
                                <th className="text-start">{t(lang, "pd.container_no", "Container no.")}</th>
                                <th className="text-start">{t(lang, "pd.size", "Size")}</th>
                                <th className="text-start">{t(lang, "pd.seal_no", "Seal no.")}</th>
                                <th className="text-start">{t(lang, "pd.goods_name", "Goods name")}<small className="block text-[10px] font-bold text-slate-500">{t(lang, "pd.size_brand", "Size · Brand")}</small></th>
                                <th className="text-start">{t(lang, "pd.hs_code", "HS code")}<small className="block text-[10px] font-bold text-slate-500">{t(lang, "pd.origin", "Origin")}</small></th>
                                <th className="text-end">{t(lang, "lsx.col_quantity", "Quantity")}</th>
                                <th className="text-end">{t(lang, "lsx.col_gross", "Gross weight")}</th>
                                <th className="text-end">{t(lang, "pd.net_weight", "Net weight")}</th>
                                <th className="text-end">{words.amount} ({cur})</th>
                                {single ? null : <th className="text-end">{final} ({fin})</th>}
                                <th className="text-end">{words.paid}</th>
                                <th className="text-end">{t(lang, "lsx.col_remaining", "Remaining")}</th>
                                <th aria-label={t(lang, "common.actions", "Actions")} />
                              </tr>
                            </thead>
                            <tbody>
                              {e.containers.map((c, k) => (
                                <tr key={c.id} className="bg-white dark:bg-slate-900" data-testid={`history-row-${c.no || c.id}`}>
                                  <td>{k + 1}</td>
                                  <td data-testid="row-container"><b dir="ltr"><span aria-hidden>📦 </span>{c.no || DASH}</b></td>
                                  <td dir="ltr">{c.size || DASH}</td>
                                  <td dir="ltr">{c.seal || DASH}</td>
                                  <td>{c.goods.map((g, j) => <div key={j} className={cn(j > 0 && "mt-1")}><b className="block">{g.name || DASH}</b><small className="block text-[11px] text-slate-500">{g.sizeBrand || DASH}</small></div>)}</td>
                                  <td>{c.goods.map((g, j) => <div key={j} className={cn(j > 0 && "mt-1")}><b dir="ltr">{g.hs || DASH}</b> · {g.origin || DASH}</div>)}</td>
                                  <td className="text-end tabular-nums" dir="ltr"><b>{fmtN(c.qty)}</b> {unit}</td>
                                  <td className="text-end tabular-nums" dir="ltr">{fmtN(c.gross)}</td>
                                  <td className="text-end tabular-nums" dir="ltr">{fmtN(c.net)}</td>
                                  <td className="text-end tabular-nums" dir="ltr"><b>{money2(c.amounts.purchase)}</b></td>
                                  {single ? null : <td className="text-end tabular-nums text-[#047857]" dir="ltr">{money2(c.amounts.final)}</td>}
                                  <td className="text-end tabular-nums text-[#047857]" dir="ltr">{money2(c.amounts.paid)}</td>
                                  <td className="text-end tabular-nums text-[#b91c1c]" dir="ltr"><b>{money2(c.amounts.remaining)}</b></td>
                                  <td className="text-center">{c.menu}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              }) : (
                <tr><td colSpan={21} className="px-4 py-8 text-center text-xs font-semibold text-slate-500">{empty}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </LsPanel>
    </div>
  );
}
