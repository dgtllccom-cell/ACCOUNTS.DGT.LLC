"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Boxes, Landmark, Pencil, Receipt, Trash2, Truck, UserCheck } from "lucide-react";
import { CustomerOrderExpenseBills } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { TransportSummary } from "@/features/clearing-agent/components/customer-order-transport-plan";
import { orderBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { t } from "@/lib/i18n/ui";

type Section = "goods" | "truck" | "customs" | "bills" | "work";
/** what each step works on is what the report opens on */
const STEP_SECTION: Record<number, Section> = { 1: "customs", 2: "work", 3: "truck", 4: "goods" };
const kg = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const num = (v: unknown) => Number(v) || 0;

/** Everything below the three top cards: one card with tabs in the live report, separate cards on the review step. */
export function CustomerOrderOtherDetails({ lang, form, orderId, step, userName, stacked = false, onEdit, onEditGoods, onRemoveGoods, onBills, onAddOther }: {
  lang: string; form: Record<string, any>; orderId?: string | null; step: number; userName?: string; stacked?: boolean;
  onEdit: (step: 1 | 2 | 3 | 4) => void; onEditGoods: (index: number) => void; onRemoveGoods?: (index: number) => void; onBills: (bills: OrderExpenseBill[]) => Promise<void> | void; onAddOther?: (title: string) => void;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [tab, setTab] = useState<Section>(STEP_SECTION[step] ?? "goods");
  const [removing, setRemoving] = useState<number | null>(null);
  useEffect(() => { setTab(STEP_SECTION[step] ?? "goods"); }, [step]);

  const goods = ((form.goods_items || []) as any[]).map((g, index) => ({ g, index })).filter(({ g }) => String(g.goodsName || "").trim());
  const grossOf = (g: any) => num(g.grossWeight || g.totalKg);
  const netOf = (g: any) => Math.max(0, grossOf(g) - (num(g.emptyWeight) || num(g.emptyKgPerUnit) * num(g.quantity)));
  const bills = orderBills(form);
  const empty = (words: string, action: string, to: 1 | 2 | 3 | 4) => (
    <button type="button" onClick={() => onEdit(to)} className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300">
      <span>{words}</span><span className="font-bold text-blue-700 dark:text-blue-300">{action}</span>
    </button>
  );
  const th = "px-2 py-1.5 text-start font-semibold", tn = "px-2 py-1.5 text-end font-semibold", td = "px-2 py-2 align-top", tdn = "px-2 py-2 text-end align-top font-semibold tabular-nums whitespace-nowrap";
  const head = "border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400";

  const place = (g: any) => g.warehouseSourceType === "cross_stuffing" ? tt("cross_stuffing", "Cross-Stuffing") : g.warehouseSourceType === "customer_warehouse" ? tt("customer_warehouse_label", "Customer Warehouse") : g.warehouseSourceType === "company_warehouse" ? tt("own_company_warehouse", "Company Warehouse") : tt("other_warehouse_label", "Other / 3rd-Party");
  const goodsBody = !goods.length ? empty(tt("no_goods_yet", "No goods added yet"), tt("add_goods", "Add goods"), 4) : (
    <div className="overflow-x-auto" data-testid="report-goods">
      <table className="w-full border-collapse text-xs text-slate-900 dark:text-slate-100">
        <thead className={head}><tr><th className={th}>{tt("goods", "Goods")}</th><th className={th}>{tt("hs_code_col", "HS Code")}</th><th className={tn}>{tt("packages_col", "Packages")}</th><th className={tn}>{tt("gross_kg", "Gross kg")}</th><th className={tn}>{tt("net_kg", "Net kg")}</th><th className={tn}><span className="sr-only">{tt("actions_col", "Actions")}</span></th></tr></thead>
        <tbody>
          {goods.map(({ g, index }) => (
            <tr key={index} className="border-b border-slate-100 dark:border-slate-800">
              <td className={`${td} min-w-[170px]`}><b>{g.goodsName}</b>{g.warehouseName && <span className="mt-0.5 block text-slate-500 dark:text-slate-400" data-testid="report-goods-place">{place(g)}: {g.warehouseName}</span>}</td>
              <td className={td}>{g.goodsChsCode || "—"}</td>
              <td className={tdn}>{kg(num(g.quantity))} {g.unit || ""}</td>
              <td className={tdn}>{kg(grossOf(g))}</td>
              <td className={tdn}>{kg(netOf(g))}</td>
              <td className={tdn}>
                {removing === index ? (
                  <span className="inline-flex gap-1.5"><button type="button" onClick={() => { setRemoving(null); onRemoveGoods?.(index); }} className="rounded-md bg-rose-600 px-2 py-0.5 font-bold text-white">{tt("remove", "Remove")}</button><button type="button" onClick={() => setRemoving(null)} className="font-bold text-slate-600 dark:text-slate-300">{tt("cancel", "Cancel")}</button></span>
                ) : (
                  <span className="inline-flex gap-1">
                    <button type="button" aria-label={`${tt("edit", "Edit")} ${g.goodsName}`} onClick={() => onEditGoods(index)} className="rounded p-1 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800"><Pencil className="h-3.5 w-3.5" /></button>
                    {onRemoveGoods && <button type="button" aria-label={`${tt("remove", "Remove")} ${g.goodsName}`} onClick={() => setRemoving(index)} className="rounded p-1 text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-slate-800"><Trash2 className="h-3.5 w-3.5" /></button>}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="font-bold"><td className={td} colSpan={2}>{tt("total", "Total")}</td><td className={tdn}>{kg(goods.reduce((n, { g }) => n + num(g.quantity), 0))}</td><td className={tdn}>{kg(goods.reduce((n, { g }) => n + grossOf(g), 0))}</td><td className={tdn}>{kg(goods.reduce((n, { g }) => n + netOf(g), 0))}</td><td /></tr></tfoot>
      </table>
    </div>
  );

  const truckBody = <TransportSummary lang={lang} form={form} />;

  const doneAt = (key: string) => form.office_tasks?.[key]?.status as string | undefined;
  const side = (s: "loading" | "receiving", title: string, port: string) => ({
    title, user: form[`${s}_customs_handled_by`] === "external_agent" ? form[`${s}_customs_agent_account_code`] : form[`${s}_customs_user_name`], state: doneAt(s), country: form[`${s}_country_name`], port: form[`${s}_customs_port_border`] || port, needed: form[`${s}_customs_required`] !== false, external: form[`${s}_customs_handled_by`] === "external_agent",
    office: form[`${s}_customs_handled_by`] === "external_agent" ? form[`${s}_customs_agent_account_name`] : form[`${s}_customs_branch_name`]
  });
  const customs = [
    side("loading", tt("loading_stop", "Loading"), form.exit_border_port_name),
    ...((form.intermediate_stages || []) as any[]).map((st) => ({ title: st.operation === "re_export" ? tt("reexport_short", "Import & Re-export") : st.operation === "import" ? tt("opt_import", "Import") : tt("transit_card_title", "Transit"), country: st.countryName, port: [st.entryPoint, st.exitPoint].filter(Boolean).join(" → "), needed: true, user: st.handledBy === "external_agent" ? st.agentAccountCode : st.userName, state: doneAt(`stage-${st.id}`), external: st.handledBy === "external_agent", office: st.handledBy === "external_agent" ? st.agentAccountName : st.branchName })),
    side("receiving", tt("receiving", "Receiving"), form.entry_border_port_name)
  ];
  const customsBody = (
    <ul data-testid="report-customs" className="m-0 list-none divide-y divide-slate-100 p-0 text-xs dark:divide-slate-800">
      {customs.map((c, i) => (
        <li key={i} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
          <div className="min-w-0"><p className="m-0 font-bold text-slate-900 dark:text-white">{c.country || "—"} <span className="font-medium text-slate-500 dark:text-slate-400">{c.title}</span></p><p className="m-0 mt-0.5 text-slate-500 dark:text-slate-400">{c.port || "—"}</p></div>
          <div className="text-end">{c.needed ? <><p className="m-0 font-semibold text-slate-900 dark:text-white">{c.office || tt("not_chosen", "Not chosen yet")}</p><p className="m-0 mt-0.5 text-slate-500 dark:text-slate-400">{[c.external ? tt("other_office", "Other Office") : tt("our_office", "Our Office"), c.user].filter(Boolean).join(", ")}</p>{!c.external && c.state && <p className={`m-0 mt-0.5 font-semibold ${c.state === "completed" ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>{c.state === "completed" ? tt("work_completed", "Work completed") : tt("work_sent", "Work sent")}</p>}</> : <p className="m-0 text-slate-500">{tt("no_customs_work", "No customs work")}</p>}</div>
        </li>
      ))}
    </ul>
  );

  const stages = [["route", tt("work_route", "Customer & route")], ["truck", tt("work_truck", "Truck & loading")], ["goods", tt("work_goods", "Goods entry")], ["review", tt("work_review", "Check & submit")]] as const;
  const workBody = (
    <dl data-testid="report-work" className="m-0 grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
      {stages.map(([key, label], n) => {
        // work not sent on stays with whoever had the step before it
        const holder = stages.slice(1, n + 1).map(([k]) => form.sent_to?.[k]).filter(Boolean).at(-1);
        const reached = n <= (step === 1 ? 0 : step - 2) || Boolean(key !== "route" && form.sent_to?.[key]);
        return <div key={key} className="flex items-start justify-between gap-3"><dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt><dd className="m-0 text-end font-semibold text-slate-900 dark:text-white">{reached ? [holder?.userName || userName || "—", holder?.branchName].filter(Boolean).join(", ") : "—"}</dd></div>;
      })}
    </dl>
  );

  const sections: Array<{ id: Section; name: string; icon: typeof Truck; count?: number; edit?: 1 | 2 | 3 | 4; body: ReactNode }> = [
    { id: "goods", name: tt("goods", "Goods"), icon: Boxes, count: goods.length, edit: 4, body: goodsBody },
    { id: "truck", name: tt("transport", "Transport"), icon: Truck, edit: 3, body: truckBody },
    { id: "customs", name: tt("customs", "Customs"), icon: Landmark, edit: 1, body: customsBody },
    { id: "bills", name: tt("expense_bills", "Expense Bills"), icon: Receipt, count: bills.length, body: <CustomerOrderExpenseBills lang={lang} form={form} orderId={orderId} onBills={onBills} onAddOther={onAddOther} /> },
    { id: "work", name: tt("work_with_short", "Work"), icon: UserCheck, edit: 2, body: workBody }
  ];
  const editButton = (s: (typeof sections)[number]) => s.edit && <button type="button" onClick={() => onEdit(s.edit!)} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800"><Pencil className="h-3 w-3" />{tt("edit", "Edit")}</button>;
  const card = "rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";

  if (stacked) return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
      {sections.map((s) => (
        <section key={s.id} data-testid={`review-${s.id}`} className={`${card} min-w-0 p-3.5 ${s.id === "goods" ? "lg:col-span-2" : ""}`}>
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800"><h3 className="m-0 flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white"><s.icon className="h-4 w-4 text-blue-700 dark:text-blue-400" />{s.name}</h3>{editButton(s)}</div>
          {s.body}
        </section>
      ))}
    </div>
  );
  const open = sections.find((s) => s.id === tab) ?? sections[0];
  return (
    <section data-testid="other-details" className={card}>
      <div className="flex items-center gap-1 border-b border-slate-200 px-2 pt-2 dark:border-slate-800">
        <div role="tablist" aria-label={tt("other_details", "Other Details")} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {sections.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === open.id} data-testid={`tab-${s.id}`} onClick={() => setTab(s.id)}
              className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-bold ${s.id === open.id ? "border-blue-700 text-blue-800 dark:border-blue-400 dark:text-blue-300" : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400"}`}>
              <s.icon className="h-3.5 w-3.5" />{s.name}{s.count ? <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">{s.count}</span> : null}
            </button>
          ))}
        </div>
        {editButton(open)}
      </div>
      <div role="tabpanel" className="p-3.5">{open.body}</div>
    </section>
  );
}
