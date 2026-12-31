"use client";

import { printScreen } from "@/lib/reports/print-dom-fragment";
import Link from "next/link";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MoreVertical, Warehouse, X } from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { translateValue } from "@/lib/i18n/table-values";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";
import type { BillDetail, LoadDetail, SaleSummary, TransferDetail } from "@/lib/stock/register-detail";
import {
  billLinks, billSummaryCards, fillLoadUnits, fmtNum, goodsLoadingSummary, groupBillLoadings, loadState, qtyText, type UnitQty,
} from "@/lib/stock/register-bill-view";
import { groupStateLabel, renderWarehouseBillPrintHtml } from "@/lib/stock/register-bill-print-html";
import { WarehouseEntryView } from "./warehouse-entry-view";
import { BillCheckBody, useBillPrint } from "@/components/bill-check/journal-bill-check";
import type { BillCheck } from "@/lib/bill-check/model";
import { DemoListBar, DemoTablePanel, DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Detail = BillDetail | LoadDetail | TransferDetail;
type Tr = (key: string, fallback: string) => string;

const DASH = "—";
const val = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? DASH : String(v));

const PRINT_CSS = `
@media print {
  @page { size: A4 portrait; margin: 8mm; }
  body * { visibility: hidden !important; }
  #register-print-area, #register-print-area * { visibility: visible !important; }
  #register-print-area { position: absolute; left: 0; top: 0; width: 100%; }
  .no-print { display: none !important; }
}`;

// Older warehouse labels used by the single-entry views, not all present in the global column-header dictionary.
const WAREHOUSE_LANGUAGES = ["ur", "ar", "fa", "ps"] as const;
const WAREHOUSE_DETAIL_LABELS: Record<string, readonly [string, string, string, string]> = {
  "TRUCK NUMBER": ["ٹرک نمبر", "رقم الشاحنة", "شماره کامیون", "د لارۍ شمېره"],
  "CONTAINER NUMBER": ["کنٹینر نمبر", "رقم الحاوية", "شماره کانتینر", "د کانټینر شمېره"],
  "BILL DETAILS": ["بل کی تفصیلات", "تفاصيل الفاتورة", "جزئیات فاکتور", "د بیل جزئیات"],
  "PURCHASE TYPE": ["خریداری کی قسم", "نوع الشراء", "نوع خرید", "د پېرود ډول"],
  "LOADING & STOCK TRANSFER ENTRIES": ["لوڈنگ اور اسٹاک ٹرانسفر کے اندراجات", "قيود التحميل وتحويل المخزون", "ثبت‌های بارگیری و انتقال موجودی", "د بارولو او سټاک لېږد ثبتونه"],
  "ENTRY NO.": ["اندراج نمبر", "رقم القيد", "شماره ثبت", "د ثبت شمېره"],
  "TRANSFER": ["ٹرانسفر", "التحويل", "انتقال", "لېږد"],
  "TRANSFER HISTORY": ["ٹرانسفر کی تفصیل", "سجل التحويلات", "تاریخچه انتقال", "د لېږد تاریخچه"],
  "TRANSFER NO.": ["ٹرانسفر نمبر", "رقم التحويل", "شماره انتقال", "د لېږد شمېره"],
  "SALES ORDER NO.": ["سیلز آرڈر نمبر", "رقم أمر البيع", "شماره سفارش فروش", "د پلور امر شمېره"],
  "ORIGINAL QUANTITY": ["اصل مقدار", "الكمية الأصلية", "مقدار اصلی", "اصلي مقدار"],
  "SHORTAGE / DAMAGE": ["کمی / نقصان", "نقص / تلف", "کسری / خسارت", "کموالی / زیان"],
  "TRANSFERRED QUANTITY": ["منتقل شدہ مقدار", "الكمية المحوّلة", "مقدار انتقال‌یافته", "لېږدول شوی مقدار"],
  "WAREHOUSE STOCK REGISTER": ["گودام اسٹاک رجسٹر", "سجل مخزون المستودع", "دفتر موجودی انبار", "د ګودام د سټاک راجستر"],
  "ENTRY DETAILS": ["اندراج کی تفصیلات", "تفاصيل القيد", "جزئیات ثبت", "د ثبت جزئیات"],
  "ORIGINAL BILL": ["اصل بل", "الفاتورة الأصلية", "فاکتور اصلی", "اصلي بیل"],
  "STOCK ENTERS THIS REGISTER ONLY THROUGH A CONFIRMED WAREHOUSE TRANSFER.": [
    "اس رجسٹر میں اسٹاک صرف تصدیق شدہ گودام ٹرانسفر سے آتا ہے۔",
    "لا يُضاف المخزون إلى هذا السجل إلا عبر تحويل مستودع مؤكّد.",
    "موجودی فقط از طریق انتقال تأییدشده انبار وارد این دفتر می‌شود.",
    "سټاک یوازې د ګودام له تایید شوي لېږد څخه په دې راجستر کې ثبتېږي.",
  ],
};

