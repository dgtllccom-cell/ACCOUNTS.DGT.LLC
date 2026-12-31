/**
 * The three papers of a Local Purchase in the one record template (owner's approved demo, 28-Dec-2026): the bill, its transfer and its
 * payment statement. All three carry everything: four cards, the goods, the reports, every loading with its truck and driver, the
 * payments and the DR / CR. Pure: every figure comes from GET …/local-purchase/[id]/payment-statement.
 */
import type { RecordSection, RecordView } from "@/lib/reports/record-print";
import { transferView } from "@/lib/reports/transfer-view";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";
import type { LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";

type W = (key: string, english: string) => string;
export type LocalBillKind = "bill" | "move" | "pay";
const fig = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const money = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v?: string | null) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "");

export const loadingKindText = (w: W, l: Pick<LocalLoadingLine, "kind">) => ({ warehouse: w("kind_warehouse", "Warehouse to warehouse"), truck: w("kind_truck", "Truck loading"), export: w("kind_export", "Export"), transit: w("kind_transit", "Transit"), "": w("loading", "Loading") })[l.kind];
export const loadingPlaceText = (l: Pick<LocalLoadingLine, "destination">) => { const d = l.destination; return !d ? "" : d.kind === "warehouse" ? d.warehouse?.name ?? "" : d.kind === "shift" ? d.shift?.toTruckNo ?? "" : [d.export?.fields.destinationCountry, d.export?.fields.portOfUnloading, d.export?.fields.toStation, d.export?.fields.toAirport].filter(Boolean).join(", "); };

export function loadingsSection(w: W, lines: readonly LocalLoadingLine[], unit: string, open: boolean): RecordSection {
  const done = lines.filter((l) => !l.draft), sum = (k: "quantity" | "gross" | "net") => done.reduce((s, l) => s + Number(l[k] || 0), 0);
  return { key: "entries", title: w("loading_entries", "Loading entries"), table: {
    cols: [["#"], [w("date", "Date")], [w("truck", "Truck")], [w("driver", "Driver")], [w("goes_to", "Goes to")], [w("quantity", "Quantity"), 1], [w("gross_net_kg", "Gross, net (kg)"), 1], [w("status", "Status")]],
    rows: lines.map((l, i) => [String(i + 1), [day(l.date) || "—", l.no], l.truckNo ? [l.truckNo, l.truckName, l.registered ? w("permanent", "Permanent") : w("temporary", "Temporary")] : w("no_truck_used", "No truck"), l.driver || l.mobile ? [l.driver || "—", l.mobile, l.company] : "—",
      [loadingKindText(w, l), [l.from, loadingPlaceText(l)].filter(Boolean).join(" → ") || w("not_written_yet", "Not written")], [fig(l.quantity), unit], [l.gross ? fig(l.gross) : "—", l.net ? fig(l.net) : ""], l.draft ? { tag: w("not_complete", "Not complete"), c: "y" as const } : { tag: w("complete_done", "Complete"), c: "g" as const }]),
    empty: open ? w("nothing_loaded", "Nothing is loaded yet") : w("loading_after_transfer", "Loading opens after the transfer"), foot: done.length ? ["", "", "", "", w("total", "Total"), fig(sum("quantity")), sum("gross") ? fig(sum("gross")) : "", ""] : null,
  } };
}

