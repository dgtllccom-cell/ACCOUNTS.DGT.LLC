"use client";

import React, { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateHeader } from "@/lib/i18n/table-headers";
import { localizeUom } from "@/lib/i18n/uom";
import { RgBranchOrUser, RgHead, RgMoney, RgSub, rgGroupTh, rgNum, rgTd } from "@/components/design/register-cells";
import { isMarkedBill, MARKED_ROW } from "@/features/journal/components/marked-bill";
import { localPaymentRow, type LocalPlace } from "@/lib/journal/local-payment-row";
import { postedBillFigures, postedBillKey, type PostedBill } from "@/lib/journal/posted-payment-summary";
import { calculatePaymentDueTracking } from "@/lib/services/payment-due-tracking";
import { useSalesLoadings } from "@/lib/sales/use-sales-loadings";
import { LocalLoadedChip } from "@/components/design/journey-cells";
import { localLoaded } from "@/lib/journal/bill-journey";
import type { LoadingRecord } from "@/lib/sales/loading-workflow";

const money = (v: number | null) => (v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const qty = (v: number) => (v ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "—");
const day = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10).split("-").reverse().join("/") : v || "—");
const BLUE = "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100";

/**
 * Local Purchase and Local Sales: one payment list for Advance, Credit, Remaining, History and Final (owner, 1-Jan-2027), in the design of the
 * Remaining list: bill, accounts, goods, money, loading and receiving, payment status; every payment of a bill stands under it.
 */