const DETAIL_PATH = "/dashboard/stock/warehouse-register/view";
const REGISTER_PATH = "/dashboard/stock/warehouse-register";
const detailHref = (params: Record<string, string>) => `${DETAIL_PATH}?${new URLSearchParams(params).toString()}`;

/* ------------------------------------------------------------------ building blocks */

function Section({ id, title, count, children }: { id?: string; title: string; count?: number; children: ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-24">
      <DemoTablePanel className="rounded-xl">
        <DemoListBar title={title} count={count} className="py-1.5" />
        <div className="min-w-0 p-2">{children}</div>
      </DemoTablePanel>
    </section>
  );
}

type Col = { label: string; num?: boolean };
const cellBase = "border border-slate-300 px-1.5 py-1 align-top [overflow-wrap:anywhere] dark:border-slate-700";

/** Full grid lines, numbers right-aligned (logical end), no truncation; scrolls sideways on small screens. */
function GridTable({ cols, children, empty, minWidth = 640, testId }: { cols: Col[]; children: ReactNode; empty?: string | false; minWidth?: number; testId?: string }) {
  return (
    <div className="w-full max-w-full overflow-x-auto" tabIndex={0} data-testid={testId}>
      <table className="w-full border-collapse text-[11px] leading-snug text-slate-900 dark:text-slate-100" style={{ minWidth }}>
        <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <tr>{cols.map((c, i) => <th key={i} scope="col" className={`${cellBase} ${c.num ? "text-end" : "text-start"}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {children}
          {empty ? <tr><td colSpan={cols.length} className={`${cellBase} py-3 text-center text-slate-500`}>{empty}</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}
const Td = ({ children, num, className = "" }: { children: ReactNode; num?: boolean; className?: string }) => (
  <td className={`${cellBase} ${num ? "whitespace-nowrap text-end tabular-nums" : "text-start"} ${className}`}>{children}</td>
);

function ViewLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="no-print inline-flex min-h-[44px] items-center rounded border border-slate-300 bg-white px-2 font-bold text-teal-900 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 sm:min-h-7">
      {label}
    </Link>
  );
}

function Fields({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-1 border-s border-t border-slate-300 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0 border-b border-e border-slate-300 px-2 py-1 dark:border-slate-700">
          <dt className="text-[10px] font-black uppercase text-slate-500">{k}</dt>
          <dd className="text-[12px] font-semibold text-slate-950 [overflow-wrap:anywhere] dark:text-slate-50"><bdi>{v}</bdi></dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ bill content */

function BillContent({ detail, tr, lang }: { detail: BillDetail; tr: Tr; lang: string }) {
  const unitLabel = (u: string) => (u ? translateValue(lang, u) : "");
  const status = (v: string) => (v && v !== DASH ? translateValue(lang, v) : DASH);
  const q = (list: UnitQty[]) => qtyText(list, unitLabel);
  const withUnit = (n: number | null, unit: string) => `${fmtNum(n)}${unit ? ` ${unitLabel(unit)}` : ""}`;
  const groups = useMemo(() => groupBillLoadings(fillLoadUnits(detail.loads, detail.goods)), [detail.loads, detail.goods]);
  const summary = useMemo(() => goodsLoadingSummary(detail.goods, groups), [detail.goods, groups]);
  const cards = useMemo(() => billSummaryCards(detail), [detail]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  const empty = tr("empty", "No entries found.");
  const loadingTitle = (i: number) => tr("loading_n", "Loading {n}").replace("{n}", String(i));
  const vehicles = (c: number, t: number) => [
    c ? tr("containers_n", "{n} containers").replace("{n}", String(c)) : "",
    t ? tr("trucks_n", "{n} trucks").replace("{n}", String(t)) : "",
  ].filter(Boolean).join(" · ") || DASH;
  const loadHref = (row: BillDetail["loads"][number]) => detailHref({
    kind: "loading", id: row.id,
    ...(row.entryType === "local" && row.entryBillId ? { type: "local", billId: row.entryBillId } : {}),
  });
  const saleLines = (s: SaleSummary) => (s.quantityLines?.length ? s.quantityLines : [{ unit: s.unit, qty: s.qty }]);

  return (
    <>
      <Section id="bill-details" title={tr("sec_bill", "Bill details")}>
        <Fields items={[
          [tr("f_purchase_no", "Purchase no."), detail.purchaseNo],
          [tr("f_date", "Purchase date"), detail.purchaseDate],
          [tr("f_type", "Bill type"), detail.billType === "booking" ? tr("type_booking", "Purchase booking") : tr("type_local", "Local purchase")],
          [tr("f_manual", "Manual bill no."), detail.manualNo],
          [tr("f_supplier", "Supplier"), detail.supplier],
          [tr("f_purchase_account", "Purchase account"), detail.purchaseAccount],
          [tr("f_sales_account", "Sales account"), detail.salesAccount],
          [tr("f_country", "Country"), detail.country],
          [tr("f_branch", "Branch"), detail.branch],
          [tr("f_currency", "Currency"), detail.currency],
          [tr("f_rate", "Exchange rate"), fmtNum(detail.exchangeRate)],
          [tr("f_amount", "Final amount"), fmtNum(detail.totalAmount)],
          [tr("f_payment_type", "Payment type"), detail.paymentType],
          [tr("f_status", "Status"), status(detail.status)],
          [tr("f_payment_status", "Payment status"), status(detail.paymentStatus)],
        ]} />
      </Section>

      <Section id="goods" title={tr("sec_goods", "Goods")} count={detail.goods.length}>
        <GridTable testId="wsrb-goods" empty={detail.goods.length ? false : empty} cols={[
          { label: tr("c_no", "No."), num: true }, { label: tr("c_goods", "Goods name") }, { label: tr("c_brand", "Brand") }, { label: tr("c_size", "Size") },
          { label: tr("c_quality", "Quality / packing") }, { label: tr("c_qty", "Qty"), num: true }, { label: tr("c_unit", "Unit") },
          { label: tr("c_gross", "Gross (kg)"), num: true }, { label: tr("c_net", "Net (kg)"), num: true },
        ]}>
          {detail.goods.map((g, i) => (
            <tr key={i}>
              <Td num>{i + 1}</Td><Td>{val(g.goodsName)}</Td><Td>{val(g.brand)}</Td><Td>{val(g.size)}</Td>
              <Td>{val([g.quality && g.quality !== DASH ? g.quality : "", g.packing ? `${fmtNum(g.packing)} KG` : ""].filter(Boolean).join(" · "))}</Td>
              <Td num>{fmtNum(g.qty)}</Td><Td>{val(unitLabel(g.unit))}</Td><Td num>{fmtNum(g.gross)}</Td><Td num>{fmtNum(g.net)}</Td>
            </tr>
          ))}
        </GridTable>
      </Section>

      <Section id="loading" title={tr("sec_loadings", "Loadings")} count={groups.length}>
        <GridTable testId="wsrb-loadings" minWidth={860} empty={groups.length ? false : empty} cols={[
          { label: "" }, { label: tr("c_loading", "Loading") }, { label: tr("c_date", "Date") }, { label: tr("c_loading_no", "Loading no.") },
          { label: tr("c_vehicles", "Containers / trucks") }, { label: tr("c_qty", "Qty"), num: true }, { label: tr("c_gross", "Gross (kg)"), num: true },
          { label: tr("c_net", "Net (kg)"), num: true }, { label: tr("c_from_to", "From → To") }, { label: tr("c_status", "Status") },
        ]}>
          {groups.map((g) => {
            const expanded = open.has(g.key);
            return (
              <Fragment key={g.key}>
                <tr className="bg-amber-50/70 font-semibold dark:bg-amber-950/30" data-testid="wsrb-loading-row">
                  <Td>
                    <button type="button" onClick={() => toggle(g.key)} aria-expanded={expanded}
                      aria-label={expanded ? tr("collapse", "Hide containers / trucks") : tr("expand", "Show containers / trucks")}
                      className="no-print grid size-7 place-items-center rounded border border-amber-300 bg-white text-sm font-black text-amber-900 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700">
                      {expanded ? "−" : "+"}
                    </button>
                  </Td>
                  <Td>{loadingTitle(g.index)}</Td><Td>{g.date}</Td><Td><bdi>{g.loadingNo}</bdi></Td><Td>{vehicles(g.containers, g.trucks)}</Td>
                  <Td num>{q(g.qty)}</Td><Td num>{fmtNum(g.gross)}</Td><Td num>{fmtNum(g.net)}</Td>
                  <Td><bdi>{g.from}</bdi> <span aria-hidden="true" className="inline-block rtl:rotate-180">→</span> <bdi>{g.to}</bdi></Td><Td>{groupStateLabel(tr, g.state)}</Td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={10} className="border border-slate-300 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <GridTable minWidth={820} cols={[
                        { label: tr("c_no", "No."), num: true }, { label: tr("c_container", "Container no.") }, { label: tr("c_seal", "Seal no.") },
                        { label: tr("c_bl", "B/L no.") }, { label: tr("c_truck", "Truck no.") }, { label: tr("c_qty", "Qty"), num: true },
                        { label: tr("c_gross", "Gross (kg)"), num: true }, { label: tr("c_net", "Net (kg)"), num: true },
                        { label: tr("c_received", "Received / on the way") }, { label: tr("c_actions", "Actions") },
                      ]}>
                        {g.children.map((c, ci) => {
                          const st = loadState(c);
                          return (
                            <tr key={c.id} data-testid="wsrb-loading-sub">
                              <Td num>{`${g.index}.${ci + 1}`}</Td><Td><bdi>{c.container}</bdi></Td><Td><bdi>{val(c.seal)}</bdi></Td><Td><bdi>{c.bl}</bdi></Td>
                              <Td><bdi>{c.truck}</bdi></Td><Td num>{withUnit(c.qty, c.unit)}</Td><Td num>{fmtNum(c.gross)}</Td><Td num>{fmtNum(c.net)}</Td>
                              <Td>{groupStateLabel(tr, st)}{st === "received" && c.receivedAt && c.receivedAt !== DASH ? ` · ${c.receivedAt}` : ""}</Td>
                              <Td>{c.linkable === false ? DASH : <ViewLink href={loadHref(c)} label={tr("view", "View")} />}</Td>
                            </tr>
                          );
                        })}
                      </GridTable>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </GridTable>

        <h3 className="mb-1 mt-3 text-[11px] font-black uppercase text-teal-900 dark:text-teal-200">{tr("sec_goods_summary", "Goods loading summary")}</h3>
        <GridTable testId="wsrb-goods-summary" minWidth={560 + groups.length * 70} empty={summary.length ? false : empty} cols={[
          { label: tr("c_goods", "Goods name") }, { label: tr("c_brand", "Brand") }, { label: tr("c_size", "Size") }, { label: tr("c_purchased", "Purchased"), num: true },
          ...groups.map((g) => ({ label: loadingTitle(g.index), num: true })),
          { label: tr("c_loaded_total", "Loaded so far"), num: true }, { label: tr("c_not_loaded", "Not loaded"), num: true },
        ]}>
          {summary.map((r, i) => (
            <tr key={i}>
              <Td>{r.unmatched ? tr("unmatched", "Not matched to a goods line") : val(r.goodsName)}</Td><Td>{val(r.brand)}</Td><Td>{val(r.size)}</Td>
              <Td num>{r.purchased === null ? DASH : withUnit(r.purchased, r.unit)}</Td>
              {r.perLoading.map((x, gi) => <Td key={gi} num>{fmtNum(x)}</Td>)}
              <Td num className="font-black">{withUnit(r.loaded, r.unit)}</Td>
              <Td num className="font-black">{r.notLoaded === null ? DASH : withUnit(r.notLoaded, r.unit)}</Td>
            </tr>
          ))}
        </GridTable>
      </Section>

      <Section id="sales" title={tr("sec_sales", "Sales from this bill")} count={detail.sales.length}>
        <GridTable testId="wsrb-sales" minWidth={900} empty={detail.sales.length ? false : empty} cols={[
          { label: tr("c_sale_entry", "Sale entry") }, { label: tr("c_serial", "Serial") }, { label: tr("c_date", "Date") }, { label: tr("c_customer", "Customer") },
          { label: tr("c_goods", "Goods name") }, { label: tr("c_qty", "Qty"), num: true }, { label: tr("c_gross", "Gross (kg)"), num: true },
          { label: tr("c_net", "Net (kg)"), num: true }, { label: tr("c_invoice_type", "Invoice type") }, { label: tr("c_status", "Status") }, { label: tr("c_actions", "Actions") },
        ]}>
          {detail.sales.map((s) => (
            <tr key={s.id}>
              <Td><bdi>{s.saleNo}</bdi></Td><Td><bdi>{val(s.entrySerial)}</bdi></Td><Td>{s.date}</Td><Td>{s.customer}</Td><Td>{s.goodsName}</Td>
              <Td num>{saleLines(s).map((l) => withUnit(l.qty, l.unit)).join(" · ")}</Td><Td num>{fmtNum(s.gross)}</Td><Td num>{fmtNum(s.net)}</Td>
              <Td>{status(s.invoiceType ?? DASH)}</Td><Td>{status(s.status)}</Td>
              <Td><ViewLink href={detailHref({ kind: "bill", type: detail.billType, id: detail.id, sale: s.id })} label={tr("view", "View")} /></Td>
            </tr>
          ))}
        </GridTable>
      </Section>

      <Section id="transfers" title={tr("sec_transfers", "Transfer history")} count={detail.transfers.length}>
        <GridTable testId="wsrb-transfers" minWidth={820} empty={detail.transfers.length ? false : empty} cols={[
          { label: tr("c_transfer_no", "Transfer no.") }, { label: tr("c_date", "Date") }, { label: tr("c_destination", "Destination") },
          { label: tr("c_warehouse", "Warehouse") }, { label: tr("c_goods", "Goods name") }, { label: tr("c_qty", "Qty"), num: true },
          { label: tr("c_status", "Status") }, { label: tr("c_reference", "Reference") }, { label: tr("c_actions", "Actions") },
        ]}>
          {detail.transfers.map((x) => (
            <tr key={x.id}>
              <Td><bdi>{x.transferNo}</bdi></Td><Td>{x.date}</Td><Td>{status(x.destination)}</Td><Td>{x.warehouse}</Td><Td>{x.goodsName}</Td>
              <Td num>{withUnit(x.qty, x.unit)}</Td><Td>{status(x.status)}</Td><Td><bdi>{x.reference}</bdi></Td>
              <Td><ViewLink href={detailHref({ kind: x.entryKind ?? "transfer", id: x.id })} label={tr("view", "View")} /></Td>
            </tr>
          ))}
        </GridTable>
      </Section>

      <section id="remaining" aria-label={tr("sec_summary", "Summary")} className="grid scroll-mt-24 grid-cols-1 gap-2 md:grid-cols-3" data-testid="wsrb-cards">
        <SummaryCard tone="blue" title={tr("card_purchased", "Total purchased in this bill")} rows={[
          [tr("k_qty", "Quantity"), q(cards.purchased.qty), true],
          [tr("k_gross", "Gross weight"), fmtNum(cards.purchased.gross)],
          [tr("k_net", "Net weight"), fmtNum(cards.purchased.net)],
        ]} />
        <SummaryCard tone="amber" title={tr("card_today", "As of today")} rows={[
          [tr("k_received", "Received"), q(cards.received), true],
          [tr("k_on_the_way", "On the way"), q(cards.onTheWay)],
          [tr("k_not_loaded", "Not loaded yet"), q(cards.notLoaded)],
          [tr("k_with_customers", "With customers"), q(cards.withCustomers)],
        ]} />
        <SummaryCard tone="emerald" title={tr("card_sold", "Sold and remaining")} rows={[
          [tr("k_sold", "Sold"), q(cards.sold), true],
          ...(cards.shortage.some((x) => x.qty) ? [[tr("k_shortage", "Shortage / damage"), q(cards.shortage)] as [string, string]] : []),
          [tr("k_remaining", "Remaining balance"), q(cards.remaining), true],
          ...(cards.stockRemaining ? [[tr("k_stock_remaining", "Stock register balance"), q(cards.stockRemaining)] as [string, string]] : []),
        ]} />
      </section>
    </>
  );
}

const TONES = {
  blue: "border-t-blue-600",
  amber: "border-t-amber-500",
  emerald: "border-t-emerald-600",
} as const;
function SummaryCard({ title, rows, tone }: { title: string; rows: Array<[string, string, boolean?]>; tone: keyof typeof TONES }) {
  return (
    <article className={`min-w-0 rounded-xl border border-t-[3px] border-slate-200 bg-white px-3 py-2 shadow-2xs dark:border-slate-800 dark:bg-slate-900 ${TONES[tone]}`}>
      <h2 className="mb-1 text-[11px] font-black uppercase text-slate-700 dark:text-slate-200">{title}</h2>
      <dl className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map(([k, v, strong]) => (
          <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-3 py-0.5">
            <dt className="text-[11px] font-semibold text-slate-500">{k}</dt>
            <dd className={`text-end text-[12px] tabular-nums text-slate-950 [overflow-wrap:anywhere] dark:text-slate-50 ${strong ? "font-black" : "font-semibold"}`}><bdi>{v}</bdi></dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

/* ------------------------------------------------------------------ top bar */

function BillTitle({ detail, tr }: { detail: BillDetail; tr: Tr }) {
  const s = detail.serials;
  return (
    <span className="group relative inline-flex flex-col outline-none" tabIndex={0} data-testid="wsrb-title">
      <span className="text-[15px] leading-tight">{tr("title_bill", "Bill details")} · <bdi>{detail.purchaseNo}</bdi></span>
      <span className="text-[11px] font-semibold text-white/80"><bdi>{detail.purchaseDate}</bdi></span>
      {s && (
        <span role="tooltip" className="pointer-events-none invisible absolute start-0 top-full z-50 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-2 text-[11px] font-semibold text-slate-900 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus:visible group-focus:opacity-100">
          <span className="mb-1 block text-[10px] font-black uppercase text-teal-800">{tr("serials", "Audit serials")}</span>
          {([
            [tr("serial_global", "Global serial"), s.superAdmin], [tr("serial_country", "Country serial"), s.country],
            [tr("serial_branch", "Branch serial"), s.branch], [tr("serial_entry", "Entry serial"), s.entry],
          ] as const).map(([k, v]) => (
            <span key={k} className="flex justify-between gap-2 border-b border-slate-100 py-0.5 last:border-0">
              <span className="text-slate-500">{k}</span><bdi className="font-mono font-black">{v}</bdi>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

type MenuItem = { label: string; onSelect?: () => void; href?: string; testId?: string };
function MoreMenu({ items, label, dir }: { items: MenuItem[]; label: string; dir: "rtl" | "ltr" }) {
  const [open, setOpen] = useState(false);
  const cls = "flex min-h-11 w-full items-center rounded-md px-2.5 text-start text-xs font-semibold text-slate-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700 lg:min-h-8";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} title={label} className={demoGhostBtn} data-testid="wsrb-more">
          <MoreVertical aria-hidden="true" className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent dir={dir} align={dir === "rtl" ? "start" : "end"} collisionPadding={8} className="w-56 max-w-[calc(100vw-1rem)] p-1" aria-label={label}>
        {items.map((item) => item.href ? (
          <Link key={item.label} href={item.href} onClick={() => setOpen(false)} className={cls} data-testid={item.testId}>{item.label}</Link>
        ) : (
          <button key={item.label} type="button" onClick={() => { setOpen(false); item.onSelect?.(); }} className={cls} data-testid={item.testId}>{item.label}</button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ page */

function ViewInner() {
  const lang = useActiveLanguage();
  const screen = useErpScreen("wsrb", lang);
  const tr = screen.t;
  const languageIndex = WAREHOUSE_LANGUAGES.findIndex((code) => code === lang);
  const t = (label: string) => {
    const translated = translateHeader(lang, label);
    return translated === label && languageIndex >= 0 ? WAREHOUSE_DETAIL_LABELS[label]?.[languageIndex] ?? label : translated;
  };
  const isRtl = languageIndex >= 0;
  const router = useRouter();
  const sp = useSearchParams();
  const kind = sp.get("kind") ?? "";
  const type = sp.get("type") ?? "";
  const id = sp.get("id") ?? "";
  const billId = sp.get("billId") ?? "";
  const saleId = sp.get("sale") ?? "";
  const autoPrint = sp.get("print");
  const printed = useRef<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const requestKey = JSON.stringify([kind, type, id, billId, lang, refresh]);
  const [result, setResult] = useState<{ key: string; detail: Detail; check: BillCheck | null } | null>(null);
  const detail = result?.key === requestKey ? result.detail : null;
  const check = result?.key === requestKey ? result.check : null;
  const papers = useBillPrint(check, lang);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const isBill = detail?.kind === "bill" && !saleId;
  const sale = detail?.kind === "bill" && saleId ? (detail.sales ?? []).find((row) => row.id === saleId) : null;

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ kind, id, lang });
    if (type) qs.set("type", type);
    if (billId) qs.set("billId", billId);
    setLoading(true);
    setError("");
    fetch(`/api/erp/stock/warehouse-register/detail?${qs.toString()}`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.ok) throw new Error(body?.error?.message || "load failed");
        if (!cancelled) setResult({ key: requestKey, detail: body.data.detail, check: body.data.check ?? null });
      })
      .catch(() => {
        if (!cancelled) {
          setResult(null);
          setError(tr("error", "Could not load this bill."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tr follows lang, already in the key
  }, [kind, type, id, billId, lang, requestKey]);

  /** Print / PDF through the shared preview: template picker, per-form design, language + orientation rebuild, Print, PDF. */
  const openBillPrint = (bill: BillDetail) => {
    if (check) { papers.print(); return; }
    const printedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
    const html = renderWarehouseBillPrintHtml(bill, { lang, orientation: "portrait", printedAt });
    printStore.openPrint(html, `${tr("title_bill", "Bill details")} · ${bill.purchaseNo}`, {
      lang,
      templateKey: "inventory:warehouse_bill",
      formKey: "stock/warehouse-register|bill",
      rebuild: ({ lang: l, orientation }) => renderWarehouseBillPrintHtml(bill, { lang: l, orientation, printedAt }),
    });
  };

  useEffect(() => {
    if (loading || !isBill || !autoPrint || detail?.kind !== "bill" || detail.id !== id) return;
    const key = `${id}:${autoPrint}`;
    if (printed.current === key) return;
    printed.current = key;
    openBillPrint(detail);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once per bill + print flag
  }, [autoPrint, detail, id, isBill, loading]);

  // Content arrives after the page's first anchor scroll. Retry against the rendered section.
  useEffect(() => {
    if (!isBill || loading || detail?.id !== id) return;
    const hash = window.location.hash.slice(1);
    if (["bill-details", "goods", "loading", "transfers", "sales", "remaining"].includes(hash)) {
      document.getElementById(hash)?.scrollIntoView?.({ block: "start" });
    }
  }, [detail?.id, id, isBill, loading]);

  useEffect(() => {
    if (loading || !autoPrint || !detail || detail.id !== id || !sale) return;
    const key = `${id}:${saleId}:${autoPrint}`;
    if (printed.current === key) return;
    const timer = window.setTimeout(() => {
      printed.current = key;
      printScreen();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [autoPrint, detail, id, loading, sale, saleId]);

  if (!loading && detail && detail.kind !== "bill") {
    return <WarehouseEntryView detail={detail} t={t} direction={isRtl ? "rtl" : "ltr"} autoPrint={autoPrint} />;
  }

  const back = () => {
    if (saleId && detail?.kind === "bill") router.push(detailHref({ kind: "bill", type: detail.billType, id: detail.id }) + "#sales");
    else router.push(REGISTER_PATH);
  };
  const close = () => router.push(REGISTER_PATH);
  const bill = detail?.kind === "bill" ? detail : null;
  const links = bill ? billLinks(bill) : null;
  const menu: MenuItem[] = isBill && bill && links ? [
    { label: tr("print", "Print"), onSelect: () => openBillPrint(bill), testId: "wsrb-print" },
    { label: tr("pdf", "PDF"), onSelect: () => openBillPrint(bill), testId: "wsrb-pdf" },
    { label: tr("invoice_template", "Invoice template"), onSelect: () => openBillPrint(bill), testId: "wsrb-template" },
    { label: tr("refresh", "Refresh"), onSelect: () => setRefresh((n) => n + 1) },
    { label: tr("open_bill", "Open bill"), href: links.bill },
    { label: tr("open_loading", "Open loading"), href: links.loading },
  ] : sale ? [
    { label: tr("print", "Print"), onSelect: () => printScreen() },
    { label: tr("pdf", "PDF"), onSelect: () => printScreen() },
  ] : [{ label: tr("refresh", "Refresh"), onSelect: () => setRefresh((n) => n + 1) }];

  return (
    <div dir={screen.dir} className="mx-auto w-full min-w-0 max-w-[1600px] space-y-2.5 p-2 md:p-3">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <DemoTopBar
        className="no-print"
        icon={<Warehouse />}
        title={isBill && bill ? <BillTitle detail={bill} tr={tr} /> : sale && bill ? <>{tr("sale_entry_title", "Sales entry")} · <bdi>{sale.saleNo}</bdi></> : tr("title_bill", "Bill details")}
        onBack={back}
        backLabel={tr("back", "Back")}
      >
        <MoreMenu items={menu} label={tr("more", "More actions")} dir={screen.dir} />
        <button type="button" onClick={close} aria-label={tr("close", "Close")} title={tr("close", "Close")} className={demoGhostBtn} data-testid="wsrb-close">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </DemoTopBar>

      {papers.view}
      {loading && <p className="text-[12px] text-slate-500">{tr("loading_data", "Loading…")}</p>}
      {!loading && error && <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-[12px] text-rose-800">{error}</div>}

      {!loading && detail && (
        <div id="register-print-area" className="space-y-2.5">
          {/* The approved bill view (31 Dec 2026); the earlier tables stay for a bill the checking service cannot read. */}
          {bill && isBill && (check ? <BillCheckBody check={check} /> : <BillContent detail={bill} tr={tr} lang={lang} />)}

          {sale && bill && (
            <Section title={tr("sale_entry_title", "Sales entry")}>
              <Fields items={[
                [tr("original_bill", "Original bill"), bill.purchaseNo],
                [tr("c_sale_entry", "Sale entry"), sale.saleNo], [tr("c_serial", "Serial"), val(sale.entrySerial)], [tr("c_date", "Date"), sale.date],
                [tr("c_customer", "Customer"), sale.customer], [tr("c_goods", "Goods name"), sale.goodsName],
                [tr("c_qty", "Qty"), `${fmtNum(sale.qty)}${sale.unit ? ` ${translateValue(lang, sale.unit)}` : ""}`],
                [tr("c_net", "Net (kg)"), fmtNum(sale.net)], [tr("f_amount", "Final amount"), fmtNum(sale.amount)], [tr("f_currency", "Currency"), sale.currency],
                [tr("c_invoice_type", "Invoice type"), val(sale.invoiceType)], [tr("c_status", "Status"), translateValue(lang, sale.status)],
                [tr("f_payment_status", "Payment status"), translateValue(lang, sale.paymentStatus)],
              ]} />
            </Section>
          )}

          {saleId && !sale && (
            <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">{tr("no_records", "No records found.")}</p>
          )}

          <footer className="text-[10px] text-slate-500">{tr("footer_note", "Stock enters this register only through a confirmed warehouse transfer.")}</footer>
        </div>
      )}
    </div>
  );
}

export default function WarehouseRegisterViewPage() {
  return (
    <Suspense fallback={null}>
      <ViewInner />
    </Suspense>
  );
}
