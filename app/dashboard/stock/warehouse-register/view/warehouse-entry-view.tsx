"use client";

import { printElement } from "@/lib/reports/print-dom-fragment";
import { Warehouse } from "lucide-react";
import { DemoTopBar } from "@/components/design/demo-kit";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { LoadDetail, TransferDetail } from "@/lib/stock/register-detail";

type EntryPointer = {
  kind: "loading" | "transfer" | "goods_transfer";
  id: string;
  type?: "local";
  billId?: string;
  label?: string;
} | {
  kind: "bill";
  type: "local";
  id: string;
  loadingEntry: string;
  label?: string;
};

type EntryDetail = (Omit<LoadDetail, "navigation"> | Omit<TransferDetail, "navigation">) & {
  navigation?: { previous: EntryPointer | null; next: EntryPointer | null } | null;
  signatures?: { preparedBy?: string | null; checkedBy?: string | null; approvedBy?: string | null };
  container?: string | null;
  truck?: string | null;
  driver?: string | null;
  driverPhone?: string | null;
  bl?: string | null;
  warehouse?: string | null;
  sourceWarehouse?: string | null;
  actor?: string | null;
  history?: LoadDetail["history"];
};

type PrintAction = "a4" | "a5" | "pdf";
type Fields = Array<[string, string]>;
const ROOT = "/dashboard/stock/warehouse-register";
const DASH = "—";
const value = (item?: string | number | null) => item === undefined || item === null || item === "" ? DASH : String(item);
const quantity = (item?: number | null) => typeof item === "number" && Number.isFinite(item) ? item.toLocaleString("en-US", { maximumFractionDigits: 3 }) : DASH;
const withUnit = (qty: number | null, unit: string) => [quantity(qty), unit === DASH ? "" : unit].filter(Boolean).join(" ");

const NEW_LABELS = {
  "PRINT A4": ["A4 پرنٹ", "طباعة A4", "چاپ A4", "A4 چاپ"],
  "PRINT A5": ["A5 پرنٹ", "طباعة A5", "چاپ A5", "A5 چاپ"],
  "PREVIOUS ENTRY": ["پچھلا اندراج", "القيد السابق", "ثبت قبلی", "مخکینی ثبت"],
  "NEXT ENTRY": ["اگلا اندراج", "القيد التالي", "ثبت بعدی", "راتلونکی ثبت"],
  "ORIGINAL BILL": ["اصل بل", "الفاتورة الأصلية", "فاکتور اصلی", "اصلي بل"],
  "ENTRY DETAILS": ["اندراج کی تفصیلات", "تفاصيل القيد", "جزئیات ثبت", "د ثبت جزئیات"],
  "TRANSPORT & WAREHOUSE": ["ٹرانسپورٹ اور گودام", "النقل والمستودع", "حمل‌ونقل و انبار", "ترانسپورت او ګودام"],
  "SIGNATURES": ["دستخط", "التوقيعات", "امضاها", "لاسلیکونه"],
  "PREPARED BY": ["تیار کرنے والا", "إعداد", "تهیه‌کننده", "چمتو کوونکی"],
  "CHECKED BY": ["جانچ کرنے والا", "مراجعة", "بررسی‌کننده", "کتونکی"],
  "APPROVED BY": ["منظور کرنے والا", "اعتماد", "تأییدکننده", "تاییدوونکی"],
  "SOURCE WAREHOUSE": ["روانگی کا گودام", "المستودع المصدر", "انبار مبدأ", "د لېږد ګودام"],
  "DRIVER PHONE": ["ڈرائیور کا فون", "هاتف السائق", "تلفن راننده", "د موټرچلوونکي ټیلیفون"],
  "PDF DOWNLOAD FAILED. USE PRINT PREVIEW TO SAVE AS PDF.": [
    "پی ڈی ایف ڈاؤن لوڈ نہیں ہوئی۔ پرنٹ پیش منظر سے پی ڈی ایف محفوظ کریں۔",
    "تعذّر تنزيل PDF. استخدم معاينة الطباعة للحفظ بصيغة PDF.",
    "دانلود PDF انجام نشد. از پیش‌نمایش چاپ برای ذخیره PDF استفاده کنید.",
    "PDF ښکته نه شو. د PDF خوندي کولو لپاره د چاپ مخکتنه وکاروئ.",
  ],
} as const;

