"use client";

/**
 * P/S Journal — Lot Stock Report pieces (owner 27-Dec-2026):
 *   4 compact quantity cards + lot / "where is the goods" cards on ONE row, the purchase bill strip (bill no. with the four
 *   serials on hover, type, supplier, purchase account, currency, amount), the purchased row's loading entries table and the
 *   sold row's loading entries table. One level, full grid lines, no nested boxes. DISPLAY ONLY.
 */
import { useId, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { SavedText } from "@/components/i18n/saved-text";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { formatUnitQty, type PsLotFlowFigure, type UnitQty } from "@/lib/stock/ps-journal-model";
import type {
  PsLoadingEntryRow,
  PsLoadingEntryStatus,
  PsLotBillLine,
  PsLotTopCards,
  PsSaleLoadingRow,
} from "@/lib/stock/ps-lot-report-view";

type Tr = (key: string, fallback: string) => string;

const fmtNum = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQty = (qty: number | null, unit: string, minus = false) => {
  if (qty == null) return "—";
  const q = Math.abs(qty).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `${minus && qty !== 0 ? "− " : ""}${q}${unit && unit !== "UNIT" ? ` ${unit}` : ""}`;
};
const hasQty = (m: UnitQty) => Object.values(m).some((v) => Math.abs(v) > 1e-6);
const isNeg = (m: UnitQty) => Object.values(m).some((v) => v < -1e-6);

const g = "border border-slate-300 dark:border-slate-700";
const thc = `${g} px-2 py-1 text-start text-[10px] font-black uppercase`;
const tdc = `${g} px-2 py-1 align-top`;

function Card({
  testId,
  n,
  label,
  figure,
  tone,
  minus,
  foot,
}: {
  testId: string;
  n: number;
  label: string;
  figure: PsLotFlowFigure;
  tone: string;
  minus?: boolean;
  foot?: ReactNode;
}) {
  return (
    <div data-testid={testId} className="min-w-0 border-b border-e border-slate-300 px-2.5 py-1.5 dark:border-slate-700">
      <div className="flex items-center gap-1 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
        <span className="font-mono text-slate-400" dir="ltr">{n}</span>
        <span>{label}</span>
      </div>
      <div className={`font-mono text-[13px] font-black leading-tight ${tone}`} dir="ltr">
        {minus && hasQty(figure.qty) ? "− " : ""}
        {formatUnitQty(figure.qty)}
      </div>
      <div className="font-mono text-[10px] text-slate-500" dir="ltr">
        G {fmtNum(figure.grossKg)} · N {fmtNum(figure.netKg)}
      </div>
      {foot ? <div className="text-[10px] font-semibold text-slate-500">{foot}</div> : null}
    </div>
  );
}

export interface PsWhereNow {
  warehouses: Array<{ id: string | null; name: string; qty: UnitQty }>;
  comingToUs: UnitQty;
  onWayToCustomer: UnitQty;
  delivered: UnitQty;
  ourStock: UnitQty;
}

/** ONE row: 4 quantity cards (they reconcile) + lot summary + where is the goods now. */
export function PsLotTopRow({
  cards,
  lot,
  where,
  tr,
  onOpenWarehouse,
}: {
  cards: PsLotTopCards;
  lot: { countryName: string; branchName: string; warehouseId: string | null; warehouseName: string; origin: string; brandSize: string; goodsName: string };
  where: PsWhereNow;
  tr: Tr;
  onOpenWarehouse: (warehouseId: string) => void;
}) {
  const kv = (k: ReactNode, v: ReactNode) => (
    <div className="flex items-baseline justify-between gap-2 text-[10.5px] leading-snug">
      <span className="text-slate-500">{k}</span>
      <span className="text-end font-bold break-words">{v}</span>
    </div>
  );
  const wq = (m: UnitQty) => <span className="font-mono" dir="ltr">{hasQty(m) ? formatUnitQty(m) : "0"}</span>;
  return (
    <section
      data-testid="psj-compare-strip"
      className="grid grid-cols-2 overflow-hidden rounded-xl border-s border-t border-slate-300 bg-white md:grid-cols-3 xl:grid-cols-6 dark:border-slate-700 dark:bg-slate-900"
    >
      <Card
        testId="psj-flow-total"
        n={1}
        label={tr("l4_card_total", "Total purchased")}
        figure={cards.total}
        tone="text-slate-950 dark:text-white"
        foot={tr("l4_eq_total", "= Received + On the way + Not loaded")}
      />
      <Card testId="psj-flow-received" n={2} label={tr("lr_received", "Received")} figure={cards.received} tone="text-emerald-700 dark:text-emerald-300" />
      <Card
        testId="psj-flow-on-way"
        n={3}
        label={tr("lr_on_the_way", "On the way")}
        figure={cards.onTheWay}
        tone="text-amber-700 dark:text-amber-300"
        foot={
          <>
            {tr("lr_not_loaded", "Not loaded yet")}: <span className="font-mono" dir="ltr">{formatUnitQty(cards.notLoaded.qty)}</span>
          </>
        }
      />
      <Card
        testId="psj-flow-sold"
        n={4}
        label={tr("l4_card_sold_balance", "Sold / remaining balance")}
        figure={cards.sold}
        tone="text-rose-700 dark:text-rose-300"
        minus
        foot={
          <>
            {tr("lr_balance", "Remaining (balance)")}:{" "}
            <span
              data-testid="psj-lot-balance-value"
              className={`font-mono font-black ${isNeg(cards.balance.qty) ? "text-rose-600" : "text-blue-800 dark:text-blue-300"}`}
              dir="ltr"
            >
              {hasQty(cards.balance.qty) ? formatUnitQty(cards.balance.qty) : "NIL"}
            </span>
          </>
        }
      />
      <div data-testid="psj-lot-summary" className="min-w-0 border-b border-e border-slate-300 px-2.5 py-1.5 dark:border-slate-700">
        <div className="text-[10px] font-black uppercase text-slate-500">{tr("lot_summary_heading", "Lot Summary")}</div>
        {kv(tr("f_country", "Country"), lot.countryName || "—")}
        {kv(tr("f_branch", "Branch"), lot.branchName || "—")}
        {kv(
          tr("f_warehouse", "Warehouse"),
          lot.warehouseId ? (
            <button type="button" onClick={() => onOpenWarehouse(lot.warehouseId!)} className="cursor-pointer text-blue-700 underline decoration-dotted dark:text-blue-300">
              {lot.warehouseName || "—"}
            </button>
          ) : (
            lot.warehouseName || "—"
          ),
        )}
        {kv(tr("col_origin", "Origin"), lot.origin || "—")}
        {kv(`${tr("col_brand", "Brand")} / ${tr("col_size", "Size")}`, lot.brandSize || "—")}
      </div>
      <div data-testid="psj-where-is-goods" className="min-w-0 border-b border-e border-slate-300 px-2.5 py-1.5 dark:border-slate-700">
        <div className="text-[10px] font-black uppercase text-slate-500">{tr("psj_where_is_goods", "WHERE IS THE GOODS NOW")}</div>
        {where.warehouses.length > 0
          ? where.warehouses.map((w, i) => (
              <div key={`${w.id ?? "w"}-${i}`} data-testid="psj-managed-warehouse-position">
                {kv(
                  w.id ? (
                    <button type="button" onClick={() => onOpenWarehouse(w.id!)} className="cursor-pointer font-bold text-blue-700 underline decoration-dotted dark:text-blue-300">
                      {w.name || tr("lbl_in_warehouse", "In warehouse")}
                    </button>
                  ) : w.name || tr("lbl_in_warehouse", "In warehouse"),
                  wq(w.qty),
                )}
              </div>
            ))
          : kv(tr("lbl_in_warehouse", "In warehouse"), wq({}))}
        {kv(tr("psj_coming_to_us", "Coming to us (on the way)"), wq(where.comingToUs))}
        {kv(tr("psj_on_way_customer", "On the way to customer"), wq(where.onWayToCustomer))}
        {kv(tr("psj_delivered_customers", "Delivered to customers"), wq(where.delivered))}
        {kv(tr("psj_our_stock", "Our stock (warehouse + coming)"), wq(where.ourStock))}
      </div>
    </section>
  );
}

/** Bill no. with the four canonical serials on hover / focus / tap. */
export function PsBillSerialHover({ lang, billNo, serials }: { lang: SupportedLanguage; billNo: string; serials: PsLotBillLine["serials"] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const pending = t(lang, "lpw.serial_pending", "Assigned on transfer");
  const rows: Array<[string, string | null]> = [
    [t(lang, "lpw.serial_global", "Global Serial"), serials.global],
    [t(lang, "lpw.serial_country", "Country Serial"), serials.country],
    [t(lang, "lpw.serial_branch", "Branch Serial"), serials.branch],
    [t(lang, "lpw.serial_bill", "Bill Serial"), serials.bill],
  ];
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        data-testid="psj-bill-serial"
        className="inline-flex cursor-pointer items-center gap-1 font-mono font-black text-emerald-800 underline decoration-dotted dark:text-emerald-300"
        dir="ltr"
      >
        {billNo || "—"} <Info className="h-3 w-3" aria-hidden />
      </button>
      {open ? (
        <span
          id={id}
          role="tooltip"
          data-testid="psj-bill-serial-popover"
          className="absolute top-full z-30 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-2 text-start shadow-xl ltr:left-0 rtl:right-0 dark:border-slate-700 dark:bg-slate-900"
        >
          <span className="mb-1 block text-[11px] font-extrabold text-slate-700 dark:text-slate-200">{t(lang, "lpw.serial_title", "Serial Numbers")}</span>
          {rows.map(([label, value]) => (
            <span key={label} className="flex items-center justify-between gap-2 py-0.5 text-[11px]">
              <span className="text-slate-500">{label}</span>
              <span className={`font-mono font-bold ${value ? "text-slate-800 dark:text-slate-100" : "text-slate-400"}`} dir="ltr">
                {value || pending}
              </span>
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

const moneyFmt = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Purchase bill detail of the lot: one thin full-grid row per bill. */
export function PsLotBillStrip({
  bills,
  lang,
  tr,
  showAmounts,
}: {
  bills: PsLotBillLine[];
  lang: SupportedLanguage;
  tr: Tr;
  showAmounts: boolean;
}) {
  if (bills.length === 0) return null;
  return (
    <section data-testid="psj-bill-strip" className="overflow-x-auto rounded-xl border border-emerald-300 bg-white dark:border-emerald-900/60 dark:bg-slate-900">
      <table className="w-full min-w-[860px] border-collapse text-[11px]">
        <thead className="bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200">
          <tr>
            <th className={thc}>{tr("lp_col_bill", "Bill no. / date")}</th>
            <th className={thc}>{tr("col_entry_type", "Type")}</th>
            <th className={thc}>{tr("col_supplier_shipper", "Supplier (Shipper)")}</th>
            <th className={thc}>{tr("col_purchase_account", "Purchase Account No. / Name")}</th>
            <th className={thc}>{tr("l4_currency", "Currency")}</th>
            {showAmounts ? <th className={`${thc} text-end`}>{tr("lss_col_amount", "Amount")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {bills.map((b) => (
            <tr key={b.key} data-testid="psj-bill-row">
              <td className={tdc}>
                <PsBillSerialHover lang={lang} billNo={b.billNo} serials={b.serials} />
                <span className="ms-2 font-mono text-[10px] text-slate-500" dir="ltr">
                  {[b.manualBillNo, b.date].filter(Boolean).join(" · ") || "—"}
                </span>
              </td>
              <td className={`${tdc} font-semibold`}>
                {b.sourceKind === "local_purchase" ? tr("jlps_card_purchase", "Local Purchase") : b.sourceKind === "purchase_booking" ? tr("doc_purchase_booking", "Purchase Booking") : b.entryType}
              </td>
              <td className={tdc}>
                {b.supplierNo ? <span className="me-1 font-mono text-[10px] font-bold" dir="ltr">{b.supplierNo}</span> : null}
                <SavedText value={b.supplierName} lang={lang} kind="name" fallback="—" />
              </td>
              <td className={tdc}>
                {b.purchaseAccountNo ? <span className="me-1 font-mono text-[10px] font-bold" dir="ltr">{b.purchaseAccountNo}</span> : null}
                <SavedText value={b.purchaseAccountName} lang={lang} kind="name" fallback="—" />
              </td>
              <td className={`${tdc} font-mono`} dir="ltr">
                {[b.currency, b.finalCurrency && b.finalCurrency !== b.currency ? b.finalCurrency : ""].filter(Boolean).join(" → ") || "—"}
              </td>
              {showAmounts ? (
                <td className={`${tdc} whitespace-nowrap text-end font-mono`} dir="ltr">
                  {b.amount != null ? `${moneyFmt(b.amount)} ${b.currency}` : "—"}
                  {b.finalAmount != null ? <div className="text-[10px] text-slate-500">{moneyFmt(b.finalAmount)} {b.finalCurrency}</div> : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const STATUS_TONE: Record<PsLoadingEntryStatus, string> = {
  in_warehouse: "bg-emerald-100 text-emerald-800",
  received: "bg-emerald-100 text-emerald-800",
  partly_received: "bg-sky-100 text-sky-800",
  on_the_way: "bg-amber-100 text-amber-800",
  not_loaded: "bg-slate-200 text-slate-700",
  planned: "bg-violet-100 text-violet-800",
};

export function loadingEntryStatusLabel(st: PsLoadingEntryStatus, tr: Tr): string {
  if (st === "in_warehouse") return tr("lr_st_in_warehouse", "In warehouse (confirmed)");
  if (st === "received") return tr("lr_st_received", "Received");
  if (st === "partly_received") return tr("lr_st_partly", "Partly received");
  if (st === "on_the_way") return tr("lr_st_on_way_us", "On the way");
  if (st === "not_loaded") return tr("lr_st_not_loaded", "Not loaded yet");
  return tr("lr_st_planned", "Planned — not loaded");
}

/** "+" of a purchased row: one row per loading entry (loading record / warehouse-in move). */
export function PsPurchaseLoadingEntriesTable({ rows, tr }: { rows: PsLoadingEntryRow[]; tr: Tr }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1120px] border-collapse bg-white text-[11px] dark:bg-slate-900" data-testid="psj-loading-entries">
        <thead className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <tr>
            <th className={thc}>{tr("lr_col_loading", "Loading no. / date")}</th>
            <th className={thc}>{tr("lp_col_container_truck", "Container / truck no.")}</th>
            <th className={thc}>{tr("lr_col_container", "Container no.")}</th>
            <th className={thc}>{tr("lr_col_bl", "B/L no.")}</th>
            <th className={thc}>{tr("lss_col_seal", "Seal")}</th>
            <th className={thc}>{tr("l4_from_to", "From → To")}</th>
            <th className={`${thc} text-end`}>{tr("lr_col_qty", "Quantity")}</th>
            <th className={`${thc} text-end`}>{tr("col_gross_net_kg", "Gross / Net Kg")}</th>
            <th className={thc}>{tr("lr_col_received_date", "Date it reached us")}</th>
            <th className={thc}>{tr("col_status", "Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={10} className={`${tdc} text-center text-slate-400`}>
                {tr("lr_no_lines", "No loading recorded for this purchase entry yet.")}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={r.key} data-testid="psj-loading-entry-row">
                <td className={tdc}>
                  <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{r.loadingNo || "—"}</div>
                  <div className="whitespace-nowrap font-mono text-[10px] text-slate-500" dir="ltr">{r.loadingDate || "—"}</div>
                </td>
                <td className={tdc}>
                  <div className="font-mono font-semibold" dir="ltr">{r.truck || "—"}</div>
                  {r.vessel ? <div className="text-[10px] text-slate-500">{r.vessel}</div> : null}
                </td>
                <td className={`${tdc} font-mono font-bold`} dir="ltr">
                  {r.containerNos.length > 0 ? r.containerNos.map((c) => <div key={c}>{c}</div>) : "—"}
                  {r.containerSize ? <div className="text-[10px] font-normal text-slate-500">{r.containerSize}</div> : null}
                </td>
                <td className={`${tdc} whitespace-nowrap font-mono font-bold`} dir="ltr">{r.blNo || "—"}</td>
                <td className={`${tdc} font-mono`} dir="ltr">{r.seals.join(", ") || "—"}</td>
                <td className={tdc}>
                  <span className="font-semibold">{r.from || "—"}</span> <span className="text-slate-400">→</span>{" "}
                  <span className="font-semibold">{r.to || "—"}</span>
                </td>
                <td className={`${tdc} whitespace-nowrap text-end font-mono font-black text-emerald-700 dark:text-emerald-300`} dir="ltr">
                  {fmtQty(r.qty, r.unit)}
                </td>
                <td className={`${tdc} whitespace-nowrap text-end font-mono`} dir="ltr">
                  {r.grossKg == null ? "—" : `${fmtNum(r.grossKg)} / ${fmtNum(r.netKg ?? 0)}`}
                </td>
                <td className={`${tdc} whitespace-nowrap font-mono`} dir="ltr">
                  {r.receivedDate ? (
                    r.receivedDate
                  ) : r.expectedDate ? (
                    <span className="text-amber-700">
                      {tr("lr_st_expected", "Expected")} {r.expectedDate}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className={tdc}>
                  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black ${STATUS_TONE[r.status]}`}>
                    {loadingEntryStatusLabel(r.status, tr)}
                  </span>
                  {r.status === "partly_received" || r.status === "on_the_way" ? (
                    <div className="whitespace-nowrap font-mono text-[10px] text-amber-700" dir="ltr">
                      {fmtQty(r.inTransitQty, r.unit)} {tr("lr_in_transit_qty", "on the way")}
                    </div>
                  ) : null}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** "+" of a sold row: one row per sales loading (container / truck). */
export function PsSaleLoadingEntriesTable({
  rows,
  tr,
  noLoadingText,
  onOpenWarehouse,
}: {
  rows: PsSaleLoadingRow[];
  tr: Tr;
  noLoadingText: string;
  onOpenWarehouse: (warehouseId: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] border-collapse bg-white text-[11px] dark:bg-slate-900" data-testid="psj-sale-loading-entries">
        <thead className="bg-rose-50 text-rose-950 dark:bg-rose-950/30 dark:text-rose-200">
          <tr>
            <th className={thc}>{tr("lr_col_loading", "Loading no. / date")}</th>
            <th className={thc}>{tr("lp_col_container_truck", "Container / truck no.")}</th>
            <th className={thc}>{tr("lss_col_seal", "Seal")}</th>
            <th className={thc}>{tr("lr_col_bl", "B/L no.")}</th>
            <th className={thc}>{tr("psj_taken_from", "TAKEN FROM PURCHASE ENTRY")}</th>
            <th className={thc}>{tr("psj_loaded_from_wh", "LOADED FROM WAREHOUSE")}</th>
            <th className={`${thc} text-end`}>{tr("col_qty_out", "Qty Out")}</th>
            <th className={`${thc} text-end`}>{tr("col_gross_net_kg", "Gross / Net Kg")}</th>
            <th className={thc}>{tr("lr_col_received_date", "Date it reached us")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={9} className={`${tdc} text-center text-slate-500`}>{noLoadingText}</td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={r.key} data-testid="psj-sale-loading-entry-row">
                <td className={tdc}>
                  <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{r.loadingNo || "—"}</div>
                  <div className="whitespace-nowrap font-mono text-[10px] text-slate-500" dir="ltr">{r.loadingDate || "—"}</div>
                </td>
                <td className={`${tdc} font-mono font-bold`} dir="ltr">
                  {r.containerNo || "—"}
                  {r.size ? <div className="text-[10px] font-normal text-slate-500">{r.size}</div> : null}
                </td>
                <td className={`${tdc} font-mono`} dir="ltr">{r.seal || "—"}</td>
                <td className={`${tdc} whitespace-nowrap font-mono`} dir="ltr">{r.blNo || "—"}</td>
                <td className={`${tdc} font-mono`} dir="ltr">{r.takenFrom || "—"}</td>
                <td className={tdc}>
                  {r.warehouseId ? (
                    <button type="button" onClick={() => onOpenWarehouse(r.warehouseId!)} className="cursor-pointer font-bold text-blue-700 underline decoration-dotted">
                      {r.warehouseName || "—"}
                    </button>
                  ) : (
                    <span className="font-semibold">{r.warehouseName || "—"}</span>
                  )}
                </td>
                <td className={`${tdc} whitespace-nowrap text-end font-mono font-black text-rose-700`} dir="ltr">{fmtQty(r.qty, r.unit, true)}</td>
                <td className={`${tdc} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(r.grossKg)} / {fmtNum(r.netKg)}</td>
                <td className={`${tdc} whitespace-nowrap font-mono`} dir="ltr">{r.receivedDate || "—"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
