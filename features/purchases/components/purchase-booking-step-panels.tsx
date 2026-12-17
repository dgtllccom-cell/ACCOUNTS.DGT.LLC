"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Box, CheckCircle2, CreditCard, Edit3, Eye, FileText, Layers, MoreVertical, Package, ShoppingCart,
  Trash2, Truck, UserRound, Warehouse,
} from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { cn } from "@/lib/utils";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import {
  SHIP_ROUTES, SHIP_TYPES, advanceSplit, normalizeShipType, paymentConditionKind, routeOf, sameRoute, shipModesOf, transportQuantity,
  type BookingTotals, type PricedGoodsLine,
} from "@/lib/purchases/booking-steps";

type T = (key: string, fallback: string) => string;

/* ---------------------------------------------------------------- labels (shared with the wizard) */

export function paymentConditionLabel(t: T, value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const lower = raw.toLowerCase();
  if (lower.includes("endorse")) return t("pc_endorse", "Endorse");
  if (lower.includes("advance")) return t("pc_advance", "Advance");
  if (lower.includes("credit")) return t("pc_credit", "Credit");
  if (lower.includes("cash")) return t("pc_cash", "Cash");
  if (lower.includes("final")) return t("pc_final", "Final Payment");
  if (lower.includes("invoice")) return t("pc_invoice", "Invoice");
  return raw;
}

export function shipTypeLabel(t: T, value: unknown): string {
  const route = SHIP_ROUTES.find((r) => r.key && sameRoute(r.name, value));
  if (route && (route.modes.length > 1 || route.transit)) return t(route.key!, route.name);
  const own = String(value ?? "").trim();
  if (own && !route && !SHIP_TYPES.some((m) => sameRoute(m, own)) && !/^by ship$/i.test(own)) return own;
  switch (normalizeShipType(value)) {
    case "By Road": return t("ship_road", "By Road");
    case "By Train": return t("ship_train", "By Train");
    case "By Air": return t("ship_air", "By Air");
    default: return t("ship_sea", "By Sea");
  }
}

export function priceTypeLabel(t: T, priceType: unknown, qtyName?: unknown): string {
  switch (String(priceType || "P/KGs")) {
    case "P/MT": return t("price_per_mt", "Per MT");
    case "P/LBs": return t("price_per_lb", "Per LB");
    case "P/Qty": {
      const unit = String(qtyName || "").trim();
      return unit ? `${t("price_per", "Per")} ${unit}` : t("price_per_qty", "Per Qty");
    }
    default: return t("price_per_kg", "Per KG");
  }
}

/* ---------------------------------------------------------------- formatting (data, not labels) */

export function formatBookingDate(value: unknown, lang: string = "en"): string {
  const s = String(value ?? "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s || "—";
  const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
  return `${m[3]}-${months[Number(m[2]) - 1] ?? m[2]}-${m[1]}`;
}
const money = (n: unknown) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const weight = (n: unknown) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n: unknown) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const mtFmt = (n: unknown) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const dash = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? "—" : String(v));

/* ---------------------------------------------------------------- card shell */

