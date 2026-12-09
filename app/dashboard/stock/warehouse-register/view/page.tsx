"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { WAREHOUSE_PRINT_CSS, WarehouseBillPrintSheet, type PrintOrientation } from "@/features/stock/components/warehouse-bill-print-sheet";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { BillDetail, LaneSummary, LoadDetail, SaleSummary, TransferDetail } from "@/lib/stock/register-detail";
import { WarehouseEntryView } from "./warehouse-entry-view";

type Detail = BillDetail | LoadDetail | TransferDetail;

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 3 }));
const val = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "—" : String(v));

const PRINT_CSS = `
@media print {
  @page { size: A4 landscape; margin: 8mm; }
  body * { visibility: hidden !important; }
  #register-print-area, #register-print-area * { visibility: visible !important; }
  #register-print-area { position: absolute; left: 0; top: 0; width: 100%; }
  .no-print { display: none !important; }
}`;

// Older warehouse labels are not all present in the global column-header dictionary.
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

function detailHref(params: Record<string, string>) {
  return `${DETAIL_PATH}?${new URLSearchParams(params).toString()}`;
}

function Section({ id, title, count, children }: { id?: string; title: string; count?: number; children: ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-24 overflow-hidden rounded-lg border border-slate-200 bg-white">
      <h2 className="flex items-center gap-2 bg-teal-800 px-3 py-2 text-[11px] font-black uppercase text-white">
        {title}
        {count !== undefined && <span className="rounded bg-white/15 px-1.5 py-0.5 tabular-nums">{count}</span>}
      </h2>
      <div className="min-w-0 p-3">{children}</div>
    </section>
  );
}

