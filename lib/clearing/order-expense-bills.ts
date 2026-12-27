/**
 * The expense bills a customer order makes by itself: the customer, every office that does customs work on the route (another
 * office's account, or our own branch), the truck, and every warehouse its goods use. Each can be switched off (`bill_choices`). A bill starts without an amount; the amount is written when it is known.
 */
import { partsWithTruck } from "@/lib/clearing/transport-plan";

export type OrderBillKind = "customer" | "customs" | "truck" | "warehouse" | "other";
/** the ERP's bill pages: every kind of expense on its own, the rent of hired trucks apart from the expenses of our own trucks, the bill the customer pays, and all together */
export type BillBook = "general" | "invoice" | "customer" | "customs" | "truck" | "freight" | "warehouse" | "other";
export type BillAccount = { id: string; code: string; name: string };
/** One row of a bill, as in the ERP's expense bill: the row total is in the bill's base currency. */
export type BillLine = { id: string; details: string; qty: string; unitPrice: string; amount: string; currency: string; operation: "*" | "/"; exchangeRate: string; taxPct: string; taxCode?: string; converted: number; tax: number; total: number };
/** written by the branch, sent to the admin, given back, or in the ledger */
export type BillStatus = "draft" | "with_admin" | "returned" | "posted";
export type OrderExpenseBill = {
  /** the same work for the same party is the same bill, however often the order is saved */
  key: string;
  /** "invoice" is the bill the customer pays; every other kind is what the order costs us */
  type: OrderBillKind | "invoice";
  work: "loading" | "transit" | "re_export" | "import" | "receiving" | "truck" | "customer" | "warehouse" | "cross_stuffing" | "other";
  /** what the bill belongs to on the form; the Yes / No question is kept under it */
  slot: string;
  place: string;
  partyKind: "account" | "branch" | "truck" | "customer" | "warehouse" | "other";
  partyId: string;
  partyName: string;
  /** number of the other office's ERP account */
  accountNo?: string;
  /** a truck taken on rent: its bill is freight, not our own truck's expense */
  hired?: boolean;
  /** our branch: the user who does the work */
  userName?: string;
  /** the four ERP serials, given by the server when the order is saved */
  serials?: { superAdmin: string; country: string; branch: string; entry: string };
  /** its place in the order, given once: the 2 of 0008(2) */
  no?: number;
  date?: string;
  amount?: string;
  baseCurrency?: string;
  lines?: BillLine[];
  /** the company's expense account set for this kind of bill */
  debit?: BillAccount | null;
  /** the account the money leaves */
  credit?: BillAccount | null;
  status?: BillStatus;
  sentBy?: string;
  sentAt?: string;
  returnReason?: string;
  postedBy?: string;
  postedAt?: string;
  voucherNo?: string;
  currency?: string;
  remarks?: string;
  /** the order changed after an amount was written: the bill is kept, not dropped silently */
  offOrder?: boolean;
  /** the branch whose books it goes to, given by the server; its country decides the base currency and the DR account */
  branchId?: string;
  branchName?: string;
  countryId?: string;
  countryName?: string;
  /** the admin's task in the Transfer & Handover Center, and the ERP expense bill made when it is posted */
  adminTaskId?: string;
  expensesBillId?: string;
  /** the bill the customer pays: its own record, opened in the customer bill form */
  billId?: string;
};
type Rec = Record<string, any>;

/** Bills this order needs now. A customs place whose office is not chosen yet makes no bill (see `waitingBills`). */
export function neededBills(o: Rec): OrderExpenseBill[] {
  return works(o).filter((b) => b.partyName && billWanted(o, b.slot));
}

/** Customs places that still need an office before their bill can be made. */
export function waitingBills(o: Rec): OrderExpenseBill[] {
  return works(o).filter((b) => !b.partyName && b.place && billWanted(o, b.slot));
}