const SHEET_CSS = `
.ws-entry-sheet{background:#fff;color:#0f172a;box-sizing:border-box;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.ws-entry-sheet p,.ws-entry-sheet h1,.ws-entry-sheet h2,.ws-entry-sheet dl,.ws-entry-sheet dd{margin:0}
.ws-entry-sheet header{padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;margin-bottom:10px}
.ws-entry-sheet header h1{font-size:20px;line-height:1.25;font-weight:800;margin-top:3px}
.ws-entry-sheet section{margin-bottom:10px;border:1px solid #cbd5e1;border-radius:8px}
.ws-entry-sheet section h2{padding:5px 10px;background:#115e59;color:#fff;border-radius:7px 7px 0 0;font-size:11px;font-weight:800;break-after:avoid}
.ws-entry-sheet .ws-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:8px 12px;padding:9px 11px}
.ws-entry-sheet .ws-fields>div,.ws-entry-sheet tr{break-inside:avoid}
.ws-entry-sheet dt{font-size:10px;font-weight:700;color:#475569}
.ws-entry-sheet dd{font-weight:600}
.ws-entry-sheet .ws-bill-link{display:inline-flex;margin:0 11px 9px;color:#0f766e;font-weight:700;text-decoration:underline}
.ws-entry-sheet table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:11px}
.ws-entry-sheet thead{display:table-header-group;background:#f1f5f9;color:#334155}
.ws-entry-sheet th,.ws-entry-sheet td{padding:5px 6px;text-align:start;vertical-align:top;border-bottom:1px solid #e2e8f0}
.ws-entry-sheet .ws-history-wrap{width:100%;overflow:visible}
.ws-entry-sheet .ws-signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:10px;break-inside:avoid}
.ws-entry-sheet .ws-signatures>div{display:flex;min-width:0;min-height:34px;flex-direction:column;justify-content:end;text-align:center}
.ws-entry-sheet .ws-signatures span{border-top:1px solid #94a3b8;margin-top:3px;padding-top:3px;font-size:10px;font-weight:700}
@media screen and (max-width: 520px) {
  .ws-entry-sheet .ws-history-wrap{overflow-x:auto}
  .ws-entry-sheet .ws-history-wrap table{min-width:440px}
}
.ws-entry-document-root{display:none}
@media print{
 html:has(>body>.ws-entry-document-root),body:has(>.ws-entry-document-root){overflow:visible!important;background:white!important;height:auto!important}
 body:has(>.ws-entry-document-root)>:not(.ws-entry-document-root){display:none!important}
 .ws-entry-document-root{display:block!important;margin:0!important;padding:0!important}
 .ws-entry-document-root .ws-entry-sheet{width:100%;color:#0f172a;font-size:10px;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .ws-entry-document-root .ws-entry-sheet header h1{font-size:15px}
 .ws-entry-document-root .ws-entry-sheet .ws-fields{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px 8px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet .ws-fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 6px;padding:5px 7px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet header,.ws-entry-document-root[data-paper="a5"] .ws-entry-sheet section{margin-bottom:5px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet header{padding:6px 8px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet h2{font-size:10px;padding:3px 7px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet .ws-signatures{padding:6px}
 .ws-entry-document-root[data-paper="a5"] .ws-entry-sheet .ws-signatures>div{min-height:25px}
 .ws-entry-document-root .ws-entry-sheet th,.ws-entry-document-root .ws-entry-sheet td{padding:4px 3px;font-size:8px}
}
.ws-entry-pdf{width:718px;padding:0;font-size:11px;color:#0f172a}
.ws-entry-pdf .ws-fields{grid-template-columns:repeat(3,minmax(0,1fr))}
.ws-entry-pdf table{min-width:0!important}
`;

const entryHref = (pointer: EntryPointer) => {
  const search = new URLSearchParams({ kind: pointer.kind, id: pointer.id });
  if (pointer.type) search.set("type", pointer.type);
  if (pointer.kind === "bill") search.set("loadingEntry", pointer.loadingEntry);
  else if (pointer.billId) search.set("billId", pointer.billId);
  return `${ROOT}/view?${search}`;
};

function Section({ label, children }: { label: string; children: ReactNode }) {
  return <section><h2>{label}</h2>{children}</section>;
}

function FieldList({ fields }: { fields: Fields }) {
  return <dl className="ws-fields">{fields.map(([label, entry]) => (
    <div key={label}><dt>{label}</dt><dd dir="auto">{entry}</dd></div>
  ))}</dl>;
}

