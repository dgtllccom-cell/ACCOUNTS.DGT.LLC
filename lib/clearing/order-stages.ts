/**
 * Where a customer order is now: every step it goes through, from the entry to the last place, with who has it and when it was done.
 * Nothing is kept twice: a step is done by what the order already knows (truck confirmed, goods completed, office work completed) or by
 * its own mark in `progress` (customs cleared by another office, border crossed, ship arrived, delivered).
 */
import { officePlaces } from "@/lib/clearing/office-work";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { transportPlan, type Way } from "@/lib/clearing/transport-plan";

type Rec = Record<string, any>;
export type StageKind = "order" | "truck" | "goods" | "customs" | "move";
export type StageMark = { at: string; by: string; note?: string };
export type OrderStage = {
  key: string; kind: StageKind; way?: Way; last?: boolean;
  /** country of a customs place, or the end of a movement */
  place: string; from?: string; to?: string;
  /** who has the work of this step: a user and branch of ours, another office, or the truck / vessel */
  who: string; where: string; whoKind: "user" | "office" | "carrier" | "";
  done: boolean; at?: string; by?: string; note?: string;
};
export type OrderEvent = { id: string; orderId: string; orderNo: string; at: string; by: string; what: "created" | "sent" | "office" | "stage" | "bill_admin" | "bill_posted"; stage?: OrderStage; to?: string; place?: string; bill?: string; note?: string };

const rank = (o: Rec) => (/completed|delivered|closed/.test(`${o.status} ${o.current_stage}`) ? 2 : /truck_confirmed|goods_verification/.test(`${o.status} ${o.current_stage}`) ? 1 : 0);

export function orderStages(o: Rec): OrderStage[] {
  const marks: Record<string, StageMark> = o.progress ?? {}, tasks: Rec = o.office_tasks ?? {}, sent: Rec = o.sent_to ?? {}, done = rank(o), hand: Rec = o.latest_handover ?? {};
  const mark = (key: string) => (marks[key] ? { done: true, at: marks[key].at, by: marks[key].by, note: marks[key].note } : { done: false });
  const person = (stage: "truck" | "goods") => ({ who: sent[stage]?.userName || (hand.receiver_name ?? ""), where: sent[stage]?.branchName || (hand.dest_branch_name ?? ""), whoKind: "user" as const });
  const out: OrderStage[] = [
    { key: "order", kind: "order", place: "", who: o.created_by_name || "", where: o.branch_name || "", whoKind: "user", done: true, at: o.created_at, by: o.created_by_name || "" },
    { key: "truck", kind: "truck", place: o.loading_country_name || "", ...person("truck"), ...mark("truck"), done: done >= 1 || !!marks.truck },
    { key: "goods", kind: "goods", place: o.loading_country_name || "", ...person("goods"), ...mark("goods"), done: done >= 2 || !!marks.goods }
  ];
  const parts = transportPlan(o), places = officePlaces(o), last = parts.at(-1)?.key;
  const points = (key: string, i: number) => { const st = (o.intermediate_stages ?? [])[i - 1]; return key === "loading" ? [o.exit_border_port_name || o.loading_port_name] : key === "receiving" ? [o.entry_border_port_name || o.destination_port_name] : [st?.entryPoint, st?.exitPoint]; };
  const customs = (i: number) => {
    const p = places[i];
    if (!p?.needed || !p.place || (!p.external && !p.branchId) || (p.external && !p.accountId)) return;
    const task = tasks[p.key], closed = task?.status === "completed" ? { done: true, at: marks[`customs-${p.key}`]?.at ?? task.completedAt, by: marks[`customs-${p.key}`]?.by ?? task.userName, note: marks[`customs-${p.key}`]?.note } : mark(`customs-${p.key}`), [from, to] = points(p.key, i);
    out.push({ key: `customs-${p.key}`, kind: "customs", place: p.place, from: from || "", to: to && to !== from ? to : "", who: p.external ? p.accountName : p.userName, where: p.external ? "" : p.branchName, whoKind: p.external ? "office" : "user", ...closed });
  };
  const move = (key: string) => {
    const p = parts.find((x) => x.key === key);
    if (!p) return;
    const c = p.carrier, who = p.way === "by_road" ? [c.truckNumber, c.driverName].filter(Boolean).join(", ") : [c.containerNo || c.waybillNo, c.vessel || c.carriageNo].filter(Boolean).join(", ");
    out.push({ key: `move-${key}`, kind: "move", way: p.way, last: key === last, place: "", from: p.from, to: p.to, who, where: "", whoKind: "carrier", ...mark(`move-${key}`) });
  };
  move("to-port"); customs(0);
  for (let i = 0; i < places.length - 1; i++) { if (i > 0) move(`inside-${i}`); move(`leg-${i}`); customs(i + 1); }
  move("from-port");
  // the last movement ends the order, after the customs of the last country
  const end = out.findIndex((s) => s.last), tail = out.at(-1);
  if (end >= 0 && tail?.kind === "customs" && end < out.length - 1) out.push(...out.splice(end, 1));
  // a later step that is done means the earlier ones are behind the goods
  return out;
}

export const currentStage = (stages: OrderStage[]) => stages.find((s) => !s.done) ?? null;
export type Phase = "truck" | "goods" | "customs" | "way" | "delivered";
export const phaseOf = (stages: OrderStage[]): Phase => { const s = currentStage(stages); return !s ? "delivered" : s.kind === "move" ? "way" : s.kind === "order" ? "truck" : s.kind; };

/** Everything that happened to one order, as messages. */
export function orderEvents(o: Rec): OrderEvent[] {
  const base = { orderId: String(o.id), orderNo: String(o.order_no ?? "") }, out: OrderEvent[] = [], stages = orderStages(o);
  const add = (id: string, at: unknown, e: Omit<OrderEvent, "id" | "at" | "orderId" | "orderNo">) => { const d = new Date(String(at ?? "")); if (!Number.isNaN(d.getTime())) out.push({ id: `${base.orderId}|${id}`, at: d.toISOString(), ...base, ...e }); };
  add("created", o.created_at, { what: "created", by: o.created_by_name || "" });
  for (const [k, s] of Object.entries((o.sent_to ?? {}) as Rec)) add(`sent-${k}`, s?.at, { what: "sent", by: "", to: [s?.userName, s?.branchName].filter(Boolean).join(", "), stage: stages.find((x) => x.key === k) });
  for (const p of officePlaces(o)) { const n = o.office_notes?.[p.key]; if (n) add(`office-${p.key}`, n.at, { what: "office", by: n.by || "", place: p.place, to: p.external ? p.accountName : [p.userName, p.branchName].filter(Boolean).join(", ") }); }
  for (const s of stages) if (s.done && s.key !== "order") add(`stage-${s.key}`, s.at, { what: "stage", by: s.by || "", stage: s, note: s.note });
  for (const b of orderBills(o)) { if (b.sentAt) add(`bill-admin-${b.key}`, b.sentAt, { what: "bill_admin", by: b.sentBy || "", bill: b.serials?.entry }); if (b.postedAt) add(`bill-posted-${b.key}`, b.postedAt, { what: "bill_posted", by: b.postedBy || "", bill: b.serials?.entry }); }
  return out;
}
