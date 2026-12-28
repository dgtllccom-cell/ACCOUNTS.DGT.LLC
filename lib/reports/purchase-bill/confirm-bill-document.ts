/**
 * The confirmed purchase bill (one loading of a purchase booking) on the office template every invoice uses. It holds everything the old
 * details window and the old voucher showed; the company on top is the bill's own branch. Read only: every figure comes from the list.
 */
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { localizeUom } from "@/lib/i18n/uom";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { ConfirmPurchaseBillItem } from "@/app/api/erp/purchases/confirm-purchase/route";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, leaveOutParts, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign } from "@/lib/print-templates/form-design";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import type { PrintColumn, PrintDocument, PrintOrientation } from "@/lib/print-templates/types";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { day, figure, money } from "./build-purchase-bill";

export const CONFIRM_BILL_FORM_KEY = "purchase|confirm-bill";
export type ConfirmBillInput = { lang: SupportedLanguage; bill: ConfirmPurchaseBillItem; branding: DocumentBranding | null; orientation?: PrintOrientation; design?: FormDesign | null };

const real = (v: unknown) => v !== null && v !== undefined && !["", "-", "—"].includes(String(v).trim());
const col = (key: string, label: string, width: number, align?: PrintColumn["align"]): PrintColumn => ({ key, label, width, align });
const STAGES: Record<string, string> = { "Booking Registered": "st_booked", "Loading Sealed": "st_loaded", "Confirmed Stock Available": "st_ready" };

export function confirmBillDocument({ lang, bill: b, branding: br }: ConfirmBillInput): PrintDocument {
  const c = (k: string) => t(lang, `cfb.${k}` as never), h = (s: string) => translateHeader(lang, s) || s;
  const unit = localizeUom(lang, b.quantityUnit), ltr = (v: string) => `\u2066${v}\u2069`;
  // a loading by sea keeps its container in the truck's place; it is shown once, as the container
  const truck = b.truckNo === b.containerNo ? "" : b.truckNo;
  const pairs = (rows: Array<[string, unknown]>) => rows.filter(([, v]) => real(v)).map(([k, v]) => ({ k, v: String(v) }));
  return {
    kind: "commercial-invoice", title: c("paper_title"), number: b.confirmBillNo, date: day(b.loadingDate),
    company: { name: br?.legalName || (br?.entityName && br.entityName !== br.countryName ? br.entityName : "") || "", address: br?.address, phone: br?.phone, email: br?.email, website: br?.website, taxNumber: br?.taxNumber, logoUrl: br?.logoUrl, stampUrl: br?.stampUrl },
    parties: [{ role: h("Supplier"), lines: [b.supplierName, b.supplierAccountNo ?? ""].filter(real) }, { role: h("Country / Branch"), lines: [b.countryName, b.branchName].filter(real) }],
    fields: [
      { label: c("original_no"), value: b.originalBillNo }, { label: h("Purchase Type"), value: h(b.purchaseTypeLabel) }, { label: h("Payment Condition"), value: h(b.paymentType) },
      { label: h("Payment Status"), value: h(b.paymentStatus) }, { label: c("recorded_by"), value: b.userName },
    ].filter((x) => real(x.value)),
    columns: [col("n", "#", 5, "center"), col("g", h("Goods Description"), 29), col("l", c("lot_no"), 12), col("q", c("confirmed_qty"), 14, "end"), col("gw", h("Gross Wt (kg)"), 13, "end"), col("nw", h("Net Wt (kg)"), 13, "end"), col("r", h("Remaining to Load"), 14, "end")],
    rows: [{ n: "1", g: b.goodsName, l: b.lotNo, q: `${figure(b.loadedQuantity)}\n${unit}`, gw: figure(b.grossWeightKg), nw: figure(b.netWeightKg), r: `${figure(b.remainingLoadingQuantity)}\n${unit}` }],
    sections: [
      { title: h("Loading Details"), columns: [col("k", "", 30), col("v", "", 70)], rows: pairs([
        [h("Loading Entry No"), ltr(b.loadingEntryNo)], [h("Loading Date"), day(b.loadingDate)], [c("container"), b.containerNo ? ltr(b.containerNo) : ""], [c("bl_no"), b.blNo ? ltr(b.blNo) : ""],
        [h("Truck Number:").replace(/[:：]\s*$/, ""), truck ? ltr(truck) : ""], [h("Driver Name:").replace(/[:：]\s*$/, ""), b.driverName], [h("Clearing Agent"), b.loadingAgency],
        [c("booked_qty"), `${figure(b.totalPurchaseQuantity)} ${unit}`], [c("loaded_qty"), `${figure(b.totalLoadedQuantity)} ${unit}`],
      ]) },
      { title: h("Payment Status"), columns: [col("k", "", 60), col("v", b.currency, 40, "end")], rows: [{ k: h("Bill Total"), v: money(b.billTotal) }, { k: c("advance_paid"), v: money(b.advancePaid) }, { k: c("remaining_paid"), v: money(b.remainingPaid) }] },
      ...(b.transferHistory.length ? [{ title: c("history"), columns: [col("s", c("stage"), 40), col("d", h("Date"), 20), col("r", h("Reference"), 40)], rows: b.transferHistory.map((x) => ({ s: STAGES[x.stage] ? c(STAGES[x.stage]) : h(x.stage), d: day(x.date), r: x.reference || "—" })) }] : []),
    ],
    signatures: [h("Prepared By"), h("Checked By"), h("Authorized By")],
  };
}

export function renderConfirmBill(i: ConfirmBillInput): string {
  const chosen = cleanFormDesign(i.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
  return renderFlowDocument(leaveOutParts(confirmBillDocument(i), chosen), {
    ...defaultOptions("commercial-invoice", i.lang), textSize: 90, design: design.design, accent: design.accent ?? "", pageColour: design.pageColour, paper: design.paper, orientation: i.orientation ?? design.orientation ?? "portrait",
    customWidthMm: design.customWidthMm, customHeightMm: design.customHeightMm, marginMm: designMargin(design), showQr: false,
  }, frameCss(design));
}