export function LocalPaymentRegister({ side, rows, lang, level, mode, postedByKey, firstNumber = 1, markedBill = "", loading, empty, branchOf, onOpen, onPay, actions, extra, onRow, salesLoadings }: {
  side: "purchase" | "sales"; rows: any[]; lang: string; level: "super" | "country" | "branch"; mode: string;
  postedByKey?: ReadonlyMap<string, PostedBill>; firstNumber?: number; markedBill?: string; loading?: boolean; empty?: string;
  branchOf: (row: any) => { code?: string; name?: string; path?: string; userCode?: string; userName?: string };
  onOpen: (row: any) => void;
  /** Local Sales: the saved loadings, when the page already has them */ salesLoadings?: readonly LoadingRecord[];
  /** the + button; null when nothing can be paid on this bill here */
  onPay: (row: any) => (() => void) | null;
  /** the row's own ⋮ menu, as it was */
  actions: (row: any) => React.ReactNode;
  /** opened under the bill, e.g. the full history with its receipt prints */
  extra?: (row: any) => React.ReactNode; onRow?: (row: any) => void;
}) {
  const s = useErpScreen("lpr", lang), g = (key: string, english: string) => s.tGlobal(key, english);
  const sales = side === "sales";
  const own = useSalesLoadings(sales && !salesLoadings, "local"), loadings = salesLoadings ?? own;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const condition = (key: string) => {
    const k = key.toLowerCase();
    return k.includes("credit") ? s.t("c_credit", "Credit") : k.includes("advance") ? s.t("c_advance", "Advance") : k.includes("remaining") ? s.t("c_remaining", "Remaining") : k.includes("final") ? s.t("c_final", "Final") : k.includes("cash") ? s.t("c_cash", "Cash") : k.includes("invoice") ? s.t("c_invoice", "Invoice") : key ? translateHeader(s.lang, key) : "—";
  };
  const how = (key: string) => ({
    warehouse_transfer: g("ls.dt_warehouse", "Warehouse transfer"), loading: g("ls.dt_loading", "Loading"), direct: g("ls.dt_direct", "Direct delivery"), pickup: g("ls.dt_pickup", "Customer pickup"),
    customer_wh: g("ls.dto_customer_wh", "Customer warehouse"), our_wh: g("ls.dto_our_wh", "Our warehouse"), port_other: g("ls.dto_port_other", "Port / other"), warehouse: g("ls.dt_warehouse", "Warehouse transfer"),
  } as Record<string, string>)[key] ?? (key ? translateHeader(s.lang, key) : "");
  const place = (p: LocalPlace) => {
    const where = p.place === "Purchase location" ? g("gtj.purchase_location", "Purchase location") : p.place, first = how(p.how);
    if (!first && !where && !p.detail && !p.date) return <span className="text-slate-500">—</span>;
    return <><b className="block">{first || where}</b>{first && where && <RgSub><bdi>{where}</bdi></RgSub>}{p.detail && <RgSub><bdi dir="ltr">{p.detail}</bdi></RgSub>}{p.date && <RgSub><bdi dir="ltr">{day(p.date)}</bdi></RgSub>}</>;
  };
  // the loading place and the loading date are always answered: a dash says that they were not saved
  const loadingPlace = (p: LocalPlace) => <>{place({ ...p, date: "" , ...(p.place || p.how ? {} : { place: p.detail ? "—" : "" }) })}<RgSub><bdi dir="ltr">{p.date ? day(p.date) : "—"}</bdi></RgSub></>;
  const account = (label: string, name: string, no: string) => <span className="block [&+span]:mt-1"><small className="block text-[10.5px] font-semibold text-slate-500">{label}</small><b><bdi>{name || no || "—"}</bdi></b>{name && no && <RgSub><bdi dir="ltr">{no}</bdi></RgSub>}</span>;
  const columns = 14;
  return (
    <table data-no-cards data-testid="local-payment-register" dir={s.dir} className="w-full min-w-[1180px] border-collapse text-xs [&_th]:!whitespace-normal [&_td]:!whitespace-normal [&_td]:!px-1.5 [&_th]:!px-1.5">
      <thead>
        <tr>
          <th colSpan={4} className={cn(rgGroupTh, BLUE)}>{g("rg.g_general", "General")}</th>
          <th colSpan={3} className={cn(rgGroupTh, "bg-[#dbeafe] text-[#1d4ed8]")}>{g("rg.g_goods", "Goods")}</th>
          <th colSpan={3} className={cn(rgGroupTh, "bg-[#fef3c7] text-[#92400e]")}>{g("rg.g_money", "Money")}</th>
          <th colSpan={2} className={cn(rgGroupTh, BLUE)}>{g("rp.g_route", "Route")}</th>
          <th colSpan={2} className={cn(rgGroupTh, "bg-[#fee2e2] text-[#b91c1c]")}>{g("rp.g_pay_status", "Payment status")}</th>
        </tr>
        <tr>
          <RgHead label={g("rg.col_sr", "SR#")} />
          <RgHead label={s.t("bill_no", "Bill no.")} sub={g("rg.sub_date", "Date")} />
          {level === "branch" ? <RgHead label={g("rg.col_user", "User")} sub={g("rg.sub_user", "Code · Name")} /> : <RgHead label={g("rg.col_branch", "Branch")} />}
          <RgHead label={g("rg.col_accounts", "Accounts")} sub={sales ? s.t("sub_acc_s", "Customer · sales account") : s.t("sub_acc_p", "Supplier · purchase account")} />
          <RgHead label={g("rg.col_goods", "Goods name")} sub={g("rp.sub_goods", "Size · Brand · HS · Origin")} />
          <RgHead numeric label={g("rg.col_qty", "Quantity")} sub={g("rg.sub_unit", "Unit")} />
          <RgHead numeric label={g("rg.col_gross", "Gross weight")} sub={g("rg.sub_net", "Net weight (kg)")} />
          <RgHead numeric label={s.t("bill_amount", "Bill amount")} />
          <RgHead numeric label={sales ? s.t("received", "Received") : s.t("paid", "Paid")} />
          <RgHead numeric label={s.t("balance", "Balance")} />
          <RgHead label={s.t("loading", "Loading")} />
          <RgHead label={s.t("receiving", "Receiving")} />
          <RgHead label={s.t("pay_type", "Payment type")} sub={s.t("due_date", "Due date")} />
          <RgHead label={g("rg.col_actions", "Actions")} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const r = localPaymentRow(row, side, loadings), posted = postedByKey?.get(postedBillKey(row.id, "local")), v = posted ? postedBillFigures(posted) : null;
          const known = v && v.total != null && v.paid != null && v.due != null;
          const total = known ? v.total! : r.total, paid = known ? v.paid! : r.paid, balance = known ? v.due! : r.balance, currency = (known && v.currency) || r.currency;
          const payments = (posted?.payments ?? []).slice().sort((a, b) => String(a.postedAt || a.date).localeCompare(String(b.postedAt || b.date)));
          const due = calculatePaymentDueTracking({ module: side, record: row, referenceDate: new Date(), preferredKind: (["advance", "credit", "remaining", "final"].includes(mode) ? mode : undefined) as any });
          const settled = total > 0 && balance <= 0.005, state = settled ? "y" : paid > 0 ? "p" : "n";
          const branch = branchOf(row), pay = onPay(row), open = !closed[r.id], marked = isMarkedBill(row, markedBill);
          const more = extra?.(row);
          let run = total;
          return (
            <React.Fragment key={row.__rowKey || r.id || index}>
              <tr data-testid="local-payment-row" onClick={onRow ? () => onRow(row) : undefined} data-marked-bill={marked || undefined} className={marked ? MARKED_ROW : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/40"}>
                <td className={rgTd}><b>{String(firstNumber + index).padStart(2, "0")}</b></td>
                <td className={cn(rgTd, "whitespace-nowrap")}>
                  <button type="button" dir="ltr" onClick={(e) => { e.stopPropagation(); onOpen(row); }} className="whitespace-nowrap !px-0 font-extrabold text-[#1d4ed8] hover:underline dark:text-blue-300"
                    title={[[g("rg.serial_super", "Super admin serial"), r.serials[0]], [g("rg.serial_city", "City serial"), r.serials[1]], [g("rg.serial_branch", "Branch serial"), r.serials[2]], [s.t("bill_no", "Bill no."), r.billNo]].map(([a, b]) => `${a}: ${b || "—"}`).join("\n")}>{r.billNo ? (sales ? `S#${r.billNo}` : r.billNo) : "—"}</button>
                  <RgSub><bdi dir="ltr">{day(r.date)}</bdi></RgSub>
                  <div className="mt-1 md:hidden"><LocalLoadedChip value={localLoaded(row, side, loadings)} lang={s.lang} />{loadingPlace(r.loading)}</div>
                </td>
                <td className={rgTd}><RgBranchOrUser level={level} {...branch} /></td>
                <td className={cn(rgTd, "min-w-[140px]")}>{account(sales ? s.t("customer", "Customer") : s.t("supplier", "Supplier"), r.partyName, r.partyNo)}{(r.ownName || r.ownNo) && account(sales ? s.t("sales_account", "Sales account") : s.t("purchase_account", "Purchase account"), r.ownName, r.ownNo)}</td>
                <td className={cn(rgTd, "min-w-[108px]")}><b>{r.goods || "—"}</b>{r.sizeBrand && <RgSub><bdi>{r.sizeBrand}</bdi></RgSub>}{r.hsOrigin && <RgSub><bdi>{r.hsOrigin}</bdi></RgSub>}</td>
                <td className={cn(rgTd, rgNum)}><b dir="ltr">{qty(r.quantity)}</b><RgSub>{r.unit ? localizeUom(s.lang, r.unit) : ""}</RgSub></td>
                <td className={cn(rgTd, rgNum)}><b dir="ltr">{qty(r.gross)}</b><RgSub><span dir="ltr">{qty(r.net)}</span></RgSub></td>
                <td className={cn(rgTd, rgNum)}><RgMoney value={money(total)} cur={currency} /></td>
                <td className={cn(rgTd, rgNum)}><RgMoney tone="green" value={money(paid)} cur={currency} /></td>
                <td className={cn(rgTd, rgNum)}><RgMoney tone={settled ? "green" : "red"} value={money(balance)} cur={currency} />{v?.status === "review" && posted && <RgSub>{translateHeader(s.lang, "Requires review")}</RgSub>}</td>
                <td className={cn(rgTd, "min-w-[110px]")} data-testid="local-loading"><LocalLoadedChip value={localLoaded(row, side, loadings)} lang={s.lang} />{loadingPlace(r.loading)}</td>
                <td className={cn(rgTd, "min-w-[110px]")}>{place(r.receiving)}</td>
                <td className={cn(rgTd, "min-w-[122px]")}>
                  <b>{condition(r.condition)}{r.conditionDetail && <> · <bdi>{r.conditionDetail.startsWith("days:") ? `${r.conditionDetail.slice(5)} ${s.t("days", "days")}` : r.conditionDetail}</bdi></>}</b>
                  <RgSub className={!settled && due.isOverdue ? "text-[#b91c1c]" : ""}>{due.agreedDueDate ? <bdi dir="ltr">{day(due.agreedDueDate)}</bdi> : s.t("no_due", "No due date")}{!settled && due.isOverdue ? ` · ${due.overdueDays} ${s.t("days_late", "days late")}` : !settled && due.daysRemaining != null && due.daysRemaining > 0 ? ` · ${due.daysRemaining} ${s.t("days_left", "days left")}` : ""}</RgSub>
                  <span data-testid="local-payment-status" className={cn("mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", state === "y" ? "bg-[#d1fae5] text-[#047857]" : state === "p" ? "bg-[#fef3c7] text-[#92400e]" : "bg-[#fee2e2] text-[#b91c1c]")}>{state === "y" ? s.t("st_paid", "Fully paid") : state === "p" ? s.t("st_part", "Partly paid") : s.t("st_unpaid", "Not paid yet")}</span>
                </td>
                <td className={cn(rgTd, "whitespace-nowrap text-center")} onClick={(e) => e.stopPropagation()}>
                  <span className="inline-flex items-center gap-1">{pay && !settled && <button type="button" onClick={pay} data-testid="local-payment-add" aria-label={`${s.t("new_payment", "New payment")} ${r.billNo}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-600 !p-0 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"><Plus className="h-4 w-4 shrink-0" style={{ color: "#047857", minWidth: 16 }} aria-hidden /></button>}
                  {actions(row)}</span>
                </td>
              </tr>
              {more && <tr className="bg-slate-50 dark:bg-slate-950"><td colSpan={columns} className="border border-slate-300 p-2 dark:border-slate-700">{more}</td></tr>}
              {payments.length > 0 && !more && (
                <tr className="bg-slate-50 dark:bg-slate-950">
                  <td colSpan={columns} className="border border-slate-300 px-3 py-1.5 dark:border-slate-700">
                    <button type="button" aria-expanded={open} onClick={() => setClosed((now) => ({ ...now, [r.id]: open }))} className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#12325e] dark:text-blue-200">
                      <ChevronDown className={cn("h-4 w-4 transition", !open && "-rotate-90")} aria-hidden />{sales ? s.t("receipts_of", "Payments received on this bill") : s.t("payments_of", "Payments made on this bill")} ({payments.length})
                    </button>
                    {open && (
                      <div className="overflow-x-auto pb-1 pt-1">
                        <table data-no-cards data-testid="local-payment-entries" className="w-full max-w-[860px] border-collapse bg-white text-[12px] dark:bg-slate-900">
                          <thead><tr>{["#", g("rg.sub_date", "Date"), s.t("voucher", "Roznamcha no."), s.t("entry_type", "Type"), sales ? s.t("received", "Received") : s.t("paid", "Paid"), s.t("balance_after", "Balance after it")].map((h, i) => <th key={i} className={cn("border border-slate-300 bg-slate-100 px-2 py-1 text-start text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100", i > 3 && "text-end")}>{h}</th>)}</tr></thead>
                          <tbody>{payments.map((p, i) => {
                            const amount = p.appliedLocal ?? p.local; run = Math.round((run - (amount ?? 0)) * 100) / 100;
                            const td = "border border-slate-300 px-2 py-1 dark:border-slate-700";
                            return <tr key={p.id}><td className={td}>{i + 1}</td><td className={td}><bdi dir="ltr">{day(p.date)}</bdi></td><td className={td}><bdi dir="ltr">{p.voucherNo || "—"}</bdi></td><td className={td}>{condition(p.kind)}</td>
                              <td className={cn(td, rgNum)}><RgMoney tone="green" value={money(amount)} cur={currency} /></td><td className={cn(td, rgNum)}><RgMoney value={amount == null ? "—" : money(Math.max(0, run))} cur={currency} /></td></tr>;
                          })}</tbody>
                        </table>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
        {!rows.length && <tr><td colSpan={columns} className="border border-slate-300 py-10 text-center text-[13px] text-slate-600 dark:border-slate-700 dark:text-slate-300">{loading ? s.t("loading_rows", "Loading bills…") : empty || s.t("empty", "No bill is waiting in this list.")}</td></tr>}
      </tbody>
    </table>
  );
}
