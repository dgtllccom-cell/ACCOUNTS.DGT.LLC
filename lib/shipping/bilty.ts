/**
 * The two papers a truck carries when goods that came in from Afghanistan go on to a city inside Pakistan:
 *   route    راستہ بلٹی  goes with the driver on the road: sender, receiver, goods, expenses on the way
 *   freight  کرایہ بلٹی  the freight of one load: freight per bag for each goods line, advance and what is left
 * Kept with the truck entry (report_payload.bilty). What is not written here is taken from the entry itself. Pure.
 */
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm } from "@/lib/shipping/transport-entries";

type Rec = Record<string, any>;
export type BiltyKind = "route" | "freight";
export type BiltyExpense = { name: string; amount: string };
export type BiltyHead = { name: string; nameLocal: string; line: string; offices: string; phones: string; /** faint mark behind the freight table */ mark: string; /** the branch's own logo; read when the paper is printed, never typed */ logo: string };
export type Bilty = {
  routeNo: string; freightNo: string; date: string; sender: string; receiver: string; warehouse: string; phone: string; truckName: string; remarks: string;
  currency: string; advance: string; expenses: BiltyExpense[];
  /** freight for one bag, and the owner of the goods, by goods line id */
  fares: Record<string, string>; owners: Record<string, string>; head: BiltyHead;
};

/** Every branch has a company of its own: empty lines are filled from the branch's letterhead when the paper is printed, else they stay blank. */
export const BILTY_HEAD: BiltyHead = { name: "", nameLocal: "", line: "", offices: "", phones: "", mark: "", logo: "" };
export const emptyBilty = (head: BiltyHead = BILTY_HEAD): Bilty => ({ routeNo: "", freightNo: "", date: "", sender: "", receiver: "", warehouse: "", phone: "", truckName: "", remarks: "", currency: "PKR", advance: "", expenses: [], fares: {}, owners: {}, head: { ...head } });

const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : ""), words = (v: unknown): Record<string, string> => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Rec).map(([k, x]) => [k, s(x)]).filter(([, x]) => x)) : {});
export function biltyOf(saved: unknown, head?: BiltyHead): Bilty {
  const base = emptyBilty(head), b = (saved && typeof saved === "object" ? saved : {}) as Rec;
  for (const k of ["routeNo", "freightNo", "date", "sender", "receiver", "warehouse", "phone", "truckName", "remarks", "currency", "advance"] as const) if (s(b[k])) base[k] = s(b[k]);
  return { ...base, fares: words(b.fares), owners: words(b.owners), expenses: (Array.isArray(b.expenses) ? b.expenses : []).map((e: Rec) => ({ name: s(e?.name), amount: s(e?.amount) })).filter((e: BiltyExpense) => e.name || e.amount), head: { ...base.head, ...words(b.head) } };
}
/** The letterhead that the same branch wrote last, so it is written only once and never crosses to another branch's company. */
export const lastHead = (records: readonly Rec[], branchId?: string | null): BiltyHead | undefined => { const h = records.filter((r) => s(r?.city_branch_id) === s(branchId)).map((r) => r?.report_payload?.bilty?.head).find((x) => x && Object.values(words(x)).length); return h ? biltyOf({ head: h }).head : undefined; };

const n = (v: unknown) => { const x = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(x) ? x : 0; }, cents = (v: number) => Math.round(v * 100) / 100;
export type BiltyFacts = Bilty & {
  from: string; to: string; truckNo: string; driver: string; driverPhone: string;
  lines: Array<{ id: string; goods: string; quantity: number; unit: string; owner: string; fare: number; total: number }>;
  quantity: number; freight: number; paid: number; left: number; spent: number;
};
/** Everything both papers print. */
export function biltyFacts(b: Bilty, f: EntryForm, goods: readonly BlGoodsItem[]): BiltyFacts {
  const owner = f.customerName || f.importer, lines = goods.map((g) => { const id = String(g.id), fare = n(b.fares[id]), quantity = n(g.qtyNo); return { id, goods: [g.goodsName, [g.goodsBrand, g.goodsSize].filter(Boolean).join(", ")].filter(Boolean).join(" · "), quantity, unit: g.qtyName, owner: b.owners[id] || owner, fare, total: cents(fare * quantity) }; });
  const freight = cents(lines.reduce((t, l) => t + l.total, 0)), paid = cents(n(b.advance));
  return {
    ...b, routeNo: b.routeNo || f.blNumber, freightNo: b.freightNo || f.blNumber, date: b.date || f.etd || f.issueDate, sender: b.sender || f.exporter, receiver: b.receiver || f.importer,
    warehouse: b.warehouse || [...new Set(goods.map((g) => g.warehouse).filter(Boolean))].join(", "), truckName: b.truckName || f.shippingLineName, remarks: b.remarks || f.carrierRemarks,
    from: f.loadingPort, to: f.dischargePort, truckNo: f.containerNumber, driver: f.driverName, driverPhone: f.driverPhone,
    lines, quantity: lines.reduce((t, l) => t + l.quantity, 0), freight, paid, left: cents(freight - paid), spent: cents(b.expenses.reduce((t, e) => t + n(e.amount), 0)),
  };
}