function EntrySheet({ detail, t, direction, allowLinks = false }: {
  detail: EntryDetail;
  t: (label: string) => string;
  direction: "ltr" | "rtl";
  allowLinks?: boolean;
}) {
  const isLoad = detail.kind === "loading";
  const number = isLoad ? detail.loadingNo : detail.transferNo;
  const billType = detail.billType === "booking" ? t("PURCHASE BOOKING") : detail.billType === "local" ? t("LOCAL PURCHASE") : DASH;
  const linkedBill = detail.billId && detail.billType ? `${ROOT}/view?${new URLSearchParams({ kind: "bill", id: detail.billId, type: detail.billType })}` : null;
  const fields: Fields = isLoad ? [
    [t("ENTRY NO."), value(number)], [t("LOADING DATE"), value(detail.loadingDate)],
    [t("GOODS NAME"), value(detail.goodsName)], [t("LOADED QUANTITY"), withUnit(detail.qty, detail.unit)],
    [t("GROSS WT (KG)"), quantity(detail.gross)], [t("NET WT (KG)"), quantity(detail.net)],
    [t("TARE WT (KG)"), quantity(detail.tare)], [t("STOCK IN LANE"), quantity(detail.stockInLane)],
    [t("STATUS"), value(detail.status)],
  ] : [
    [t("TRANSFER NO."), value(number)], [t("TRANSFER DATE"), value(detail.date)],
    [t("DESTINATION"), value(detail.destination)], [t("GOODS NAME"), value(detail.goodsName)],
    [t("QTY"), withUnit(detail.qty, detail.unit)], [t("STATUS"), value(detail.status)],
    [t("REFERENCE"), value(detail.reference)], [t("CUSTOMER"), value(detail.customer)],
    [t("SALES ORDER NO."), value(detail.salesOrderNo)],
  ];
  const transport: Fields = [
    [t("TRUCK NUMBER"), value(detail.truck)], [t("CONTAINER NUMBER"), value(detail.container)],
    ...(isLoad ? [[t("CONTAINER TYPE"), value(detail.containerType)], [t("SEAL NUMBERS"), value(detail.seal)]] as Fields : []),
    [t("DRIVER"), value(detail.driver)], [t("DRIVER PHONE"), value(detail.driverPhone)], [t("BL NUMBER"), value(detail.bl)],
    [t("WAREHOUSE"), value(detail.warehouse)], [t("SOURCE WAREHOUSE"), value(detail.sourceWarehouse)],
    ...(isLoad ? [
      [t("LOADING COUNTRY"), value(detail.loadingPort)], [t("RECEIVING COUNTRY"), value(detail.receivingPort)], [t("TRANSPORT MODE"), value(detail.transport)],
    ] as Fields : []),
  ];
  if (detail.actor && detail.actor !== DASH) fields.push([t("ACTOR"), value(detail.actor)]);
  const history = detail.history ?? [];
  return (
    <article className="ws-entry-sheet" dir={direction}>
      <header>
        <p>{t("WAREHOUSE STOCK REGISTER")}</p>
        <h1>{t("ENTRY DETAILS")} · <bdi>{value(number)}</bdi></h1>
      </header>
      <Section label={t("ENTRY DETAILS")}><FieldList fields={fields} /></Section>
      <Section label={t("TRANSPORT & WAREHOUSE")}><FieldList fields={transport} /></Section>
      <Section label={t("ORIGINAL BILL")}>
        <FieldList fields={[[t("PURCHASE NO."), value(detail.purchaseNo)], [t("PURCHASE TYPE"), billType]]} />
        {allowLinks && linkedBill && <Link className="ws-bill-link" href={linkedBill}>{t("VIEW")} · <bdi>{value(detail.purchaseNo)}</bdi></Link>}
      </Section>
      {isLoad && (
        <Section label={t("DESTINATION")}>
          <FieldList fields={[[t("DESTINATION"), value(detail.disposition)], [t("TRANSFER DATE"), value(detail.dispositionAt)], [t("REMARKS"), value(detail.dispositionNote)]]} />
        </Section>
      )}
      <Section label={t("TRANSFER HISTORY")}>
        {!isLoad && <FieldList fields={[[t("CONFIRMED"), value(detail.confirmedAt)], [t("ISSUED"), value(detail.issuedAt)], [t("REVERSED"), value(detail.reversedAt)], [t("REMARKS"), value(detail.remarks)]]} />}
        {(isLoad || history.length > 0) && (
          <div className="ws-history-wrap">
            <table>
              <thead><tr>{["TRANSFER DATE", "EVENT", "FROM", "TO", "DETAIL", "ACTOR"].map((label) => <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
              <tbody>{history.length ? history.map((record, index) => (
                <tr key={`${record.at}:${index}`}>{[record.at, record.event, record.from, record.to, record.detail, record.actor].map((entry, column) => <td key={column} dir="auto">{value(entry)}</td>)}</tr>
              )) : <tr><td colSpan={6}>{DASH}</td></tr>}</tbody>
            </table>
          </div>
        )}
      </Section>
      <Section label={t("SIGNATURES")}>
        <div className="ws-signatures">{([
          ["PREPARED BY", detail.signatures?.preparedBy], ["CHECKED BY", detail.signatures?.checkedBy], ["APPROVED BY", detail.signatures?.approvedBy],
        ] as const).map(([label, name]) => <div key={label}>{name && name !== DASH && <bdi>{name}</bdi>}<span>{t(label)}</span></div>)}</div>
      </Section>
      <footer>{t("STOCK ENTERS THIS REGISTER ONLY THROUGH A CONFIRMED WAREHOUSE TRANSFER.")}</footer>
    </article>
  );
}

const buttonClass = "inline-flex min-h-11 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:border-teal-700 focus-visible:outline focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";

export function WarehouseEntryView({ detail, t, direction, autoPrint }: {
  detail: EntryDetail;
  t: (label: string) => string;
  direction: "ltr" | "rtl";
  autoPrint?: string | null;
}) {
  const language = useActiveLanguage();
  const translationIndex = (["ur", "ar", "fa", "ps"] as const).findIndex((lang) => lang === language);
  const label = (key: string) => NEW_LABELS[key as keyof typeof NEW_LABELS]?.[translationIndex] ?? t(key);
  const [mounted, setMounted] = useState(false);
  const [preview, setPreview] = useState(false);
  const [paper, setPaper] = useState<"a4" | "a5">("a4");
  const [printing, setPrinting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(false);
  const entrySheetRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDialogElement>(null);
  const autoDone = useRef<string>("");
  const actionLock = useRef(false);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    const dialog = previewRef.current;
    if (preview && dialog && !dialog.open) dialog.showModal();
    if (!preview && dialog?.open) dialog.close();
  }, [preview]);

  useEffect(() => {
    if (!printing) return;
    // The requested @page rule must be committed before opening native print.
    const frame = requestAnimationFrame(() => {
      try { window.print(); } finally { setPrinting(false); }
    });
    return () => cancelAnimationFrame(frame);
  }, [printing, paper]);

  async function downloadPdf() {
    if (actionLock.current) return;
    actionLock.current = true;
    setError(false);
    setDownloading(true);
    try {
      const original = entrySheetRef.current?.querySelector(".ws-entry-sheet");
      if (!original) throw new Error("Missing entry sheet");
      const filename = (detail.kind === "loading" ? detail.loadingNo : detail.transferNo).replace(/[^\p{L}\p{N}_.-]+/gu, "-") || "warehouse-entry";
      await document.fonts?.ready;
      const { default: html2pdf } = await import("html2pdf.js");
      const documentCopy = original.cloneNode(true) as HTMLElement;
      documentCopy.classList.add("ws-entry-pdf");
      // The library supports CSS page-break options, but its declaration omits them.
      type PdfOptions = Parameters<InstanceType<typeof html2pdf.Worker>["set"]>[0];
      const options: PdfOptions & { pagebreak: { mode: string[]; avoid: string[] } } = {
        filename: `${filename}.pdf`,
        margin: [10, 10, 10, 10],
        image: { type: "jpeg", quality: 0.96 },
        html2canvas: { scale: 2, width: 718, windowWidth: 794, backgroundColor: "#ffffff", logging: false },
        pagebreak: { mode: ["css", "legacy"], avoid: [".ws-fields>div", ".ws-signatures", "tr"] },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      };
      await html2pdf().set(options).from(documentCopy).save();
    } catch {
      setError(true);
    } finally {
      actionLock.current = false;
      setDownloading(false);
    }
  }

  function runPrint(action: PrintAction) {
    if (action === "pdf") { void downloadPdf(); return; }
    if (action === "a4") {
      // the shared window: print, PDF, Excel and Word; A5 keeps its own paper
      setPreview(false);
      printElement(entrySheetRef.current?.querySelector<HTMLElement>(".ws-entry-sheet") ?? null, `${label("ENTRY DETAILS")} — ${detail.kind === "loading" ? detail.loadingNo : detail.transferNo}`, { dir: direction, css: `${SHEET_CSS}.ws-entry-sheet{font-size:11px}.ws-entry-sheet .ws-fields{grid-template-columns:repeat(3,minmax(0,1fr))}` });
      return;
    }
    setPaper(action);
    setPrinting(true);
  }

  useEffect(() => {
    const normalized = autoPrint === "1" ? "a4" : autoPrint?.toLowerCase();
    if (!mounted || (normalized !== "a4" && normalized !== "a5" && normalized !== "pdf")) return;
    const key = `${detail.kind}:${detail.id}:${normalized}`;
    if (autoDone.current === key) return;
    autoDone.current = key;
    const next = new URL(window.location.href);
    next.searchParams.delete("print");
    window.history.replaceState(window.history.state, "", next.href);
    runPrint(normalized);
    // Automatic entry-row print runs once per actual entry/action after the portal mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, autoPrint, detail.kind, detail.id]);

  const controls = (
    <>
      <button type="button" className={buttonClass} disabled={printing || downloading} onClick={() => runPrint("a4")}>{label("PRINT A4")}</button>
      <button type="button" className={buttonClass} disabled={printing || downloading} onClick={() => runPrint("a5")}>{label("PRINT A5")}</button>
      <button type="button" className={buttonClass} disabled={printing || downloading} aria-busy={downloading} onClick={() => runPrint("pdf")}>{label("PDF")}{downloading ? " …" : ""}</button>
    </>
  );
  const orientedArrow = (forward: boolean) => forward !== (direction === "rtl") ? "→" : "←";
  const navLink = (pointer: EntryPointer | null | undefined, forward: boolean) => {
    const navLabel = label(forward ? "NEXT ENTRY" : "PREVIOUS ENTRY");
    return pointer ? <Link className={buttonClass} href={entryHref(pointer)}><span aria-hidden>{orientedArrow(forward)}</span>{navLabel}{pointer.label && <bdi>· {pointer.label}</bdi>}</Link>
      : <button type="button" disabled className={buttonClass}>{navLabel}</button>;
  };

  return (
    <main className="mx-auto max-w-5xl space-y-3 p-3 sm:p-4" dir={direction}>
      <style>{SHEET_CSS}</style>
      <DemoTopBar icon={<Warehouse />} title={label("ENTRY DETAILS")} chips={[label("WAREHOUSE STOCK REGISTER")]}>
        <Link href={ROOT} className={buttonClass}>{label("CLOSE")}</Link>
        <button type="button" className={buttonClass} onClick={() => { setPaper("a4"); setPreview(true); }}>{label("PRINT PREVIEW")}</button>
        {controls}
      </DemoTopBar>
      {error && <p role="alert" className="text-sm text-red-700">{label("PDF DOWNLOAD FAILED. USE PRINT PREVIEW TO SAVE AS PDF.")}</p>}
      <EntrySheet detail={detail} t={label} direction={direction} allowLinks />
      <nav aria-label={label("ENTRY DETAILS")} className="flex flex-wrap justify-between gap-2">
        {navLink(detail.navigation?.previous, false)}
        {navLink(detail.navigation?.next, true)}
      </nav>
      <dialog ref={previewRef} onCancel={() => setPreview(false)} className="m-auto max-h-[92dvh] w-[min(96vw,820px)] max-w-none rounded-lg bg-slate-100 p-3 backdrop:bg-black/50" aria-label={label("PRINT PREVIEW")}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="me-auto p-1 text-sm font-bold">{label("PRINT PREVIEW")}</span>
          {controls}
          <button type="button" className={buttonClass} onClick={() => setPreview(false)}>{label("CLOSE")}</button>
        </div>
        {error && <p role="alert" className="mb-2 text-sm text-red-700">{label("PDF DOWNLOAD FAILED. USE PRINT PREVIEW TO SAVE AS PDF.")}</p>}
        {preview && <div className="mx-auto bg-white p-3 shadow-sm"><EntrySheet detail={detail} t={label} direction={direction} /></div>}
      </dialog>
      {mounted && createPortal(
        <div ref={entrySheetRef} className="ws-entry-document-root" dir={direction} aria-hidden="true" data-paper={paper}>
          <style>{`@page { size: ${paper.toUpperCase()} portrait; margin: 8mm; }`}</style>
          <EntrySheet detail={detail} t={label} direction={direction} />
        </div>,
        document.body,
      )}
    </main>
  );
}
