"use client";

import { useMemo } from "react";
import { CreditCard } from "lucide-react";
import { JourneyLoadingCell, JourneyReceivingCell, LocalPlaceCell } from "@/components/design/journey-cells";
import { purchaseJourney } from "@/lib/journal/bill-journey";
import { CurrencyName } from "@/components/i18n/currency-name";
import { JournalRowMenu } from "@/features/journal/components/journal-row-menu";
import { isMarkedBill, MARKED_ROW } from "@/features/journal/components/marked-bill";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeUom } from "@/lib/i18n/uom";
import { bookingGoods, bookingMoney, goodsPlace, purchaseTotal, type GoodsPlace } from "@/lib/purchases/booking-position";
import { billFxOperator, toBaseAmount } from "@/lib/purchases/fx-operator";
import { day, figure, money, placeSentence } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { postedBillFigures, postedBillKey, type PostedBill } from "@/lib/journal/posted-payment-summary";
import { translateHeader } from "@/lib/i18n/table-headers";
import { resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";

const PLACE_TONE: Record<GoodsPlace, string> = { process: "bg-slate-100 text-slate-800", part_loaded: "bg-amber-100 text-amber-950", loaded: "bg-blue-100 text-blue-950", part_received: "bg-blue-100 text-blue-950", received: "bg-green-100 text-green-950", final: "bg-green-700 text-white" };

/** Everything one row of the payment list says about a bill, worked out once from the saved order. */
export function billPaymentRow(r: any, finalCurrency: string) {
  const local = Boolean(r.is_local_purchase || r.order_type === "local_purchase" || r.source_type === "local_purchase" || r.local_purchase_id);
  const form = r.form_data?.form ?? {};
  const goods = bookingGoods(r);
  const op = billFxOperator(r.form_data);
  const rate = Number(r.exchange_rate ?? form.exchangeRate ?? 1) || 1;
  // order_total is the bill in its FINAL currency; only a local purchase keeps its one total there
  const total = local ? Number(r.order_total || form.totalAmount || 0) : purchaseTotal(r);
  const m = bookingMoney(r, total);
  // a local purchase keeps what is left in remaining_due; its credit_amount is the credit GIVEN, not a payment
  const left = Math.max(0, Number(r.remaining_due ?? total) || 0);
  const figures = local ? { ...m, paid: Math.max(0, total - left), remaining: left } : m;
  const currency = String(r.currency_code || form.currencyType || form.currency || "").toUpperCase();
  const quantities: number[] = (Array.isArray(r.loading_quantities) ? r.loading_quantities : []).map(Number);
  const ordered = goods.reduce((s, g) => s + g.quantity, 0) || Number(r.total_quantity || 0), loaded = quantities.reduce((s, q) => s + q, 0);
  const loadings = quantities.length;
  const two = !local && finalCurrency && finalCurrency !== currency;
  return {
    local, form, goods, op, rate, money: figures, currency, quantities, ordered, loaded, loadings, unit: goods[0]?.unit || form.quantityUnit || "",
    gross: goods.reduce((s, g) => s + g.gross, 0) || Number(r.gross_weight || 0), net: goods.reduce((s, g) => s + g.net, 0) || Number(r.net_weight || 0),
    final: (v: number): number | null => (two ? toBaseAmount(v, rate, op) : null),
    place: local ? null : goodsPlace({ ordered, loaded, loadings, received: Number(r.received_loading_count || 0), settled: figures.total > 0 && figures.remaining <= 0.01 }),
  };
}

export function BillPaymentTable({ rows, lang, markedBill = "", finalCurrencyOf, postedByKey, loadingRecords = [], showUsd = false, onPay, onView, onFullBill, onInvoice, onEdit }: {
  rows: any[]; lang: string; markedBill?: string; finalCurrencyOf?: (row: any) => string; postedByKey?: ReadonlyMap<string,PostedBill>; /** the register says this user may see USD */ showUsd?: boolean;
  /** the saved loadings of the purchase bookings: where the goods load and arrive */ loadingRecords?: any[];
  onPay: (row: any) => void; onView: (row: any) => void; onFullBill?: (row: any) => void; onInvoice?: (row: any) => void; onEdit?: (row: any) => void;
}) {
  const s = useErpScreen("btr", lang);
  const th = "whitespace-nowrap border-b border-slate-300 bg-slate-100 px-2.5 py-2 text-start text-[12px] font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
  const td = "border-b border-slate-200 px-2.5 py-2 align-top text-[12.5px] dark:border-slate-800";
  const end = `${td} !text-end tabular-nums whitespace-nowrap`;
  const sub = "block text-[11.5px] font-medium text-slate-600 dark:text-slate-300";
  const two = (x: ReturnType<typeof billPaymentRow>, v: number, fc: string, cls = "") => <><b className={cls}>{money(v)} <CurrencyName code={x.currency} /></b>{x.final(v) != null && <span className={sub}>{money(x.final(v)!)} <CurrencyName code={fc} /></span>}</>;
  const byBill = useMemo(() => { const map = new Map<string, any[]>(); for (const r of loadingRecords) { const id = String(r?.purchase_order_id ?? ""); if (id) map.set(id, [...(map.get(id) ?? []), r]); } return map; }, [loadingRecords]);
  return (
    <table className={`w-full border-collapse ${showUsd ? "min-w-[1600px]" : "min-w-[1420px]"}`} data-testid="bill-payment-table">
      <thead><tr>{[s.t("bill", "Bill"), s.t("sales_account", "Sales account"), s.t("goods", "Goods"), s.t("quantity", "Quantity"), s.t("gross_net", "Gross / Net (KG)"), s.t("st_loading", "Loading"), s.tGlobal("pjy.col_receiving", "Receiving"), `${s.t("purchase_amount", "Purchase amount")} / ${s.t("final_amount", "Final amount")}`, s.t("paid", "Paid"), s.t("balance_left", "Balance left"), ...(showUsd ? [s.t("usd_col", "US dollars (USD)")] : []), s.t("where", "Where is this bill now?"), s.t("action", "Action")].map((h, i) => <th key={h} scope="col" className={`${th} ${(showUsd ? [3, 4, 7, 8, 9, 10] : [3, 4, 7, 8, 9]).includes(i) ? "!text-end" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => {
        const fc = String(finalCurrencyOf?.(r) || "").toUpperCase();
        const x = billPaymentRow(r, fc), f = x.form;
        const marked = isMarkedBill(r, markedBill), records = byBill.get(String(r.id)) ?? [];
        const due = resolveAgreedDueDate(r);
        const postedBill = postedByKey?.get(postedBillKey(r.id, x.local ? "local" : "booking"));
        const verified = postedByKey ? postedBillFigures(postedBill) : null;
        const open = verified ? verified.due !== null && verified.due > 0.05 : x.money.remaining > 0.05;
        const show = (original: number | null, final: number | null, cls = "") => {
          const same = !verified?.originalCurrency || verified.originalCurrency === verified.currency;
          const amount = (v: number | null, currency: string) => v == null ? "—" : <>{money(v)} <CurrencyName code={currency} /></>;
          return <><b className={cls}>{amount(same ? final : original, same ? verified?.currency || fc : verified!.originalCurrency)}</b>{!same && <span className={sub}>{amount(final, verified!.currency)}</span>}</>;
        };
        const place = verified && !x.local ? goodsPlace({ ordered:x.ordered, loaded:x.loaded, loadings:x.loadings, received:Number(r.received_loading_count || 0), settled:verified.status === "paid" }) : x.place;
        return (
          <tr key={r.id || i} data-testid="bill-payment-row" data-marked-bill={marked || undefined} className={marked ? MARKED_ROW : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}>
            <td className={td}><b className={`whitespace-nowrap text-[13.5px] ${marked ? "text-red-800 dark:text-red-300" : "text-blue-700 dark:text-blue-300"}`}><bdi dir="ltr">{r.purchase_order_no || r.bill_no || r.order_no || "—"}</bdi></b>{marked && <span className="mt-0.5 block w-fit rounded bg-red-700 px-2 py-0.5 text-[11px] font-bold text-white">{s.t("you_opened", "You opened this bill")}</span>}<span className={sub}><bdi dir="ltr">{day(f.purchaseDate || r.order_date || f.orderDate || r.created_at)}</bdi></span><span className={sub}>{x.local ? s.t("local_purchase", "Local purchase") : s.t("booking", "Booking")}, {[r.country_branches?.name || r.branch_name, r.countries?.name || r.country_name].filter(Boolean).join(", ") || "—"}</span></td>
            <td className={td}><b>{f.salesAccountName || f.supplierName || r.supplier_name || r.sales_account_name || "—"}</b><span className={sub}><bdi dir="ltr">CR {f.salesAccountNo || f.supplierAccountNo || r.sales_account_no || "—"}</bdi></span><span className={sub}><bdi dir="ltr">DR {f.purchaseAccountNo || r.purchase_account_no || "—"}</bdi></span></td>
            <td className={td}>{x.goods.slice(0, 3).map((g, k) => <span key={k} className="block"><b>{g.name || r.goods_name || "—"}</b><span className={sub}>{[g.brand, g.size, g.origin].filter((v) => v && v !== "-").join(", ")}</span></span>)}{x.goods.length > 3 && <span className={sub}>+{x.goods.length - 3}</span>}</td>
            <td className={end}><b>{figure(x.ordered)}</b><span className={sub}>{localizeUom(s.lang, x.unit)}</span></td>
            <td className={end}><b>{figure(x.gross)}</b><span className={sub}>{figure(x.net)}</span></td>
            <td className={td}>{(() => {
              if (x.local) return <LocalPlaceCell row={r} part="loading" lang={s.lang} />;
              const counted = x.loadings > 0 && <><span className={sub}><b>{x.loadings} {s.t("loadings", "loadings")}</b></span>{x.quantities.slice(0, 4).map((q, k) => <span key={k} className={sub}><bdi>{k + 1}:</bdi> <bdi>{figure(q)}</bdi> <bdi>{localizeUom(s.lang, x.unit)}</bdi></span>)}{x.loadings > 4 && <span className={sub}>+{x.loadings - 4}</span>}</>;
              return <JourneyLoadingCell journey={purchaseJourney(r, records)} lang={s.lang}>{counted}</JourneyLoadingCell>;
            })()}</td>
            <td className={td}>{x.local ? <LocalPlaceCell row={r} part="receiving" lang={s.lang} /> : <JourneyReceivingCell journey={purchaseJourney(r, records)} lang={s.lang} />}</td>
            <td className={end}>{verified ? show(verified.originalTotal,verified.total) : two(x, x.money.total, fc)}{x.final(1) != null && <span className={sub}><bdi dir="ltr">{x.op === "/" ? "÷" : "×"} {x.rate}</bdi></span>}</td>
            <td className={end}>{verified ? show(verified.paidOriginal,verified.paid,(verified.paid ?? 0) > 0 ? "text-green-800 dark:text-green-300" : "") : two(x, x.money.paid, fc, x.money.paid > 0 ? "text-green-800 dark:text-green-300" : "")}</td>
            <td className={end}>{verified ? show(verified.dueOriginal,verified.due,open ? "text-red-700 dark:text-red-300" : "") : two(x, x.money.remaining, fc, open ? "text-red-700 dark:text-red-300" : "text-green-800 dark:text-green-300")}{verified?.status === "review" && <span className={sub}>{translateHeader(s.lang,"Requires review")}</span>}{open && due && <span className={sub}>{s.t("pay_by", "Pay by")} <bdi dir="ltr">{day(due)}</bdi></span>}</td>
            {showUsd && <td className={end} data-testid="bill-usd-cell">{postedBill?.totalUsd != null ? <><b>{s.t("usd_total", "Total")} {money(postedBill.totalUsd)}</b><span className={`${sub} text-green-800 dark:text-green-300`}>{s.t("paid", "Paid")} {money(postedBill.paidUsd ?? 0)}</span><span className={`${sub} ${(postedBill.dueUsd ?? 0) > 0.05 ? "text-red-700 dark:text-red-300" : "text-green-800 dark:text-green-300"}`}>{s.t("usd_balance", "Balance")} {money(postedBill.dueUsd ?? 0)}</span></> : "—"}</td>}
            <td className={`${td} max-w-[210px]`}>{place ? <span data-testid="bill-place" data-place={place} className={`inline-block rounded-md px-2 py-1 text-[12px] font-bold leading-4 ${PLACE_TONE[place]}`}>{placeSentence(s.lang, place, { loadings: 0, loaded: 0, ordered: 0, unit: "" })}</span> : "—"}{x.loaded > 0 && <span className={sub}><bdi dir="ltr">{figure(x.loaded)} / {figure(x.ordered)}</bdi> <bdi>{localizeUom(s.lang, x.unit)}</bdi></span>}</td>
            <td className={td}><span className="flex items-center gap-2">{open && <button type="button" data-testid="pay-now" onClick={() => onPay(r)} className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[12.5px] font-bold text-white ${marked ? "bg-red-700 hover:bg-red-800" : "bg-blue-700 hover:bg-blue-800"}`}><CreditCard className="h-4 w-4" aria-hidden />{s.t("pay_now", "Pay now")}</button>}<JournalRowMenu lang={lang} onJournal={() => onPay(r)} onView={() => onView(r)} onFullBill={onFullBill && !x.local ? () => onFullBill(r) : undefined} onInvoice={onInvoice ? () => onInvoice(r) : undefined} onEdit={onEdit ? () => onEdit(r) : undefined} /></span></td>
          </tr>);
      })}</tbody>
    </table>
  );
}
