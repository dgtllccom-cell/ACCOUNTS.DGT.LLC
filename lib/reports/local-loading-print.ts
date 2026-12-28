/** The three prints of a local loading (owner, 28-Dec-2026): the slip of one loading, the report of all loadings, the bill with its loadings. */
import { t } from "@/lib/i18n/ui";
import { translateValue } from "@/lib/i18n/table-values";
import { fetchLocalPurchasePaymentStatement } from "@/lib/reports/local-purchase-payment-statement-sheet";
import { printRecord, type RecordView } from "@/lib/reports/record-print";
import { loadingKindText, loadingPlaceText, loadingsSection, localBillView } from "@/lib/purchases/local-bill-view";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";
import { EXPORT_MODE_FIELDS } from "@/lib/loading/entry-model";

export type LocalLoadingPrint = "slip" | "report" | "bill";
const fig = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const day = (v?: string | null) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "—");

export function localLoadingPaper(kind: LocalLoadingPrint, d: LocalPurchasePaymentStatementData, lang: string, lineId?: string): RecordView | null {
  const w = (k: string, en: string) => t(lang as never, `rv.${k}` as never, en), unitOf = (u: string) => (u ? translateValue(lang as never, u) : ""), all = d.loadings ?? [], done = all.filter((l) => !l.draft), unit = unitOf(d.goods.find((g) => g.unit)?.unit ?? "");
  const full = localBillView(w, d, "bill", unitOf), of = (k: string) => full.sections.find((s) => s.key === k)!, booked = d.booked || d.goods.reduce((s, g) => s + g.qty, 0), loaded = done.reduce((s, l) => s + l.quantity, 0);
  const cards = of("cards"), few = "cards" in cards ? { ...cards, cards: cards.cards.filter((c) => c.c === "bl" || c.c === "cr") } : cards;
  if (kind === "bill") return { ...full, title: w("bill_with_loadings", "Bill with Loadings"), sections: [cards, of("goods"), loadingsSection(w, done, unit, d.posted), of("payments"), of("post")] };
  if (kind === "report") return { ...full, title: w("loading_report", "Loading report"), sections: [few, of("goods"), loadingsSection(w, done, unit, d.posted), { key: "sum", title: w("loading_summary", "Loading summary"), table: { cols: [[""], [unit, 1]], rows: [[w("booked", "Booked"), fig(booked)], [w("loaded", "Loaded"), fig(loaded)]], foot: [w("left_to_load", "Left to load"), fig(Math.max(0, booked - loaded))] } }] };
  const l = all.find((x) => x.id === lineId);
  if (!l) return null;
  const upTo = l.draft ? loaded + l.quantity : done.slice(0, done.indexOf(l) + 1).reduce((s, x) => s + x.quantity, 0), e = l.destination?.export, h = l.destination?.warehouse;
  const lines: Array<[string, string]> = [[w("kind", "Kind"), loadingKindText(w, l)], [w("truck_no", "Truck no."), l.truckNo], [w("truck_name", "Truck name"), l.truckName], [w("perm_or_temp", "Permanent or temporary"), l.truckNo ? (l.registered ? w("permanent", "Permanent") : w("temporary", "Temporary")) : ""], [w("driver", "Driver"), l.driver], [w("mobile", "Mobile"), l.mobile], [w("transport_company", "Transport company"), l.company], [w("from_warehouse", "From warehouse"), l.from], [w("goes_to", "Goes to"), loadingPlaceText(l)], [w("phone", "Phone"), h?.mobile ?? ""],
    ...(e ? [[w("way", "Way"), t(lang as never, `lent.mode_${e.mode}` as never, e.mode)] as [string, string], ...EXPORT_MODE_FIELDS[e.mode].filter((x) => e.fields[x.key]).map((x): [string, string] => [t(lang as never, x.labelKey as never, x.key), e.fields[x.key]])] : [])];
  return { title: w("loading_slip", "Loading Slip"), no: l.no || d.billNo, sub: day(l.date), status: l.draft ? w("not_complete", "Not complete") : w("complete_done", "Complete"), ok: !l.draft, sections: [few,
    { key: "goods", title: w("goods", "Goods"), table: { cols: [["#"], [w("goods", "Goods")], [w("quantity", "Quantity"), 1], [w("gross_kg", "Gross (kg)"), 1], [w("net_kg", "Net (kg)"), 1]], rows: [["1", [d.goods.map((g) => g.name).filter(Boolean).join(", "), d.goods.length === 1 ? [d.goods[0].brand, d.goods[0].size].filter(Boolean).join(", ") : ""], [fig(l.quantity), unit], l.gross ? fig(l.gross) : "—", l.net ? fig(l.net) : "—"]] } },
    { key: "line", title: w("loading", "Loading"), table: { cols: [[""], [""]], rows: lines.filter(([, v]) => v) } },
    { key: "sum", title: w("loading_summary", "Loading summary"), table: { cols: [[""], [unit, 1]], rows: [[w("booked", "Booked"), fig(booked)], [w("this_loading", "This loading"), fig(l.quantity)]], foot: [w("left_after_this", "Left after this"), fig(Math.max(0, booked - upTo))] } }] };
}

export async function openLocalLoadingPrint(kind: LocalLoadingPrint, id: string, lang: string, lineId?: string) {
  const d = await fetchLocalPurchasePaymentStatement(id, lang), view = localLoadingPaper(kind, d, lang, lineId);
  if (view) await printRecord({ view, sections: view.sections, lang, formKey: `purchase|local-loading-${kind}`, scope: { countryId: d.location.countryId, countryBranchId: d.location.countryBranchId, cityBranchId: d.location.cityBranchId }, inLanguage: (l) => localLoadingPaper(kind, d, l, lineId) ?? view });
}
