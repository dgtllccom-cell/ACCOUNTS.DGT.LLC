"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { WAREHOUSE_PRINT_CSS, WarehouseBillPrintSheet, type PrintOrientation } from "@/features/stock/components/warehouse-bill-print-sheet";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { BillDetail, LoadDetail, TransferDetail } from "@/lib/stock/register-detail";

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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <h2 className="bg-teal-800 px-3 py-1.5 text-[11px] font-black uppercase text-white">{title}</h2>
      <div className="p-3">{children}</div>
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

function Grid({ head, rows }: { head: string[]; rows: Array<Array<string>> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-[11px]">
        <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-700">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-2 py-1 text-start">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-2 py-3 text-center text-slate-500">—</td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {r.map((c, j) => (
                <td key={j} className="px-2 py-1 text-black">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ViewInner() {
  const lang = useActiveLanguage();
  const t = (label: string) => translateHeader(lang, label);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const router = useRouter();
  const sp = useSearchParams();
  const kind = sp.get("kind") ?? "";
  const type = sp.get("type") ?? "";
  const id = sp.get("id") ?? "";
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [orientation, setOrientation] = useState<PrintOrientation>("portrait");
  const [preview, setPreview] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isBill = detail?.kind === "bill";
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
    setLoading(true);
    setError("");
    fetch(`/api/erp/stock/warehouse-register/detail?${qs.toString()}`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.ok) throw new Error(body?.error?.message || "load failed");
        if (!cancelled) setDetail(body.data.detail);
      })
      .catch((e) => {
        if (!cancelled) {
          setDetail(null);
          setError(String(e?.message || "load failed"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, type, id, lang]);

  const back = () => router.push("/dashboard/stock/warehouse-register");

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 p-3 md:p-4">
      <style dangerouslySetInnerHTML={{ __html: isBill ? billPrintCss : PRINT_CSS }} />
      <header className="no-print flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={back} className="h-8 rounded-md border border-slate-300 bg-white px-3 text-[11px] font-semibold">
          ← {t("WAREHOUSE STOCK REGISTER")}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {isBill ? (
            <>
              <button type="button" data-testid="wbp-preview" onClick={() => setPreview((v) => !v)} className={`h-8 rounded-md border px-3 text-[11px] font-bold ${preview ? "border-teal-800 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-700"}`}>{t("PRINT PREVIEW")}</button>
              <button type="button" data-testid="wbp-print-portrait" onClick={() => printAs("portrait")} className="h-8 rounded-md bg-teal-800 px-3 text-[11px] font-bold text-white">{t("PRINT PORTRAIT")}</button>
              <button type="button" data-testid="wbp-print-landscape" onClick={() => printAs("landscape")} className="h-8 rounded-md bg-teal-700 px-3 text-[11px] font-bold text-white">{t("PRINT LANDSCAPE")}</button>
              <button type="button" onClick={() => printAs(orientation)} className="h-8 rounded-md border border-teal-800 px-3 text-[11px] font-bold text-teal-800">{t("PDF")}</button>
            </>
          ) : (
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

      {!loading && detail && detail.kind === "bill" && preview && (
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

      {mounted && detail && detail.kind === "bill"
        ? createPortal(
            <div id="wbp-print-root" dir={isRtl ? "rtl" : "ltr"}>
              <WarehouseBillPrintSheet detail={detail} orientation={orientation} t={t} />
            </div>,
            document.body
          )
        : null}

      {!loading && detail && (
        <div id="register-print-area" className="space-y-3">
          {detail.kind === "bill" && (
            <>
              <h1 className="text-lg font-black text-black">
                {t("BILL DETAILS")} — {detail.purchaseNo}
              </h1>
              <Section title={t("BILL DETAILS")}>
                <Fields
                  items={[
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
                  ]}
                />
              </Section>
              <Section title={t("GOODS NAME")}>
                <Grid
                  head={[t("GOODS NAME"), t("QTY"), t("UNIT"), t("GROSS WT (KG)"), t("NET WT (KG)"), t("FINAL AMOUNT"), t("PURCHASE CURRENCY")]}
                  rows={detail.goods.map((g) => [g.goodsName, fmt(g.qty), g.unit || "—", fmt(g.gross), fmt(g.net), fmt(g.totalAmount), g.currency])}
                />
              </Section>
              <Section title={t("LOADING & STOCK TRANSFER ENTRIES")}>
                <Grid
                  head={[t("ENTRY NO."), t("LOADING DATE"), t("GOODS NAME"), t("LOADED QUANTITY"), t("UNIT"), t("GROSS WT (KG)"), t("NET WT (KG)"), t("CONTAINER NUMBER"), t("TRUCK NUMBER"), t("DRIVER"), t("BL NUMBER"), t("LOADING COUNTRY"), t("RECEIVING COUNTRY"), t("STATUS"), t("DESTINATION")]}
                  rows={detail.loads.map((l) => [l.loadingNo, l.loadingDate, l.goodsName, fmt(l.qty), l.unit || "—", fmt(l.gross), fmt(l.net), l.container, l.truck, l.driver, l.bl, l.loadingPort, l.receivingPort, l.status, l.disposition])}
                />
                {detail.loads.length > 0 && (
                  <div className="mt-3" data-testid="wr-vehicle-details">
                    <h3 className="mb-2 text-[11px] font-black uppercase text-teal-900">{t("TRUCK / CONTAINER DETAILS")}</h3>
                    <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                      {detail.loads.map((l) => {
                        const into = detail.transfers.filter((x) => x.loadingNo === l.loadingNo && x.warehouse && x.warehouse !== "—").map((x) => x.warehouse);
                        return (
                          <div key={l.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5" data-testid="wr-vehicle-card">
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[12px] font-black text-amber-900">{l.loadingNo}</span>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-900">{l.truck !== "—" ? l.truck : l.container}</span>
                            </div>
                            <Fields
                              items={[
                                [t("LOADING DATE"), l.loadingDate],
                                [t("TRUCK NUMBER"), l.truck],
                                [t("CONTAINER NUMBER"), l.container],
                                [t("CONTAINER TYPE"), l.containerType || "—"],
                                [t("BL NUMBER"), l.bl],
                                [t("DRIVER"), l.driver],
                                [t("DRIVER PHONE"), l.driverPhone || "—"],
                                [t("TRANSPORT MODE"), l.transportMode || "—"],
                                [t("FROM"), l.loadingPort],
                                [t("TO"), l.receivingPort],
                                [t("INTO WAREHOUSE"), into.length ? Array.from(new Set(into)).join(", ") : l.warehouse || "—"],
                                [t("CURRENT LOCATION"), l.currentLocation || "—"],
                                [t("LOADED QUANTITY"), `${fmt(l.qty)} ${l.unit}`.trim()],
                                [t("GROSS WT (KG)"), fmt(l.gross)],
                                [t("TARE WT (KG)"), fmt(l.tare ?? null)],
                                [t("NET WT (KG)"), fmt(l.net)],
                                [t("STATUS"), l.status],
                                [t("RESPONSIBLE"), l.responsible || "—"],
                                [t("REMARKS"), l.remarks || "—"],
                              ]}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="no-print mt-2 flex flex-wrap gap-2 text-[11px]">
                  {detail.loads.filter((l) => l.linkable !== false).map((l) => (
                    <Link key={l.id} href={`/dashboard/stock/warehouse-register/view?kind=loading&id=${l.id}`} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-bold text-amber-900">
                      {t("VIEW")} · {l.loadingNo}
                    </Link>
                  ))}
                </div>
              </Section>
              <Section title={t("TRANSFER HISTORY")}>
                <Grid
                  head={[t("TRANSFER NO."), t("TRANSFER DATE"), t("DESTINATION"), t("WAREHOUSE"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("BROUGHT IN BY"), t("TRUCK NUMBER"), t("CONTAINER NUMBER"), t("DRIVER"), t("STATUS"), t("REFERENCE")]}
                  rows={detail.transfers.map((x) => [x.transferNo, x.date, x.destination, x.warehouse, x.goodsName, fmt(x.qty), x.unit || "—", x.loadingNo ?? "—", x.truck ?? "—", x.container ?? "—", x.driver ?? "—", x.status, x.reference])}
                />
                <div className="no-print mt-2 flex flex-wrap gap-2 text-[11px]">
                  {detail.transfers.map((x) => (
                    <Link key={x.id} href={`/dashboard/stock/warehouse-register/view?kind=transfer&id=${x.id}`} className="rounded border border-violet-300 bg-violet-50 px-2 py-1 font-bold text-violet-900">
                      {t("VIEW")} · {x.transferNo}
                    </Link>
                  ))}
                </div>
              </Section>
              <Section title={t("SALES ENTRIES")}>
                <Grid
                  head={[t("SALES ORDER NO."), t("SALE DATE"), t("CUSTOMER"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("NET WT (KG)"), t("AMOUNT"), t("CURRENCY"), t("STATUS"), t("PAYMENT STATUS")]}
                  rows={(detail.sales ?? []).map((x) => [x.saleNo, x.date, x.customer, x.goodsName, fmt(x.qty), x.unit || "—", fmt(x.net), fmt(x.amount), x.currency, x.status, x.paymentStatus])}
                />
                <div className="no-print mt-2 flex flex-wrap gap-2 text-[11px]">
                  {(detail.sales ?? []).map((x) => (
                    <Link key={x.id} href={`/dashboard/sales/sales-order?id=${x.id}`} className="rounded border border-sky-300 bg-sky-50 px-2 py-1 font-bold text-sky-900">
                      {t("VIEW")} · {x.saleNo}
                    </Link>
                  ))}
                </div>
              </Section>
              <Section title={t("REMAINING BALANCE")}>
                <Fields
                  items={[
                    [t("ORIGINAL QUANTITY"), fmt(detail.quantities.original)],
                    [t("LOADED QUANTITY"), fmt(detail.quantities.loaded)],
                    [t("TRANSFERRED QUANTITY"), fmt(detail.quantities.transferred)],
                    [t("SOLD QUANTITY"), fmt(detail.quantities.sold ?? 0)],
                    [t("REMAINING BALANCE"), fmt(detail.quantities.remaining)],
                  ]}
                />
              </Section>
            </>
          )}

          {detail.kind === "loading" && (
            <>
              <h1 className="text-lg font-black text-black">{t("ENTRY DETAILS")} — {detail.loadingNo}</h1>
              <Section title={t("ORIGINAL BILL")}>
                <Fields
                  items={[
                    [t("PURCHASE NO."), detail.purchaseNo],
                    [t("PURCHASE TYPE"), detail.billType === "booking" ? t("PURCHASE BOOKING") : detail.billType === "local" ? t("LOCAL PURCHASE") : "—"],
                    [t("ENTRY NO."), detail.loadingNo],
                    [t("GOODS NAME"), detail.goodsName],
                    [t("LOADED QUANTITY"), `${fmt(detail.qty)} ${detail.unit}`],
                    [t("GROSS WT (KG)"), fmt(detail.gross)],
                    [t("NET WT (KG)"), fmt(detail.net)],
                    [t("TARE WT (KG)"), fmt(detail.tare)],
                    [t("STOCK IN LANE"), fmt(detail.stockInLane)],
                    [t("STATUS"), detail.status],
                  ]}
                />
              </Section>
              <Section title={t("LOADING DATE")}>
                <Fields
                  items={[
                    [t("LOADING DATE"), detail.loadingDate],
                    [t("LOADING COUNTRY"), detail.loadingPort],
                    [t("RECEIVING COUNTRY"), detail.receivingPort],
                    [t("CONTAINER NUMBER"), detail.container],
                    [t("CONTAINER TYPE"), detail.containerType],
                    [t("SEAL NUMBERS"), detail.seal],
                    [t("TRUCK NUMBER"), detail.truck],
                    [t("DRIVER"), detail.driver],
                    [t("BL NUMBER"), detail.bl],
                    [t("TRANSPORT MODE"), detail.transport],
                  ]}
                />
              </Section>
              <Section title={t("DESTINATION")}>
                <Fields
                  items={[
                    [t("DESTINATION"), detail.disposition],
                    [t("TRANSFER DATE"), detail.dispositionAt],
                    [t("REMARKS"), detail.dispositionNote],
                  ]}
                />
              </Section>
              <Section title={t("TRANSFER HISTORY")}>
                <Grid
                  head={[t("TRANSFER DATE"), t("EVENT"), t("FROM"), t("TO"), t("DETAIL"), t("ACTOR")]}
                  rows={detail.history.map((h) => [h.at, h.event, h.from, h.to, h.detail, h.actor])}
                />
              </Section>
            </>
          )}

          {detail.kind === "transfer" && (
            <>
              <h1 className="text-lg font-black text-black">{t("ENTRY DETAILS")} — {detail.transferNo}</h1>
              <Section title={t("ORIGINAL BILL")}>
                <Fields
                  items={[
                    [t("PURCHASE NO."), detail.purchaseNo],
                    [t("PURCHASE TYPE"), detail.billType === "booking" ? t("PURCHASE BOOKING") : detail.billType === "local" ? t("LOCAL PURCHASE") : "—"],
                    [t("TRANSFER NO."), detail.transferNo],
                    [t("TRANSFER DATE"), detail.date],
                    [t("DESTINATION"), detail.destination],
                    [t("WAREHOUSE"), detail.warehouse],
                    [t("GOODS NAME"), detail.goodsName],
                    [t("QTY"), `${fmt(detail.qty)} ${detail.unit}`],
                    [t("STATUS"), detail.status],
                    [t("REFERENCE"), detail.reference],
                    [t("CUSTOMER"), detail.customer],
                    [t("SALES ORDER NO."), detail.salesOrderNo],
                  ]}
                />
              </Section>
              <Section title={t("TRANSFER HISTORY")}>
                <Fields
                  items={[
                    [t("CONFIRMED"), detail.confirmedAt],
                    [t("ISSUED"), detail.issuedAt],
                    [t("REVERSED"), detail.reversedAt],
                    [t("REMARKS"), detail.remarks],
                  ]}
                />
              </Section>
            </>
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
