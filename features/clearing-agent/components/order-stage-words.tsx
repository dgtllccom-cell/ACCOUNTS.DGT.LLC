import { ArrowRight, ClipboardList, Landmark, Package, Plane, Ship, Train, Truck } from "lucide-react";
import type { OrderEvent, OrderStage } from "@/lib/clearing/order-stages";
import { t } from "@/lib/i18n/ui";

/** The words of one step, the same in the table, the step list and the messages. */
export function stageWords(lang: string, s: OrderStage): { title: string; done: string; act: string } {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f), fill = (x: string) => x.replace("{place}", s.place).replace("{to}", s.to || "");
  if (s.kind === "order") return { title: tt("jr_order", "Order entry"), done: tt("jr_order_done", "Order saved"), act: "" };
  if (s.kind === "truck") return { title: tt("jr_truck", "Truck and loading"), done: tt("jr_truck_done", "Truck confirmed"), act: tt("jr_open_step", "Open this step") };
  if (s.kind === "goods") return { title: tt("jr_goods", "Goods entry"), done: tt("jr_goods_done", "Goods completed"), act: tt("jr_open_step", "Open this step") };
  if (s.kind === "customs") return { title: fill(tt("jr_customs", "Customs, {place}")), done: fill(tt("jr_customs_done", "Customs cleared, {place}")), act: tt("jr_customs_act", "Customs cleared") };
  if (s.last) return { title: tt("jr_last", "To the last place"), done: tt("jr_delivered", "Delivered"), act: tt("jr_delivered", "Delivered") };
  if (s.way === "by_road") return { title: tt("jr_road", "By road"), done: tt("jr_road_done", "Truck arrived"), act: tt("jr_road_done", "Truck arrived") };
  if (s.way === "by_sea") return { title: tt("jr_sea", "By sea"), done: tt("jr_sea_done", "Ship arrived"), act: tt("jr_sea_done", "Ship arrived") };
  if (s.way === "by_air") return { title: tt("jr_air", "By air"), done: tt("jr_air_done", "Flight arrived"), act: tt("jr_air_done", "Flight arrived") };
  return { title: tt("jr_rail", "By train"), done: tt("jr_rail_done", "Train arrived"), act: tt("jr_rail_done", "Train arrived") };
}
export const StageIcon = ({ s, className = "h-4 w-4" }: { s: OrderStage; className?: string }) => { const I = s.kind === "order" ? ClipboardList : s.kind === "truck" ? Truck : s.kind === "goods" ? Package : s.kind === "customs" ? Landmark : s.way === "by_sea" ? Ship : s.way === "by_air" ? Plane : s.way === "by_rail" ? Train : Truck; return <I className={className} />; };
export const between = (s: OrderStage) => (s.from && s.to ? <>{s.from} <ArrowRight className="inline h-3 w-3 rtl:rotate-180" /> {s.to}</> : s.from || s.to || "");

/** One message of the live line. */
export function EventText({ lang, e }: { lang: string; e: OrderEvent }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f);
  const text = e.what === "created" ? tt("jr_order_done", "Order saved") : e.what === "sent" ? `${e.stage ? stageWords(lang, e.stage).title : tt("jr_work", "Work")}: ${tt("jr_sent_to", "sent to {who}").replace("{who}", e.to || "—")}`
    : e.what === "office" ? `${tt("jr_customs", "Customs, {place}").replace("{place}", e.place || "")}: ${tt("jr_given_to", "given to {who}").replace("{who}", e.to || "—")}`
    : e.what === "bill_admin" ? `${tt("jr_bill", "Bill {no}").replace("{no}", e.bill || "")}: ${tt("jr_bill_admin", "sent to the admin")}` : e.what === "bill_posted" ? `${tt("jr_bill", "Bill {no}").replace("{no}", e.bill || "")}: ${tt("jr_bill_posted", "posted in the ledger")}`
    : e.stage ? stageWords(lang, e.stage).done : "";
  return <><b>{text}</b>{e.stage?.kind === "move" && <span className="text-slate-600 dark:text-slate-300"> {between(e.stage)}</span>}{e.note && <span className="text-slate-600 dark:text-slate-300">, {e.note}</span>}</>;
}
