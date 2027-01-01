/** Columns and cells of the four transfer lists (owner-approved demo, 31 Dec 2026), drawn by the same full-line table as Journal Bill Checking. */
import { billPayState, type BoardKind, type BoardRow, type BoardViewer } from "@/lib/transfer-board/model";
import { account, dateText, DASH, mf, nf, type Cell, type Column, type Line, type Row, type Say, type Tone } from "./sections";

const muted = (t: string | null | undefined): Line[] => (t ? [{ t, muted: true }] : []);
const STAGE_TONE: Record<string, Tone> = { pending: "yellow", loading: "yellow", at_sea: "blue", on_road: "blue", in_transit: "blue", in_store: "green", out: "violet" };

export function boardColumns(kind: BoardKind, tr: Say["tr"]): Column[] {
  if (kind === "purchase_booking" || kind === "local_purchase") return [
    { key: "booking", label: tr("b_booking", "Booking no"), w: 11 }, { key: "bill", label: tr("b_bill", "Bill / Invoice & date"), w: 11 }, { key: "account", label: tr("b_account", "Relevant account"), w: 19 }, { key: "goods", label: tr("goods", "Goods"), w: 14 },
    { key: "transport", label: tr("b_transport", "Transporter & mode"), w: 13 }, { key: "tstatus", label: tr("b_tstatus", "Transport payment status"), w: 10 }, { key: "billpos", label: tr("b_billpos", "Purchase bill position"), w: 16 }, { key: "goodspos", label: tr("b_goodspos", "Goods position — live"), w: 16 },
  ];
  return [
    { key: "no", label: "#", w: 3.4 }, { key: "booking", label: tr("b_sale_no", "Sales Booking No. / Date"), w: 13 }, { key: "place", label: tr("b_place", "Location / User name"), w: 11 }, { key: "account", label: tr("b_drcr", "Purchase DR / Sales CR"), w: 18 },
    { key: "goods", label: tr("b_goods_lot", "Goods Name (Brand / Size) / Lot Name"), w: 14 }, { key: "qty", label: tr("qty", "Qty (Unit)"), w: 9, num: true }, { key: "weight", label: tr("b_weight", "Weight (KG) Gross / Net"), w: 11.5 },
    { key: "amount", label: tr("b_amount", "Amount (Sales / Final) / Exchange Rate"), w: 14, num: true }, { key: "paid", label: tr("b_paid", "Received / Balance"), w: 12, num: true, off: true }, { key: "pay", label: tr("b_paytype", "Payment Type"), w: 9 },
    { key: "from", label: tr("b_from", "Loading Country / Port / Date"), w: 13, bg: "#eaf5fe" }, { key: "to", label: tr("b_to", "Received Country / Port / Date"), w: 13, bg: "#e9f9f0" },
  ];
}