function works(o: Rec): OrderExpenseBill[] {
  const customs = (work: OrderExpenseBill["work"], id: string, place: string, external: boolean, agent: string[], branch: string[]): OrderExpenseBill => {
    const [partyId, partyName, extra] = external ? agent : branch;
    return { slot: id, key: `${id}:${external ? "account" : "branch"}:${partyId || partyName || ""}`, type: "customs", work, place, partyKind: external ? "account" : "branch", partyId: partyId || "", partyName: partyName || "", ...(external ? { accountNo: extra || "" } : { userName: extra || "" }) };
  };
  const side = (s: "loading" | "receiving", place: string) => customs(s, s, place, o[`${s}_customs_handled_by`] === "external_agent",
    [o[`${s}_customs_agent_account_id`], o[`${s}_customs_agent_account_name`], o[`${s}_customs_agent_account_code`]], [o[`${s}_customs_branch_id`], o[`${s}_customs_branch_name`], o[`${s}_customs_user_name`]]);
  const out: OrderExpenseBill[] = [];
  if (o.customer_id || o.customer_name) out.push({ slot: "customer", key: `customer:${o.customer_id || o.customer_name}`, type: "customer", work: "customer", place: [o.loading_country_name, o.receiving_country_name].filter(Boolean).join(" → "), partyKind: "customer", partyId: o.customer_id || "", partyName: o.customer_name || "" });
  if (o.loading_customs_required !== false) out.push(side("loading", o.loading_country_name || ""));
  for (const st of Array.isArray(o.intermediate_stages) ? o.intermediate_stages : []) {
    const work = st.operation === "re_export" ? "re_export" : st.operation === "import" ? "import" : "transit";
    out.push(customs(work, `stage-${st.id}`, st.countryName || "", st.handledBy === "external_agent", [st.agentAccountId, st.agentAccountName, st.agentAccountCode], [st.branchId, st.branchName, st.userName]));
  }
  if (o.receiving_customs_required !== false) out.push(side("receiving", o.receiving_country_name || ""));
  // one bill per truck; the same truck on two parts of the way is one bill
  const trucks = new Map<string, { slot: string; at: ReturnType<typeof partsWithTruck>[number]; ways: string[] }>();
  partsWithTruck(o).forEach((p, n) => {
    const no = String(p.carrier.truckNumber).trim(), way = `${p.from} → ${p.to}`, had = trucks.get(no.toLowerCase());
    if (had) had.ways.push(way); else trucks.set(no.toLowerCase(), { slot: n === 0 ? "truck" : `truck:${p.key}`, at: p, ways: [way] });
  });
  for (const [no, { slot, at, ways }] of trucks) out.push({ slot, key: `truck:${no}`, type: "truck", work: "truck", hired: at.carrier.mode === "hired", place: [at.carrier.truckNumber, ...ways].join(", "), partyKind: "truck", partyId: at.carrier.truckId || "", partyName: at.carrier.company || at.carrier.driverName || String(at.carrier.truckNumber) });
  for (const x of (Array.isArray(o.other_bills) ? o.other_bills : []) as Rec[]) if (x.title) out.push({ slot: `other:${x.id}`, key: `other:${x.id}`, type: "other", work: "other", place: x.title, partyKind: "other", partyId: "", partyName: x.title });
  // one bill per warehouse, however many goods lines use it
  const stores = new Map<string, { g: Rec; goods: string[] }>();
  for (const g of (Array.isArray(o.goods_items) ? o.goods_items : []) as Rec[]) {
    if (!String(g.goodsName || "").trim() || !g.warehouseName) continue;
    const slot = warehouseSlot(g), at = stores.get(slot);
    if (at) at.goods.push(g.goodsName); else stores.set(slot, { g, goods: [g.goodsName] });
  }
  for (const [slot, { g, goods }] of stores) out.push({ slot, key: slot, type: "warehouse", work: g.warehouseSourceType === "cross_stuffing" ? "cross_stuffing" : "warehouse", place: [...new Set(goods)].join(", "), partyKind: "warehouse", partyId: g.warehouseId || "", partyName: g.warehouseName });
  return out;
}

/** The same warehouse on two goods lines is one bill. */
export const warehouseSlot = (g: { warehouseSourceType?: string; warehouseId?: string; warehouseName?: string }) => `warehouse:${g.warehouseSourceType || ""}:${g.warehouseId || String(g.warehouseName || "").trim().toLowerCase()}`;
export const billWanted = (o: Rec, slot: string): boolean => o.bill_choices?.[slot] !== false;

/** The order's bills after a change: new work gets a bill, dropped work loses its empty bill, a bill with an amount always stays. */
export function orderBills(o: Rec): OrderExpenseBill[] {
  const saved: OrderExpenseBill[] = Array.isArray(o.expense_bills) ? o.expense_bills : [];
  const needed = neededBills(o);
  const written = (b: OrderExpenseBill) => Number(b.amount) > 0;
  return [
    ...needed.map((b) => ({ ...saved.find((s) => s.key === b.key), ...b, offOrder: false })),
    ...saved.filter((s) => written(s) && !needed.some((b) => b.key === s.key)).map((s) => ({ ...s, offOrder: true }))
  ];
}