export function localBillView(w: W, d: LocalPurchasePaymentStatementData, kind: LocalBillKind, unitOf: (u: string) => string): RecordView {
  const lines = d.loadings ?? [], done = lines.filter((l) => !l.draft), last = done[done.length - 1], unit = unitOf(d.goods.find((g) => g.unit)?.unit ?? ""), loaded = done.reduce((s, l) => s + l.quantity, 0), booked = d.booked || d.goods.reduce((s, g) => s + g.qty, 0);
  const cur = d.currency.purchase, local = d.currency.local || cur, total = d.statement.total ?? d.goods.reduce((s, g) => s + g.amount, 0), rate = Number(d.currency.rate) || 1, final = d.currency.finalCost ?? (cur === local ? total : total * rate), back = total > 0 && final > 0 ? final / total : 1;
  const paid = d.statement.paid, left = d.statement.balance ?? Math.max(0, total - paid), branch = [d.location.branch, d.location.city].filter(Boolean).join(", "), serials = d.bookingSerials, extra = d.charges.filter((c) => c.amount), advance = d.terms.advancePercent;
  const title = kind === "pay" ? w("payment_statement", "Payment Statement") : kind === "move" ? w("local_transfer", "Local Purchase Transfer") : w("local_bill", "Local Purchase Bill");
  const view = transferView(w, {
    title, no: d.billNo, date: day(d.billDate), currency: cur, finalCurrency: local, rate: cur === local ? "" : `× ${rate}`,
    billRows: [[w("bill_type", "Bill type"), w("local_purchase", "Local purchase")], [w("contract_no", "Contract no."), d.contractNo], [w("country", "Country"), d.location.country], [w("branch", "Branch"), branch], [w("made_by", "Made by"), d.createdBy]],
    debit: { role: w("purchase_account", "Purchase account"), name: d.purchaseAccount.name, code: d.purchaseAccount.code, rows: [[w("branch", "Branch"), branch], [w("amount", "Amount"), `${cur} ${money(total)}`]] },
    credit: { role: w("bought_from", "Bought from"), name: d.supplierAccount.name || d.supplierName, code: d.supplierAccount.code, rows: [[w("type", "Type"), w("supplier", "Supplier")], [w("amount", "Amount"), `${cur} ${money(total)}`]] },
    total, totalFinal: final, debitFinal: d.bookingPosting?.currency === local ? d.bookingPosting.amount : null, creditFinal: d.bookingPosting?.currency === local ? d.bookingPosting.amount : null, condition: String(d.terms.paymentMode || "—").split("(")[0].trim() || "—", advance: advance > 0 ? { percent: advance, amount: (total * advance) / 100 } : null, paid, remaining: left, restDue: day(d.terms.dueDate),
    taxRows: d.tax.apply && d.tax.amount ? [[`${d.tax.type || w("tax", "Tax")} ${d.tax.percent}%`, money(d.tax.amount)]] : [],
    goods: d.goods.map((g) => ({ name: g.name ?? "", detail: [g.brand, g.size].filter(Boolean).join(", "), quantity: g.qty, unit: unitOf(g.unit ?? ""), gross: g.grossKg, net: g.netKg, price: g.rate ? money(g.rate) : "", amount: g.amount, final: g.amount * back })),
    from: { place: last?.from || last?.truckNo || d.transport.route, date: day(last?.date || d.transport.loadingDate) }, to: { place: last ? loadingPlaceText(last) : d.transport.warehouse, date: "" },
    loadings: [], loadedQty: loaded, where: !d.posted ? w("loading_after_transfer", "Loading opens after the transfer") : booked > 0 && loaded >= booked ? w("whole_loaded", "The whole bill is loaded.") : `${w("left_to_load", "Left to load")}: ${fig(Math.max(0, booked - loaded))} ${unit}`,
    payments: d.payments.filter((p) => p.kind !== "booking").map((p) => ({ date: day(p.entryDate || p.createdAt), kind: p.verified ? p.kind : `${p.kind}, ${w("not_counted", "not counted")}`, serial: p.roznamchaSerial || p.referenceNo, debit: p.debitAccount, credit: p.creditAccount, amount: p.amount, final: null })),
    // all four bill reports print (the loading and goods reports used to be left out, and "final" showed the remarks field)
    reports: { loading: d.loadingReport ?? "", quantity: d.goodsReport ?? "", payment: d.paymentReport ?? "", final: d.finalReport || d.remarks || "" },
    extra: extra.length ? [{ key: "charges", title: w("charges", "Other charges on the bill"), extra: true, table: { cols: [["#"], [w("name", "Name")], [`${w("amount", "Amount")} (${cur})`, 1]], rows: extra.map((c, i) => [String(i + 1), c.name || "—", [money(c.amount)]]) } }] : [],
    posted: d.posted ? { mark: w("transferred", "Transferred"), at: day(d.transferredAt), by: d.createdBy ?? "", drNo: serials.debitLine || serials.debit || serials.journal || "", crNo: serials.creditLine || serials.credit || serials.journal || "" } : null,
  });
  const by = (k: string) => view.sections.find((s) => s.key === k)!, entries = loadingsSection(w, lines, unit, d.posted), rest = view.sections.filter((s) => ["final", "charges"].includes(s.key));
  // the statement speaks of money first; the bill and the transfer of the goods
  const order = kind === "pay" ? [by("cards"), { ...by("payments"), extra: false }, by("goods"), by("three"), entries, ...rest, by("post")] : [by("cards"), by("goods"), by("three"), entries, { ...by("payments"), extra: false }, ...rest, by("post")];
  return { ...view, sections: order };
}