function Fields({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[10px] font-black uppercase text-slate-500">{k}</dt>
          <dd className="break-words text-[12px] font-semibold text-black">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Grid({ head, rows, empty = "—", actions = false }: { head: string[]; rows: ReactNode[][]; empty?: string; actions?: boolean }) {
  const actionIndex = actions ? head.length - 1 : -1;
  return (
    <div className="w-full max-w-full overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700" tabIndex={0}>
      <table className="w-full min-w-[720px] text-[11px]">
        <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-700">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={`px-2 py-1 text-start ${i === actionIndex ? "sticky end-0 z-10 border-s border-slate-200 bg-slate-100" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-2 py-3 text-center text-slate-500">{empty}</td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {r.map((c, j) => (
                <td key={j} className={`px-2 py-1 text-black ${j === actionIndex ? "sticky end-0 border-s border-slate-100 bg-white" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Translate = (label: string) => string;

function RowActions({ href, t }: { href: string; t: Translate }) {
  const style = "inline-flex min-h-[44px] sm:min-h-8 items-center rounded border border-slate-300 bg-white px-2 font-bold text-teal-900 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700";
  return (
    <div className="no-print flex items-center gap-1 whitespace-nowrap">
      <Link href={href} className={style}>{t("VIEW")}</Link>
      <Link href={`${href}&print=a4`} className={style}>{t("PRINT")}</Link>
    </div>
  );
}

function vehicleFields(load: LaneSummary, t: Translate): Array<[string, string]> {
  return [
    [t("LOADING DATE"), load.loadingDate],
    [t("TRUCK NUMBER"), load.truck],
    [t("CONTAINER NUMBER"), load.container],
    [t("CONTAINER TYPE"), val(load.containerType)],
    [t("BL NUMBER"), load.bl],
    [t("DRIVER"), load.driver],
    [t("DRIVER PHONE"), val(load.driverPhone)],
    [t("TRANSPORT MODE"), val(load.transportMode)],
    [t("FROM"), load.loadingPort],
    [t("TO"), load.receivingPort],
    [t("INTO WAREHOUSE"), val(load.warehouse)],
    [t("CURRENT LOCATION"), val(load.currentLocation)],
    [t("LOADED QUANTITY"), `${fmt(load.qty)} ${load.unit}`.trim()],
    [t("GROSS WT (KG)"), fmt(load.gross)],
    [t("TARE WT (KG)"), fmt(load.tare)],
    [t("NET WT (KG)"), fmt(load.net)],
    [t("STATUS"), load.status],
    [t("RESPONSIBLE"), val(load.responsible)],
    [t("REMARKS"), val(load.remarks)],
  ];
}

function saleFields(sale: SaleSummary, t: Translate): Array<[string, string]> {
  return [
    ["SALES ORDER NO.", sale.saleNo], ["SALE DATE", sale.date], ["CUSTOMER", sale.customer],
    ["GOODS NAME", sale.goodsName], ["QTY", fmt(sale.qty)], ["UNIT", val(sale.unit)],
    ["NET WT (KG)", fmt(sale.net)], ["AMOUNT", fmt(sale.amount)], ["CURRENCY", sale.currency],
    ["STATUS", sale.status], ["PAYMENT STATUS", sale.paymentStatus],
  ].map(([label, value]) => [t(label), value]);
}

function BillContent({ detail, t }: { detail: BillDetail; t: Translate }) {
  const billParams = { kind: "bill", type: detail.billType, id: detail.id };
  const loadHref = (row: LaneSummary) => detailHref({
    kind: "loading", id: row.id,
    ...(row.entryType === "local" && row.entryBillId ? { type: "local", billId: row.entryBillId } : {}),
  });
  const saleRows = detail.sales ?? [];
  const empty = t("NO ENTRIES FOUND");
  const balanceRows = detail.quantityGroups?.length
    ? detail.quantityGroups
    : [{ unit: "", original: null, loaded: null, transferred: null, sold: null, remaining: null, shortage: 0 }];
  const remaining = balanceRows.map((group) => group.unit ? `${fmt(group.remaining)} ${group.unit}` : fmt(group.remaining)).join(" / ");
  const flow = [
    ["PURCHASE", "bill-details", detail.purchaseNo, "border-blue-200 bg-blue-50 text-blue-950"],
    ["LOADING", "loading", detail.loads.length, "border-amber-200 bg-amber-50 text-amber-950"],
    ["TRANSFER", "transfers", detail.transfers.length, "border-violet-200 bg-violet-50 text-violet-950"],
    ["SALES", "sales", saleRows.length, "border-rose-200 bg-rose-50 text-rose-950"],
    ["REMAINING BALANCE", "remaining", remaining, "border-emerald-200 bg-emerald-50 text-emerald-950"],
  ] as const;

  return (
    <>
      <h1 className="break-words text-lg font-black text-black">{t("BILL DETAILS")} · <bdi>{detail.purchaseNo}</bdi></h1>
      <nav aria-label={t("BILL DETAILS")} className="no-print">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {flow.map(([label, id, value, color], index) => (
            <li key={id} className={index === flow.length - 1 ? "col-span-2 sm:col-span-1" : "min-w-0"}>
              <a href={`#${id}`} className={`flex min-h-11 h-full items-center gap-2 rounded-lg border p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 ${color}`}>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/90 text-[11px] font-black tabular-nums" aria-hidden="true">{index + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[10px] font-black uppercase leading-tight">{t(label)}</span>
                  <bdi className="block break-words text-[11px] font-semibold tabular-nums">{value}</bdi>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Section id="bill-details" title={t("BILL DETAILS")}>
        <Fields items={[
          [t("PURCHASE NO."), detail.purchaseNo],
          [t("PURCHASE DATE"), detail.purchaseDate],
          [t("PURCHASE TYPE"), detail.billType === "booking" ? t("PURCHASE BOOKING") : t("LOCAL PURCHASE")],
          [t("MANUAL BILL NO"), detail.manualNo],
          [t("SUPPLIER"), detail.supplier],
          [t("SALES ACCOUNT"), detail.salesAccount],
          [t("COUNTRY"), detail.country],
          [t("BRANCH"), detail.branch],
          [t("PURCHASE CURRENCY"), detail.currency],
          [t("EXCHANGE RATE"), fmt(detail.exchangeRate)],
          [t("FINAL AMOUNT"), fmt(detail.totalAmount)],
          [t("PAYMENT TYPE"), detail.paymentType],
          [t("STATUS"), detail.status],
          [t("PAYMENT STATUS"), detail.paymentStatus],
        ]} />
      </Section>

      <Section title={t("GOODS NAME")}>
        <Grid
          empty={empty}
          head={[t("GOODS NAME"), t("QTY"), t("UNIT"), t("GROSS WT (KG)"), t("NET WT (KG)"), t("FINAL AMOUNT"), t("PURCHASE CURRENCY")]}
          rows={detail.goods.map((g) => [g.goodsName, fmt(g.qty), val(g.unit), fmt(g.gross), fmt(g.net), fmt(g.totalAmount), g.currency])}
        />
      </Section>

      <Section id="loading" title={t("LOADING & STOCK TRANSFER ENTRIES")} count={detail.loads.length}>
        <Grid
          actions
          empty={empty}
          head={[t("ENTRY NO."), t("LOADING DATE"), t("GOODS NAME"), t("LOADED QUANTITY"), t("UNIT"), t("GROSS WT (KG)"), t("NET WT (KG)"), t("CONTAINER NUMBER"), t("TRUCK NUMBER"), t("DRIVER"), t("BL NUMBER"), t("LOADING COUNTRY"), t("RECEIVING COUNTRY"), t("STATUS"), t("DESTINATION"), t("ACTIONS")]}
          rows={detail.loads.map((l) => [
            l.loadingNo, l.loadingDate, l.goodsName, fmt(l.qty), val(l.unit), fmt(l.gross), fmt(l.net), l.container, l.truck, l.driver,
            l.bl, l.loadingPort, l.receivingPort, l.status, l.disposition, l.linkable === false ? "—" : <RowActions href={loadHref(l)} t={t} />,
          ])}
        />
        {detail.loads.length > 0 && (
          <div className="mt-3" data-testid="wr-vehicle-details">
            <h3 className="mb-2 text-[11px] font-black uppercase text-teal-900">{t("TRUCK / CONTAINER DETAILS")}</h3>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {detail.loads.map((l) => {
                const identifier = [l.truck, l.container].find((value) => value && value !== "—");
                return (
                  <article key={l.id} className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/40 p-2.5" data-testid="wr-vehicle-card">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <bdi className="break-words font-mono text-[12px] font-black text-amber-900">{l.loadingNo}</bdi>
                      {identifier && <bdi className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-900">{identifier}</bdi>}
                    </div>
                    <Fields items={vehicleFields(l, t)} />
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </Section>

      <Section id="transfers" title={t("TRANSFER HISTORY")} count={detail.transfers.length}>
        <Grid
          actions
          empty={empty}
          head={[t("TRANSFER NO."), t("TRANSFER DATE"), t("DESTINATION"), t("WAREHOUSE"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("BROUGHT IN BY"), t("TRUCK NUMBER"), t("CONTAINER NUMBER"), t("DRIVER"), t("STATUS"), t("REFERENCE"), t("ACTIONS")]}
          rows={detail.transfers.map((x) => [
            x.transferNo, x.date, x.destination, x.warehouse, x.goodsName, fmt(x.qty), val(x.unit),
            val(x.loadingNo), val(x.truck), val(x.container), val(x.driver), x.status, x.reference,
            <RowActions href={detailHref({ kind: x.entryKind ?? "transfer", id: x.id })} t={t} />,
          ])}
        />
      </Section>

      <Section id="sales" title={t("SALES ENTRIES")} count={saleRows.length}>
        <Grid
          actions
          empty={empty}
          head={[t("SALES ORDER NO."), t("SALE DATE"), t("CUSTOMER"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("NET WT (KG)"), t("AMOUNT"), t("CURRENCY"), t("STATUS"), t("PAYMENT STATUS"), t("ACTIONS")]}
          rows={saleRows.map((x) => [
            ...saleFields(x, t).map(([, value]) => value),
            <RowActions href={detailHref({ ...billParams, sale: x.id })} t={t} />,
          ])}
        />
      </Section>

      <Section id="remaining" title={t("REMAINING BALANCE")}>
        <div className="space-y-2">
          {balanceRows.map((balance) => (
            <div key={balance.unit} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
              {balance.unit && <bdi className="mb-2 inline-block rounded border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-black text-emerald-900">{balance.unit}</bdi>}
              <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
                {([
                  ["ORIGINAL QUANTITY", balance.original, "border-slate-200 bg-white text-slate-800"],
                  ["LOADED QUANTITY", balance.loaded, "border-amber-200 bg-amber-50 text-amber-950"],
                  ["TRANSFERRED QUANTITY", balance.transferred, "border-violet-200 bg-violet-50 text-violet-950"],
                  ["SOLD QUANTITY", balance.sold, "border-rose-200 bg-rose-50 text-rose-950"],
                  ["REMAINING BALANCE", balance.remaining, "col-span-2 border-emerald-200 bg-emerald-100/40 text-emerald-950 md:col-span-1"],
                ] as const).map(([label, quantity, color]) => (
                  <div key={label} className={`min-w-0 rounded-md border px-2 py-1.5 ${color}`}>
                    <dt className="text-[10px] font-bold uppercase">{t(label)}</dt>
                    <dd className="text-sm font-black tabular-nums"><bdi>{fmt(quantity)}</bdi></dd>
                  </div>
                ))}
              </dl>
              {(balance.shortage ?? 0) > 0 && (
                <p className="mt-2 text-xs font-bold text-amber-950">
                  {t("SHORTAGE / DAMAGE")}: <bdi>{fmt(balance.shortage ?? null)} {balance.unit}</bdi>
                </p>
              )}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

function ViewInner() {
  const lang = useActiveLanguage();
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
  const requestKey = JSON.stringify([kind, type, id, billId, lang]);
  const [result, setResult] = useState<{ key: string; detail: Detail } | null>(null);
  const detail = result?.key === requestKey ? result.detail : null;
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [orientation, setOrientation] = useState<PrintOrientation>("portrait");
  const [preview, setPreview] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isBill = detail?.kind === "bill" && !saleId;
  const sale = detail?.kind === "bill" && saleId ? (detail.sales ?? []).find((row) => row.id === saleId) : null;
  const canPrint = !loading && Boolean(isBill || sale);
  const printAs = (o: PrintOrientation) => {
    setOrientation(o);
    // let React paint the chosen orientation before the browser print dialog snapshots the page
    window.setTimeout(() => window.print(), 200);
  };
  // A bill prints its own A4 sheet (portaled to <body>, so nothing else takes page space); other views print the page.
  const billPrintCss = `
${WAREHOUSE_PRINT_CSS}
#wbp-print-root { display: none; }
@media print {
  @page { size: A4 ${orientation}; margin: 8mm; }
  html, body { background: #fff !important; }
  body > *:not(#wbp-print-root) { display: none !important; }
  #wbp-print-root { display: block !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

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
        if (!cancelled) setResult({ key: requestKey, detail: body.data.detail });
      })
      .catch((e) => {
        if (!cancelled) {
          setResult(null);
          setError(String(e?.message || "load failed"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, type, id, billId, lang, requestKey]);

  useEffect(() => {
    if (loading || !mounted || !isBill || !autoPrint || detail?.id !== id) return;
    const key = `${id}:${autoPrint}`;
    if (printed.current === key) return;
    const timer = window.setTimeout(() => {
      printed.current = key;
      window.print();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [autoPrint, detail?.id, id, isBill, loading, mounted]);

  // Content arrives after the page's first anchor scroll. Retry against the rendered section.
  useEffect(() => {
    if (!isBill || loading || detail?.id !== id) return;
    const hash = window.location.hash.slice(1);
    if (["bill-details", "loading", "transfers", "sales", "remaining"].includes(hash)) {
      document.getElementById(hash)?.scrollIntoView?.({ block: "start" });
    }
  }, [detail?.id, id, isBill, loading]);

  useEffect(() => {
    if (loading || !mounted || !autoPrint || !detail || detail.id !== id || !sale) return;
    const key = `${id}:${saleId}:${autoPrint}`;
    if (printed.current === key) return;
    const timer = window.setTimeout(() => {
      printed.current = key;
      window.print();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [autoPrint, detail, id, loading, mounted, sale, saleId]);

  if (!loading && detail && detail.kind !== "bill") {
    return <WarehouseEntryView detail={detail} t={t} direction={isRtl ? "rtl" : "ltr"} autoPrint={autoPrint} />;
  }

  const back = () => {
    if (saleId && detail?.kind === "bill") {
      router.push(detailHref({ kind: "bill", type: detail.billType, id: detail.id }) + "#sales");
    } else {
      router.push("/dashboard/stock/warehouse-register");
    }
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full min-w-0 space-y-3 p-3 md:p-4">
      <style dangerouslySetInnerHTML={{ __html: isBill ? billPrintCss : PRINT_CSS }} />
      <header className="no-print flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={back} className="h-8 rounded-md border border-slate-300 bg-white px-3 text-[11px] font-semibold">
          <span aria-hidden="true">{isRtl ? "→" : "←"}</span> {saleId ? t("BILL DETAILS") : t("WAREHOUSE STOCK REGISTER")}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {isBill ? (
            <>
              <button type="button" data-testid="wbp-preview" onClick={() => setPreview((v) => !v)} className={`h-8 rounded-md border px-3 text-[11px] font-bold ${preview ? "border-teal-800 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-700"}`}>{t("PRINT PREVIEW")}</button>
              <button type="button" data-testid="wbp-print-portrait" onClick={() => printAs("portrait")} className="h-8 rounded-md bg-teal-800 px-3 text-[11px] font-bold text-white">{t("PRINT PORTRAIT")}</button>
              <button type="button" data-testid="wbp-print-landscape" onClick={() => printAs("landscape")} className="h-8 rounded-md bg-teal-700 px-3 text-[11px] font-bold text-white">{t("PRINT LANDSCAPE")}</button>
              <button type="button" onClick={() => printAs(orientation)} className="h-8 rounded-md border border-teal-800 px-3 text-[11px] font-bold text-teal-800">{t("PDF")}</button>
            </>
          ) : canPrint && (
            <>
              <button type="button" onClick={() => window.print()} className="h-8 rounded-md bg-teal-800 px-3 text-[11px] font-bold text-white">{t("PRINT")}</button>
              <button type="button" onClick={() => window.print()} className="h-8 rounded-md border border-teal-800 px-3 text-[11px] font-bold text-teal-800">{t("PDF")}</button>
            </>
          )}
          <button type="button" onClick={back} className="h-8 rounded-md border border-slate-300 bg-white px-3 text-[11px] font-semibold">{t("CLOSE")}</button>
        </div>
      </header>

      {loading && <p className="text-[12px] text-slate-500">{t("LOADING")}</p>}
      {!loading && error && (
        <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-[12px] text-rose-800">{error}</div>
      )}

      {!loading && detail?.kind === "bill" && isBill && preview && (
        <div className="no-print overflow-x-auto rounded-lg border border-slate-300 bg-slate-200 p-3" data-testid="wbp-preview-frame">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold">
            <button type="button" onClick={() => setOrientation("portrait")} className={`h-7 rounded px-2 ${orientation === "portrait" ? "bg-teal-800 text-white" : "bg-white"}`}>{t("PORTRAIT")}</button>
            <button type="button" onClick={() => setOrientation("landscape")} className={`h-7 rounded px-2 ${orientation === "landscape" ? "bg-teal-800 text-white" : "bg-white"}`}>{t("LANDSCAPE")}</button>
          </div>
          <div className="mx-auto w-fit bg-white p-[8mm] shadow-lg">
            <WarehouseBillPrintSheet detail={detail} orientation={orientation} t={t} />
          </div>
        </div>
      )}

      {mounted && detail?.kind === "bill" && isBill
        ? createPortal(
            <div id="wbp-print-root" dir={isRtl ? "rtl" : "ltr"}>
              <WarehouseBillPrintSheet detail={detail} orientation={orientation} t={t} />
            </div>,
            document.body
          )
        : null}

      {!loading && detail && (
        <div id="register-print-area" className="space-y-3">
          {detail.kind === "bill" && isBill && <BillContent detail={detail} t={t} />}

          {sale && detail.kind === "bill" && (
            <section>
              <h1 className="mb-3 text-lg font-black text-black">{t("SALES ENTRIES")} · <bdi>{sale.saleNo}</bdi></h1>
              <Section title={t("ENTRY DETAILS")}>
                <Fields items={[[t("ORIGINAL BILL"), detail.purchaseNo], ...saleFields(sale, t)]} />
              </Section>
            </section>
          )}

          {saleId && !sale && (
            <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">{t("NO RECORDS FOUND")}</p>
          )}

          <footer className="text-[10px] text-slate-500">{t("STOCK ENTERS THIS REGISTER ONLY THROUGH A CONFIRMED WAREHOUSE TRANSFER.")}</footer>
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