const LEDGER_FIELDS = ["serials", "no", "date", "amount", "currency", "baseCurrency", "lines", "debit", "credit", "status", "sentBy", "sentAt", "returnReason", "postedBy", "postedAt", "voucherNo", "remarks", "branchId", "branchName", "countryId", "countryName", "adminTaskId", "expensesBillId"] as const;
/** Saving the order never changes what is written on a bill: rows, accounts and status come from the saved bill, and a written bill is never dropped. */
export function keepWrittenBills(saved: OrderExpenseBill[] | undefined, incoming: OrderExpenseBill[]): OrderExpenseBill[] {
  const before = saved ?? [];
  const kept = incoming.map((b) => {
    const s = before.find((x) => x.key === b.key);
    return s ? { ...b, ...Object.fromEntries(LEDGER_FIELDS.filter((f) => s[f] !== undefined).map((f) => [f, s[f]])) } as OrderExpenseBill : b;
  });
  return [...kept, ...before.filter((s) => Number(s.amount) > 0 && !kept.some((b) => b.key === s.key)).map((s) => ({ ...s, offOrder: true }))];
}

export const billEditable = (b: OrderExpenseBill) => !b.status || b.status === "draft" || b.status === "returned";
export const billCurrency = (b: OrderExpenseBill) => b.baseCurrency || b.currency || "";
/** Totals per currency; bills of two countries are never added together. */
export function billTotals(bills: OrderExpenseBill[]): Array<[string, number]> {
  const sums = new Map<string, number>();
  for (const b of bills) if (Number(b.amount) > 0) sums.set(billCurrency(b), Math.round(((sums.get(billCurrency(b)) ?? 0) + Number(b.amount)) * 100) / 100);
  return [...sums];
}

/** The one bill the customer pays for an order, kept beside the expense bills and never added to them. */
export function invoiceOf(o: Rec): OrderExpenseBill | null {
  if (!o.customer_id && !o.customer_name) return null;
  const place = [o.loading_country_name, o.receiving_country_name].filter(Boolean).join(" → ");
  return { ...(o.customer_bill ?? {}), key: "invoice", slot: "invoice", type: "invoice", work: "customer", place, partyKind: "customer", partyId: o.customer_id || "", partyName: o.customer_name || "" } as OrderExpenseBill;
}
export const billByKey = (o: Rec, key: string): OrderExpenseBill | undefined => (key === "invoice" ? invoiceOf(o) ?? undefined : orderBills(o).find((b) => b.key === key));
export const bookOf = (b: OrderExpenseBill): Exclude<BillBook, "general"> => (b.type === "truck" && b.hired ? "freight" : b.type);

export type BillStep = { key: "amount" | "accounts" | "sent" | "posted"; done: boolean; at?: string; by?: string };
/** What a bill needs before it is complete, in order. A step that is open is what still has to be done. */
export function billSteps(b: OrderExpenseBill): BillStep[] {
  const gone = b.status === "with_admin" || b.status === "posted";
  return [
    { key: "amount", done: Number(b.amount) > 0 },
    { key: "accounts", done: !!b.debit && !!b.credit },
    { key: "sent", done: gone, at: gone ? b.sentAt : undefined, by: gone ? b.sentBy : undefined },
    { key: "posted", done: b.status === "posted", at: b.postedAt, by: b.postedBy }
  ];
}

const serialOf = (b: OrderExpenseBill) => String(b.serials?.superAdmin || b.serials?.entry || "");
/**
 * Gives every bill its place in the order, once: a bill that has one keeps it, although it gets new serials when its branch is chosen or
 * another bill is dropped. Bills of before this place was kept follow by their Super Admin serial.
 */
export function withPlaces(bills: OrderExpenseBill[]): OrderExpenseBill[] {
  let last = Math.max(0, ...bills.map((b) => b.no ?? 0));
  const open = bills.filter((b) => !b.no && b.serials).sort((a, b) => serialOf(a).localeCompare(serialOf(b), "en", { numeric: true })), place = new Map(open.map((b) => [b, ++last]));
  return bills.map((b) => (place.has(b) ? { ...b, no: place.get(b) } : b));
}
/** The bills of an order by their place in it. */
export const billsInOrder = (o: Rec): OrderExpenseBill[] => withPlaces(orderBills(o).filter((b) => b.serials)).sort((a, b) => a.no! - b.no!);
/** The order's own last number with the place of the bill: 0008(1), 0008(2) ... */
export const billNumber = (o: Rec, b: OrderExpenseBill): string => { const n = b.no ?? billsInOrder(o).find((x) => x.key === b.key)?.no, last = String(o.order_no || "").split(/[-/]/).filter(Boolean).at(-1) || ""; return n ? `${last}(${n})` : b.serials?.entry ?? ""; };