export function boardRow(r: BoardRow, i: number, viewer: BoardViewer, say: Say): Row {
  const { tr, lang } = say, d = (v: string) => (v ? dateText(v, lang) : ""), unit = r.unit ? say.value(r.unit) : "";
  const serials = [[tr("s_global", "Global serial"), r.superSerial], [tr("s_country", "Country serial"), r.countrySerial], [tr("s_branch", "Branch serial"), r.branchSerial], [tr("b_booking", "Booking no"), r.bookingNo]].map(([k, v]) => `${k}: ${v || DASH}`).join("\n");
  // Super Admin reads the short branch code (country and branch on hover), a country admin the branch name, a branch its own users.
  const place: Line = viewer === "super" ? { t: r.branchCode || r.branchName || DASH, bold: true, title: [r.countryName, r.mainBranchName, r.branchName].filter(Boolean).join(" · ") } : viewer === "country" ? { t: r.branchName || DASH, bold: true } : { t: [r.userCode, r.userName].filter(Boolean).join(" ") || DASH, bold: true };
  const user = viewer === "branch" ? [] : muted(r.userName);
  const goodsName: Line[] = [{ t: r.goodsName || DASH, bold: true }, ...((r.goodsLines ?? 1) > 1 ? muted(`+${(r.goodsLines ?? 1) - 1} ${tr("more_goods", "more goods")}`) : [])];
  const accounts: Cell = [...account(r.purchaseAccount, "DR"), ...account(r.salesAccount, "CR")];
  if (r.kind === "purchase_booking" || r.kind === "local_purchase") {
    const t = r.transport, pct = r.bill.total > 0 ? Math.min(100, Math.round((r.bill.paid / r.bill.total) * 100)) : 0, state = billPayState(r);
    const stage = { pending: tr("st_pending", "Pending"), loading: tr("st_loading", "At loading"), at_sea: tr("st_sea", "At sea"), on_road: tr("st_road", "On road"), in_transit: tr("st_transit", "In transit"), in_store: tr("st_store", "In store"), out: tr("st_out", "Gone out") }[r.goods.stage];
    return { id: r.id, cells: [
      [{ t: r.bookingNo || DASH, bold: true, open: true, title: serials }, place, ...user], [{ t: r.billNo || DASH, bold: true }, ...muted(d(r.date)), ...muted(viewer === "super" ? r.countryName : "")], accounts,
      [...goodsName, { t: `${nf(r.qty)} ${unit}`.trim(), muted: true }, { label: tr("gross", "Gross"), t: nf(r.grossKg) }, { label: tr("net", "Net"), t: nf(r.netKg) }],
      t ? [{ t: t.company || DASH, bold: true }, ...muted(t.mode && say.value(t.mode)), ...muted(t.container), ...muted([t.driver, t.mobile].filter(Boolean).join(" "))] : [{ t: DASH }],
      t && t.payable > 0 ? [{ label: tr("payable", "Payable"), t: `${t.currency} ${mf(t.payable)}` }, { label: tr("paid", "Paid"), t: mf(t.paid), color: "#14743a" }, { label: tr("balance", "Balance"), t: mf(t.remaining), color: "#b42318" }] : [{ t: tr("no_charge", "No transport charge") }],
      [{ label: tr("bill_total", "Bill total"), t: `${r.bill.currency} ${mf(r.bill.total)}` }, { label: tr("advance", "Advance"), t: mf(r.bill.advance) }, { label: tr("paid", "Paid"), t: mf(r.bill.paid), color: "#14743a" }, { label: tr("balance", "Balance"), t: mf(r.bill.remaining), color: "#b42318" }, { t: "", bar: pct },
        { t: state === "completed" ? tr("fully_paid", "Fully paid") : `${pct}% ${tr("paid_pct", "paid")}`, muted: true }],
      [{ t: stage, tone: STAGE_TONE[r.goods.stage] }, ...muted(r.goods.eta ? `${tr("eta", "ETA")} ${d(r.goods.eta)}` : ""), { label: tr("bill_qty", "Bill quantity"), t: nf(r.goods.billQty) }, { label: tr("received", "Received"), t: nf(r.goods.entered) }, { label: tr("st_out", "Gone out"), t: nf(r.goods.goneOut) }, { label: tr("in_stock", "In stock"), t: nf(r.goods.balance) }],
    ] };
  }
  const o = r.original, two = o && (o.currency !== r.bill.currency || Math.abs(o.total - r.bill.total) > 0.005);
  const route = (country?: string, port?: string, date?: string): Cell => (country || port ? [{ t: country || port || DASH, bold: true }, ...muted(country ? port : ""), ...muted(d(date ?? ""))] : [{ t: DASH }]);
  return { id: r.id, cells: [
    [{ t: String(i + 1) }], [{ t: r.bookingNo || DASH, bold: true, open: true, title: serials }, ...muted(d(r.date))], [place, ...user], accounts,
    [...goodsName, ...muted(r.brand), ...muted(r.size), ...muted(r.lot)], [{ t: nf(r.qty), bold: true }, ...muted(unit)], [{ label: tr("g_short", "G"), t: nf(r.grossKg) }, { label: tr("n_short", "N"), t: nf(r.netKg) }],
    [{ t: two ? `${o.currency} ${mf(o.total)}` : `${r.bill.currency} ${mf(r.bill.total)}`, bold: true }, ...muted(two ? `${r.bill.currency} ${mf(r.bill.total)}` : ""), ...muted(o && o.rate > 0 && o.rate !== 1 ? `${o.op === "/" ? "÷" : "×"} ${o.rate}` : "")],
    [{ t: `${r.bill.currency} ${mf(r.bill.paid)}`, color: "#14743a" }, { t: mf(r.bill.remaining), bold: true }], [r.payType ? { t: say.value(r.payType), tone: "yellow" } : { t: DASH }],
    route(r.route?.fromCountry, r.route?.fromPort, r.route?.fromDate), route(r.route?.toCountry, r.route?.toPort, r.route?.toDate),
  ] };
}