const TONES = {
  blue: { card: "border-blue-200 dark:border-blue-900/60", head: "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200", icon: "text-blue-600 dark:text-blue-300" },
  orange: { card: "border-orange-200 dark:border-orange-900/60 bg-orange-50/40 dark:bg-orange-950/10", head: "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-200", icon: "text-orange-600 dark:text-orange-300" },
  green: { card: "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/10", head: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-200", icon: "text-emerald-600 dark:text-emerald-300" },
  slate: { card: "border-slate-200 dark:border-slate-800", head: "bg-slate-50 dark:bg-slate-900/60 text-blue-800 dark:text-blue-200", icon: "text-blue-600 dark:text-blue-300" },
} as const;

function Card({ title, icon: Icon, tone = "slate", children, testId, className }: {
  title: string; icon: React.ComponentType<{ className?: string }>; tone?: keyof typeof TONES;
  children: React.ReactNode; testId?: string; className?: string;
}) {
  const c = TONES[tone];
  return (
    <section data-testid={testId} className={cn("min-w-0 overflow-hidden rounded-2xl border bg-white shadow-xs dark:bg-slate-900", c.card, className)}>
      <header className={cn("flex items-center gap-2 border-b border-inherit px-3 py-2", c.head)}>
        <Icon className={cn("h-4 w-4 shrink-0", c.icon)} />
        <h3 className="truncate text-xs font-black uppercase tracking-wide">{title}</h3>
      </header>
      <div className="px-3 py-2">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: Array<[string, React.ReactNode, string?]> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,42%)_auto_minmax(0,1fr)] gap-x-1.5 gap-y-1.5 text-[13px] leading-snug">
      {rows.map(([label, value, testId]) => (
        <React.Fragment key={label}>
          <dt className="font-semibold text-slate-600 dark:text-slate-400">{label}</dt>
          <span aria-hidden="true" className="text-slate-400">:</span>
          <dd data-testid={testId} className="min-w-0 break-words font-bold text-slate-900 dark:text-slate-100"><bdi dir="auto">{value}</bdi></dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/* ---------------------------------------------------------------- public types */

export type BookingBillInfo = {
  branchName?: string; branchCode?: string; bookingNo?: string; bookingDate?: string; saved?: boolean;
  paymentCondition?: string; shipType?: string; purchaseCurrency?: string; userName?: string;
};
export type BookingAccountInfo = {
  code?: string; name?: string; company?: string; address?: string; currency?: string; onView?: () => void;
};
export type BookingStepPanelsProps = {
  lang?: string | null;
  bill: BookingBillInfo;
  purchaseAccount: BookingAccountInfo;
  salesAccount: BookingAccountInfo;
  form: Record<string, unknown>;
  lines: PricedGoodsLine[];
  totals: BookingTotals;
  editingIndex?: number | null;
  readOnly?: boolean;
  onViewLine?: (index: number) => void;
  onEditLine?: (index: number) => void;
  onDeleteLine?: (index: number) => void;
};

/* ---------------------------------------------------------------- top cards */

function BillCard({ t, lang, bill }: { t: T; lang: string; bill: BookingBillInfo }) {
  return (
    <Card title={t("bill_details", "Bill Details")} icon={FileText} tone="blue" testId="pbk-bill-card">
      <Rows rows={[
        [t("branch_name", "Branch Name"), dash(bill.branchName)],
        [t("branch_code", "Branch Code"), dash(bill.branchCode)],
        [t("booking_no", "Booking No."), (
          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
            {bill.bookingNo ? bill.bookingNo : <span className="text-slate-400">{t("not_saved", "Not saved yet")}</span>}
            {bill.saved && <CheckCircle2 aria-label={t("saved", "Saved")} className="h-4 w-4 text-blue-600" />}
          </span>
        ), "pbk-bill-booking-no"],
        [t("booking_date", "Booking Date"), formatBookingDate(bill.bookingDate, lang)],
        [t("payment_condition", "Payment Condition"), paymentConditionLabel(t, bill.paymentCondition), "pbk-bill-payment-condition"],
        [t("ship_type", "Ship Type"), shipTypeLabel(t, bill.shipType), "pbk-bill-ship-type"],
        [t("purchase_currency", "Purchase Currency"), dash(bill.purchaseCurrency)],
        [t("user_admin", "User / Admin"), dash(bill.userName)],
      ]} />
    </Card>
  );
}

function AccountCard({ t, side, account }: { t: T; side: "purchase" | "sales"; account: BookingAccountInfo }) {
  const purchase = side === "purchase";
  return (
    <Card
      title={purchase ? t("purchase_account_dr", "Purchase Account (DR)") : t("sales_account_cr", "Sales Account (CR)")}
      icon={purchase ? Layers : UserRound}
      tone={purchase ? "orange" : "green"}
      testId={purchase ? "pbk-purchase-card" : "pbk-sales-card"}
    >
      <Rows rows={[
        [t("account_code", "Account Code"), dash(account.code), purchase ? "pbk-purchase-code" : "pbk-sales-code"],
        [t("account_name", "Account Name"), account.onView && account.name ? (
          <button type="button" onClick={account.onView} className="text-start underline-offset-2 hover:underline">{account.name}</button>
        ) : dash(account.name)],
        [t("company_name", "Company Name"), dash(account.company)],
        [t("address", "Address"), <span className="whitespace-pre-line font-semibold">{dash(account.address)}</span>],
        [t("currency", "Currency"), dash(account.currency)],
      ]} />
    </Card>
  );
}

/* ---------------------------------------------------------------- goods table */

function GoodsTable({ t, lang, lines, form, editingIndex, readOnly, onViewLine, onEditLine, onDeleteLine }: {
  t: T; lang: string; lines: PricedGoodsLine[]; form: Record<string, unknown>; editingIndex?: number | null; readOnly?: boolean;
  onViewLine?: (i: number) => void; onEditLine?: (i: number) => void; onDeleteLine?: (i: number) => void;
}) {
  const [menu, setMenu] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (menu === null) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(null); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  const pc = String(form.currencyType || form.purchaseCurrency || "");
  const fc = String(form.secondaryCurrency || "");
  const qtyUnit = lines[0]?.qtyName ? translateOptionLabel(lang, String(lines[0].qtyName)) : "";
  const th = "px-1.5 py-2 text-[11px] font-black leading-tight text-slate-700 dark:text-slate-300 align-bottom";
  const head = (label: string, unit?: string, align = "text-center") => (
    <th scope="col" className={cn(th, align)}>{label}{unit ? <><br /><span className="font-bold text-slate-500">({unit})</span></> : null}</th>
  );
  return (
    <Card title={t("goods_table", "Goods Table")} icon={Box} testId="pbk-goods-table">
      <div ref={ref} className="-mx-3 -my-2 overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-[13px]">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr className="border-b border-slate-200 dark:border-slate-700">
              {head("#")}
              {head(t("col_goods", "Goods Name"), undefined, "text-start")}
              {head(t("col_qty", "Qty"), qtyUnit || undefined)}
              {head(t("col_gw", "G.W"), "KG")}
              {head(t("col_ew", "E.W"), "KG")}
              {head(t("col_nw", "N.W"), "KG")}
              {head(t("col_mt", "MT"))}
              {head(t("col_price_type", "Price Type"))}
              {head(t("col_price_rate", "Price Rate"), pc || undefined)}
              {head(t("col_purchase_amount", "Purchase Amount"), pc || undefined)}
              {head(t("col_exchange_rate", "Exchange Rate"))}
              {head(t("col_final_amount", "Final Amount"), fc || undefined)}
              {head(t("col_per_unit", "Per Unit Amount"), fc ? `${fc}/${qtyUnit || t("col_qty", "Qty")}` : undefined)}
              {head(t("col_action", "Action"))}
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={14} className="px-3 py-8 text-center text-xs font-semibold text-slate-500">
                  <ShoppingCart className="mx-auto mb-1 h-5 w-5 text-slate-400" />
                  {t("no_goods", "No goods added yet. Add items in Step 2 — Goods.")}
                </td>
              </tr>
            ) : lines.map((line, i) => (
              <tr key={i} data-testid="pbk-goods-row" className={cn("border-b border-slate-100 dark:border-slate-800", editingIndex === i ? "bg-amber-50 dark:bg-amber-950/30" : "hover:bg-blue-50/40 dark:hover:bg-blue-950/20")}>
                <td className="px-1.5 py-2 text-center font-bold text-slate-500">{i + 1}</td>
                <td className="px-1.5 py-2 font-black text-slate-900 dark:text-slate-100">{dash(line.goodsName)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold">{qty(line.qtyNo)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{weight(line.grossWeight)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{weight(line.emptyWeight)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">{weight(line.netWeight)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{mtFmt(line.mt)}</td>
                <td className="px-1.5 py-2 text-center font-semibold">{priceTypeLabel(t, line.priceType, translateOptionLabel(lang, String(line.qtyName || "")))}</td>
                <td className="px-1.5 py-2 text-center font-mono">{money(line.coursePrice)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold text-orange-600 dark:text-orange-400">{money(line.totalAmount)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{line.op === "/" ? "÷ " : ""}{Number(line.exchangeRate || 0).toLocaleString("en-US", { maximumFractionDigits: 6 })}</td>
                <td className="px-1.5 py-2 text-center font-mono font-black text-emerald-700 dark:text-emerald-400">{money(line.finalAmount)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold">{money(line.perUnitAmount)}</td>
                <td className="relative px-2 py-2 text-center">
                  <button type="button" aria-label={t("col_action", "Action")} data-testid="pbk-goods-row-menu"
                    onClick={() => setMenu(menu === i ? null : i)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {menu === i && (
                    <div role="menu" className="absolute end-2 top-9 z-50 w-32 rounded-xl border border-slate-200 bg-white py-1 text-start shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      <button type="button" role="menuitem" onClick={() => { setMenu(null); onViewLine?.(i); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800">
                        <Eye className="h-3.5 w-3.5 text-blue-500" />{t("view", "View")}
                      </button>
                      {!readOnly && (
                        <>
                          <button type="button" role="menuitem" onClick={() => { setMenu(null); onEditLine?.(i); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800">
                            <Edit3 className="h-3.5 w-3.5 text-amber-500" />{t("edit", "Edit")}
                          </button>
                          <button type="button" role="menuitem" onClick={() => { setMenu(null); onDeleteLine?.(i); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                            <Trash2 className="h-3.5 w-3.5" />{t("delete", "Delete")}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- bottom summary cards */

function LoadingReceivingCard({ t, lang, form }: { t: T; lang: string; form: Record<string, unknown> }) {
  const modes = shipModesOf(form);
  const rows: Array<[string, React.ReactNode]> = [
    [t("loading_country", "Loading Country"), dash(form.loadingCountry)],
    [t("loading_port", "Loading Port / Border"), dash(form.loadingPort || form.loadingBorder || form.airportName)],
    [t("loading_date", "Loading Date"), formatBookingDate(form.loadingDate, lang)],
    ...(form.hasTransit === "yes" || form.transitCountry
      ? ([
          [t("transit_country", "Transit Country"), dash(form.transitCountry)],
          [t("transit_port", "Transit Port / Border"), dash(form.transitPort)],
          [t("transit_date", "Transit Date"), formatBookingDate(form.transitDate, lang)],
        ] as Array<[string, React.ReactNode]>)
      : []),
    [t("receiving_country", "Receiving Country"), dash(form.receivingCountry || form.receivedCountry)],
    [t("receiving_port", "Receiving Port / Border"), dash(form.receivingPort || form.receivedPort || form.receivingBorder)],
    [t("receiving_date", "Receiving Date"), formatBookingDate(form.receivedDate, lang)],
    [t("shipping_mode", "Shipping Mode"), shipTypeLabel(t, routeOf(form).name)],
  ];
  if (modes.includes("By Sea")) {
    rows.push([t("container_size", "Container Size"), dash(form.containerSize)]);
    rows.push([t("container_name", "Container Name"), dash(form.containerName)]);
    rows.push([t("container_qty", "Container Qty"), dash(form.containerCount)]);
  }
  if (modes.includes("By Road")) {
    rows.push([t("truck_name", "Truck Name"), dash(form.truckName)]);
    rows.push([t("truck_qty", "Truck Qty"), dash(form.truckCount)]);
  }
  if (modes.includes("By Train")) {
    rows.push([t("train_name", "Train Name"), dash(form.trainName)]);
  }
  if (modes.includes("By Air")) {
    rows.push([t("cargo_plane_name", "Cargo Plane Name"), dash(form.cargoPlaneName)]);
  }
  return (
    <Card title={t("loading_receiving", "Loading & Receiving Details")} icon={Truck} testId="pbk-loading-card">
      <Rows rows={rows} />
    </Card>
  );
}

function PaymentDetailsCard({ t, lang, form, totals }: { t: T; lang: string; form: Record<string, unknown>; totals: BookingTotals }) {
  const kind = paymentConditionKind(form.paymentType);
  const pc = String(form.currencyType || form.purchaseCurrency || "");
  const fc = String(form.secondaryCurrency || "");
  const rows: Array<[string, React.ReactNode, string?]> = [
    [t("payment_condition", "Payment Condition"), paymentConditionLabel(t, form.paymentType), "pbk-pay-condition"],
    [t("purchase_currency", "Purchase Currency"), dash(pc)],
    [t("total_purchase_amount", "Total Purchase Amount"), `${money(totals.totalPurchase)} ${pc}`, "pbk-pay-total-purchase"],
    [t("exchange_rate", "Exchange Rate"), Number(form.exchangeRate || 0).toLocaleString("en-US", { maximumFractionDigits: 6 })],
    [t("fx_method", "Multiply / Divide"), form.operator === "/" ? t("fx_divide", "Divide") : t("fx_multiply", "Multiply")],
    [t("final_currency", "Final Currency"), dash(fc)],
    [t("final_amount", "Final Amount"), `${money(totals.totalFinal)} ${fc}`, "pbk-pay-total-final"],
  ];
  if (kind === "advance") {
    const a = advanceSplit(totals, form.advancePercent);
    rows.push([t("advance_percent", "Advance %"), `${a.percent}%`, "pbk-pay-advance-pct"]);
    rows.push([t("advance_amount_purchase", "Advance Amount"), `${money(a.advancePurchase)} ${pc}`, "pbk-pay-advance-purchase"]);
    rows.push([t("advance_amount_final", "Advance Amount (Final)"), `${money(a.advanceFinal)} ${fc}`, "pbk-pay-advance-final"]);
    rows.push([t("advance_payment_date", "Advance Payment Date"), formatBookingDate(form.advancePaymentDate, lang)]);
    rows.push([t("remaining_amount", "Remaining Amount"), `${money(a.remainingFinal)} ${fc}`, "pbk-pay-remaining"]);
    rows.push([t("remaining_payment_date", "Remaining Payment Date"), formatBookingDate(form.paymentDate, lang)]);
  } else if (kind === "endorse") {
    rows.push([t("endorse_date", "Endorse Date"), formatBookingDate(form.endorseDate, lang)]);
    rows.push([t("remaining_payment_date", "Remaining Payment Date"), formatBookingDate(form.paymentDate, lang)]);
  } else if (kind !== "none") {
    rows.push([t("payment_due_date", "Payment Due Date"), formatBookingDate(form.paymentDate, lang), "pbk-pay-due-date"]);
  }
  return (
    <Card title={t("payment_details", "Payment Details")} icon={CreditCard} testId="pbk-payment-card">
      <Rows rows={rows} />
    </Card>
  );
}

function GoodsDetailsCard({ t, lang, form, totals, lines }: { t: T; lang: string; form: Record<string, unknown>; totals: BookingTotals; lines: PricedGoodsLine[] }) {
  const origins = [...new Set(lines.map((l) => String(l.origin || "").trim()).filter((o) => o && o !== "-"))];
  const units = [...new Set(lines.map((l) => String(l.qtyName || "").trim()).filter(Boolean))].map((u) => translateOptionLabel(lang, u));
  const transport = transportQuantity(form);
  const rows: Array<[string, React.ReactNode, string?]> = [
    [t("origin_country", "Origin Country"), origins.length ? origins.join(", ") : "—"],
    [t("total_quantity", "Total Quantity"), `${qty(totals.totalQty)}${units.length === 1 ? ` ${units[0]}` : ""}`, "pbk-goods-total-qty"],
    [t("total_gw", "Total G.W (KG)"), weight(totals.totalGross), "pbk-goods-total-gw"],
    [t("total_ew", "Total E.W (KG)"), weight(totals.totalEmpty), "pbk-goods-total-ew"],
    [t("total_nw", "Total N.W (KG)"), weight(totals.totalNet), "pbk-goods-total-nw"],
    [t("total_mt", "Total MT"), mtFmt(totals.totalMt), "pbk-goods-total-mt"],
  ];
  if (transport) {
    rows.push([transport.kind === "truck" ? t("total_truck_qty", "Total Truck Qty") : t("total_container_qty", "Total Container Qty"), qty(transport.qty)]);
  }
  return (
    <Card title={t("goods_details", "Goods Details")} icon={Package} testId="pbk-goods-card">
      <Rows rows={rows} />
    </Card>
  );
}

/* ---------------------------------------------------------------- public: whole right-hand column */

export function PurchaseBookingStepPanels(props: BookingStepPanelsProps) {
  const s = useErpScreen("pbk", props.lang);
  const t = s.t;
  return (
    <div dir={s.dir} className="w-full min-w-0 space-y-3" data-testid="pbk-step-panels">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <BillCard t={t} lang={s.lang} bill={props.bill} />
        <AccountCard t={t} side="purchase" account={props.purchaseAccount} />
        <AccountCard t={t} side="sales" account={props.salesAccount} />
      </div>
      <GoodsTable t={t} lang={s.lang} lines={props.lines} form={props.form} editingIndex={props.editingIndex} readOnly={props.readOnly}
        onViewLine={props.onViewLine} onEditLine={props.onEditLine} onDeleteLine={props.onDeleteLine} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <LoadingReceivingCard t={t} lang={s.lang} form={props.form} />
        <PaymentDetailsCard t={t} lang={s.lang} form={props.form} totals={props.totals} />
        <GoodsDetailsCard t={t} lang={s.lang} form={props.form} totals={props.totals} lines={props.lines} />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- stepper (in-page) */

export type BookingStepKey = "booking" | "goods" | "shipping" | "reports_tab" | "report";

export function PurchaseBookingStepper({ lang, active, completed, onSelect, variant }: {
  lang?: string | null; active: string; completed: Partial<Record<BookingStepKey, boolean>>;
  onSelect: (step: BookingStepKey) => void;
  /** "pill": compact rounded pills for the unified top bar (design board "Main"). */
  variant?: "pill";
}) {
  const s = useErpScreen("pbk", lang);
  const steps: Array<{ key: BookingStepKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "booking", label: s.t("step_booking", "Booking"), icon: FileText },
    { key: "goods", label: s.t("step_goods", "Goods"), icon: Package },
    { key: "shipping", label: s.t("step_shipping", "Shipping & Payment"), icon: Truck },
    { key: "reports_tab", label: s.t("step_reports", "Reports"), icon: Warehouse },
    { key: "report", label: s.t("step_verify", "Verify"), icon: CheckCircle2 },
  ];
  return (
    <nav dir={s.dir} aria-label={s.t("steps_label", "Booking steps")} className={variant === "pill" ? "overflow-x-auto" : "w-full overflow-x-auto"}>
      <ol className={cn("flex min-w-max items-center", variant === "pill" ? "justify-start gap-1" : "justify-center gap-1.5 py-1")}>
        {steps.map((step, i) => {
          const isActive = active === step.key;
          const done = !isActive && completed[step.key];
          return (
            <li key={step.key} className="flex items-center gap-1.5">
              <button type="button" data-testid={`pbk-step-${step.key}`} aria-current={isActive ? "step" : undefined}
                onClick={() => onSelect(step.key)}
                className={variant === "pill"
                  ? cn("flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition",
                    isActive ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")
                  : cn("flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-black transition",
                    isActive ? "border-blue-900 bg-blue-900 text-white shadow-md" : "border-slate-200 bg-white text-blue-900 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-200")}>
                <span className={variant === "pill"
                  ? cn("grid h-4 w-4 place-items-center rounded-full border text-[9px] font-bold",
                    isActive ? "border-white bg-white text-blue-600" : done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 text-slate-500")
                  : cn("grid h-6 w-6 place-items-center rounded-full border text-[11px]",
                  isActive ? "border-white/60 bg-blue-600 text-white" : done ? "border-emerald-500 bg-emerald-500 text-white" : "border-blue-300 text-blue-700 dark:text-blue-200")}>
                  {done ? <CheckCircle2 className={variant === "pill" ? "h-3 w-3" : "h-4 w-4"} /> : i + 1}
                </span>
                <span className="whitespace-nowrap">{step.label}</span>
              </button>
              {i < steps.length - 1 && <span aria-hidden="true" className={cn("rtl:rotate-180", variant === "pill" ? "text-xs text-slate-300" : "text-slate-400")}>›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
