"use client";

import React from "react";
import {
  Box, CheckCircle2, CreditCard, Edit3, Eye, FileText, Layers, Package, ShoppingCart,
  Trash2, Truck, UserRound, Warehouse,
} from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { BkCard, BkLeg, BkRowMenu, BkRows, CompanyPickButton, chosenCompany, useAccountCompanies, type AccountCompany } from "@/components/booking/booking-ui";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { cn } from "@/lib/utils";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import {
  SHIP_ROUTES, SHIP_TYPES, advanceSplit, normalizeShipType, paymentConditionKind, routeOf, sameRoute, shipModesOf, transportQuantity,
  type BookingTotals, type PricedGoodsLine,
  legMode,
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

/* ---------------------------------------------------------------- card shell (shared booking design) */

function Card({ title, icon, children, testId, className, flush = false, actions }: {
  title: string; icon: React.ComponentType<{ className?: string }>; tone?: string;
  children: React.ReactNode; testId?: string; className?: string; /** a table that reaches the edges of the card */ flush?: boolean; actions?: React.ReactNode;
}) {
  return <BkCard title={title} icon={icon} testId={testId} className={className} flush={flush} actions={actions}>{children}</BkCard>;
}

function Rows({ rows }: { rows: Array<[string, React.ReactNode, string?]> }) {
  return <BkRows rows={rows} />;
}

/* ---------------------------------------------------------------- public types */

export type BookingBillInfo = {
  branchName?: string; branchCode?: string; bookingNo?: string; bookingDate?: string; saved?: boolean;
  paymentCondition?: string; shipType?: string; purchaseCurrency?: string; userName?: string;
  contractNo?: string; billNo?: string; userRole?: string;
};
export type BookingAccountInfo = {
  code?: string; name?: string; company?: string; address?: string; currency?: string; onView?: () => void;
  phone?: string; /** the company saved on the bill for this account */ companyId?: string;
  /** the pencil next to Company: keep another of this account's companies on the bill */ onPickCompany?: (company: AccountCompany) => void;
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
  const initials = String(bill.userName || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <Card title={t("bill_details", "Bill Details")} icon={FileText} testId="pbk-bill-card"
      actions={bill.saved ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">{t("saved", "Saved")}</span> : null}>
      <Rows rows={[
        [t("booking_no", "Booking No."), (
          <span key="v" className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
            {bill.bookingNo ? bill.bookingNo : <span className="text-slate-400">{t("not_saved", "Not saved yet")}</span>}
            {bill.saved && <CheckCircle2 aria-label={t("saved", "Saved")} className="h-4 w-4 text-blue-600" />}
          </span>
        ), "pbk-bill-booking-no"],
        ...(bill.billNo ? [[t("purchase_bill_no", "Purchase Bill No."), bill.billNo] as [string, React.ReactNode]] : []),
        [t("booking_date", "Booking Date"), formatBookingDate(bill.bookingDate, lang)],
        [t("contract_no", "Contract No."), dash(bill.contractNo)],
        [t("ship_type", "Ship Type"), bill.shipType ? shipTypeLabel(t, bill.shipType) : "—"],
        [t("payment_type", "Payment Type"), paymentConditionLabel(t, bill.paymentCondition)],
      ]} />
      {/* who is working, from which branch */}
      <div data-testid="pbk-bill-user" className="mt-1 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials || "—"}</span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13px] text-slate-900 dark:text-slate-100"><bdi>{dash(bill.userName)}</bdi></b>
          <span className="block text-[11px] text-slate-500">{t("user_admin", "User / Admin")}</span>
        </span>
        <span className="shrink-0 border-s border-slate-200 ps-3 text-end dark:border-slate-700">
          <span className="block text-[11px] text-slate-500">{t("branch_code", "Branch Code")}</span>
          <b className="block text-[13px] text-blue-700 dark:text-blue-300"><bdi>{dash(bill.branchCode)}</bdi></b>
          <span className="block text-[11px] text-slate-500"><bdi>{bill.branchName || ""}</bdi></span>
        </span>
      </div>
    </Card>
  );
}

function AccountCard({ t, lang, side, account, readOnly }: { t: T; lang: string; side: "purchase" | "sales"; account: BookingAccountInfo; readOnly?: boolean }) {
  const purchase = side === "purchase";
  const title = purchase ? t("purchase_account_dr", "Purchase Account (DR)") : t("sales_account_cr", "Sales Account (CR)");
  const list = useAccountCompanies(account.code, lang);
  // the company kept on the bill when it is one of this account's own; otherwise what the account itself links to
  const picked = list.status === "ok" && account.companyId ? list.companies.find((c) => c.id === account.companyId) ?? null : null;
  const fallback = list.status === "ok" && !account.company ? chosenCompany(list, null) : null;
  const company = picked?.name || account.company || fallback?.name || "";
  const address = picked?.address || account.address || fallback?.address || "";
  const phone = picked?.phone || account.phone || fallback?.phone || "";
  return (
    <Card title={title} icon={purchase ? Layers : UserRound} testId={purchase ? "pbk-purchase-card" : "pbk-sales-card"}>
      <Rows rows={[
        [t("account_code", "Account Code"), dash(account.code), purchase ? "pbk-purchase-code" : "pbk-sales-code"],
        [t("account_name", "Account Name"), account.onView && account.name ? (
          <button type="button" onClick={account.onView} className="text-start underline-offset-2 hover:underline">{account.name}</button>
        ) : dash(account.name)],
        [t("company_name", "Company Name"), (
          <span key="v" className="flex items-start justify-between gap-1">
            <span data-testid={purchase ? "pbk-purchase-company" : "pbk-sales-company"}>{dash(company)}</span>
            {account.onPickCompany && (
              <CompanyPickButton lang={lang} accountCode={account.code || ""} accountName={account.name} sideLabel={title} disabled={readOnly}
                value={picked?.id || account.companyId} onPick={account.onPickCompany} testId={purchase ? "pbk-purchase-company-pick" : "pbk-sales-company-pick"} />
            )}
          </span>
        )],
        [t("address", "Address"), <span key="v" className="whitespace-pre-line">{dash(address)}</span>],
        [t("phone", "Phone"), dash(phone)],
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
  const pc = String(form.currencyType || form.purchaseCurrency || "");
  const fc = String(form.secondaryCurrency || "");
  const qtyUnit = lines[0]?.qtyName ? translateOptionLabel(lang, String(lines[0].qtyName)) : "";
  const th = "px-1.5 py-2 text-[11px] font-black leading-tight text-slate-700 dark:text-slate-300 align-bottom";
  const head = (label: string, unit?: string, align = "text-center") => (
    <th scope="col" className={cn(th, align)}>{label}{unit ? <><br /><span className="font-bold text-slate-500">({unit})</span></> : null}</th>
  );
  return (
    <Card title={t("goods_table", "Goods Table")} icon={Box} testId="pbk-goods-table" flush>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[940px] border-collapse text-[13px]">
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
              {head(t("col_action", "Action"), undefined, "text-center sticky end-0 bg-slate-50 dark:bg-slate-800")}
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
                <td className="px-1.5 py-2 text-center font-mono font-bold text-slate-900 dark:text-slate-100">{weight(line.netWeight)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{mtFmt(line.mt)}</td>
                <td className="px-1.5 py-2 text-center font-semibold">{priceTypeLabel(t, line.priceType, translateOptionLabel(lang, String(line.qtyName || "")))}</td>
                <td className="px-1.5 py-2 text-center font-mono">{money(line.coursePrice)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold text-slate-900 dark:text-slate-100">{money(line.totalAmount)}</td>
                <td className="px-1.5 py-2 text-center font-mono">{line.op === "/" ? "÷ " : ""}{Number(line.exchangeRate || 0).toLocaleString("en-US", { maximumFractionDigits: 6 })}</td>
                <td className="px-1.5 py-2 text-center font-mono font-black text-[#0b1f44] dark:text-slate-100">{money(line.finalAmount)}</td>
                <td className="px-1.5 py-2 text-center font-mono font-bold">{money(line.perUnitAmount)}</td>
                <td className={cn("sticky end-0 px-2 py-1.5 text-center", editingIndex === i ? "bg-amber-50 dark:bg-amber-950" : "bg-white dark:bg-slate-900")}>
                  {/* ⋮ — View / Edit / Delete; the menu opens over the page, never cut by the table's scroll box */}
                  <BkRowMenu lang={lang} label={`${t("col_action", "Action")} ${i + 1}`} testId={`pbk-goods-row-menu-${i}`} items={[
                    { key: "view", label: t("view", "View"), icon: Eye, onClick: () => onViewLine?.(i), testId: "pbk-goods-row-view" },
                    !readOnly && { key: "edit", label: t("edit", "Edit"), icon: Edit3, onClick: () => onEditLine?.(i), testId: "pbk-goods-row-edit" },
                    !readOnly && { key: "delete", label: t("delete", "Delete"), icon: Trash2, onClick: () => onDeleteLine?.(i), danger: true, testId: "pbk-goods-row-delete" },
                  ]} />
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
  const legBy = (leg: "loading" | "transit" | "receiving") => shipTypeLabel(t, legMode(form, leg));
  const hasTransit = form.hasTransit === "yes" || Boolean(form.transitCountry);
  const rows: Array<[string, React.ReactNode]> = [];
  if (modes.includes("By Sea")) {
    rows.push([t("container_size", "Container Size"), dash(form.containerSize)]);
    rows.push([t("container_name", "Container Name"), dash(form.containerName)]);
    rows.push([t("container_qty", "Container Qty"), dash(form.containerCount)]);
  }
  if (modes.includes("By Road")) {
    rows.push([t("truck_name", "Truck Name"), dash(form.truckName)]);
    rows.push([t("truck_qty", "Truck Qty"), dash(form.truckCount)]);
  }
  if (modes.includes("By Train")) rows.push([t("train_name", "Train Name"), dash(form.trainName)]);
  if (modes.includes("By Air")) rows.push([t("cargo_plane_name", "Cargo Plane Name"), dash(form.cargoPlaneName)]);
  return (
    <Card title={t("shipping_details", "Shipping Details")} icon={Truck} testId="pbk-loading-card"
      actions={<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{shipTypeLabel(t, routeOf(form).name)}</span>}>
      <BkLeg n={1} testId="pbk-leg-loading" title={t("leg_loading", "Loading")} mode={legBy("loading")} rows={[
        [t("country", "Country"), dash(form.loadingCountry)],
        [t("port_border", "Port / Border"), dash(form.loadingPort || form.loadingBorder || form.airportName)],
        [t("date", "Date"), formatBookingDate(form.loadingDate, lang)],
      ]} />
      {hasTransit && <BkLeg n={2} testId="pbk-leg-transit" title={t("leg_transit", "Transit")} mode={legBy("transit")} rows={[
        [t("country", "Country"), dash(form.transitCountry)],
        [t("transit_entry_port", "Transit Entry Port / Border"), dash(form.transitPort)],
        [t("transit_exit_port", "Transit Exit Port / Border"), dash(form.transitExitPort)],
        [t("date", "Date"), formatBookingDate(form.transitDate, lang)],
      ]} />}
      <BkLeg n={hasTransit ? 3 : 2} testId="pbk-leg-receiving" title={t("leg_receiving", "Receiving")} mode={legBy("receiving")} rows={[
        [t("country", "Country"), dash(form.receivingCountry || form.receivedCountry)],
        [t("port_border", "Port / Border"), dash(form.receivingPort || form.receivedPort || form.receivingBorder)],
        [t("date", "Date"), formatBookingDate(form.receivedDate, lang)],
      ]} />
      {rows.length > 0 && <Rows rows={rows} />}
    </Card>
  );
}

function PaymentDetailsCard({ t, lang, form, totals }: { t: T; lang: string; form: Record<string, unknown>; totals: BookingTotals }) {
  const kind = paymentConditionKind(form.paymentType);
  const pc = String(form.currencyType || form.purchaseCurrency || "");
  const fc = String(form.secondaryCurrency || "");
  const rows: Array<[string, React.ReactNode, string?]> = [
    [t("payment_condition", "Payment Condition"), paymentConditionLabel(t, form.paymentType), "pbk-pay-condition"],
    [t("payment_method", "Payment Method"), form.paymentMethod ? t(`pm_${String(form.paymentMethod)}`, String(form.paymentMethod)) : "—", "pbk-pay-method"],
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
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]">
        <BillCard t={t} lang={s.lang} bill={props.bill} />
        <AccountCard t={t} lang={s.lang} side="purchase" account={props.purchaseAccount} readOnly={props.readOnly} />
        <AccountCard t={t} lang={s.lang} side="sales" account={props.salesAccount} readOnly={props.readOnly} />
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
    <nav dir={s.dir} aria-label={s.t("steps_label", "Booking steps")} className="w-full overflow-x-auto" data-variant={variant}>
      {/* five buttons of one size; the open step is blue, a finished one carries a tick */}
      <ol className="grid min-w-max grid-cols-5 gap-1.5 sm:min-w-0">
        {steps.map((step, i) => {
          const isActive = active === step.key;
          const done = !isActive && completed[step.key];
          return (
            <li key={step.key} className="min-w-0">
              <button type="button" data-testid={`pbk-step-${step.key}`} aria-current={isActive ? "step" : undefined}
                onClick={() => onSelect(step.key)}
                className={cn("flex h-9 w-full items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition",
                  isActive ? "border-blue-700 bg-blue-700 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")}>
                <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]",
                  isActive ? "bg-white text-blue-700" : done ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
                  {done ? <CheckCircle2 className="h-3.5 w-3.5" aria-label={s.t("saved", "Saved")} /> : i + 1}
                </span>
                <span className="break-words whitespace-nowrap">{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
