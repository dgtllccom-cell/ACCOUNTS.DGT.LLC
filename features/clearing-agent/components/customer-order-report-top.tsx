"use client";

import type { ReactNode } from "react";
import { ClipboardList, Flag, Plane, Printer, Route, Ship, Train, Truck, User } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { orderShipRouteLabel, scenarioLabel } from "@/lib/clearing/customer-order-flows";

type Fact = [string, ReactNode];
const text = (v: unknown) => { const s = String(v ?? "").trim(); return s || "—"; };
const words = (v: unknown) => { const s = text(v).replace(/^up_/, "").replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };

function FactCard({ icon, title, menu, facts, testId }: { icon: ReactNode; title: string; menu: ReactNode; facts: Fact[]; testId: string }) {
  return (
    <section data-testid={testId} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white">{icon}{title}</h3>
        {menu}
      </div>
      <dl className="m-0 space-y-1.5 text-xs">
        {(facts.some(([, v]) => v !== "—") ? facts.filter(([, v]) => v !== "—") : facts).map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="m-0 min-w-0 break-words text-end font-semibold text-slate-900 dark:text-slate-100">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const WAY = { by_sea: Ship, by_air: Plane, by_rail: Train, by_road: Truck } as const;

/** Third card: loading, every country in between and receiving, one under the other in travel order, with the final destination last. */
function RouteCard({ lang, form, menu }: { lang: string; form: any; menu: ReactNode }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const stages: any[] = form.intermediate_stages || [];
  const line = (...v: unknown[]) => v.filter(Boolean).join(", ");
  const stops: Array<{ title: string; place: unknown; where?: string; facts: Array<[string, unknown]>; next?: string }> = [
    { title: tt("loading_stop", "Loading"), place: form.loading_country_name, next: form.transport_mode || "by_road",
      where: line(form.loading_place, form.loading_date), facts: [[tt("exit", "Exit"), line(form.exit_border_port_name, form.loading_gate_name)]] },
    ...stages.map((st) => ({ title: st.operation === "re_export" ? tt("reexport_short", "Import & Re-export") : st.operation === "import" ? tt("opt_import", "Import") : tt("transit_card_title", "Transit"), place: st.countryName, next: st.onwardMode || "by_road",
      where: text(st.arrivalDate).replace("—", ""), facts: [[tt("entry", "Entry"), st.entryPoint], [tt("exit", "Exit"), st.exitPoint]] as Array<[string, unknown]> })),
    { title: tt("receiving", "Receiving"), place: form.receiving_country_name, where: line(form.receiving_place, form.receiving_date), facts: [[tt("entry", "Entry"), line(form.entry_border_port_name, form.receiving_gate_name)]] }
  ];
  const city = [form.final_destination_city || form.destination_city || form.receiving_place, form.final_destination_city_code && `(${form.final_destination_city_code})`].filter(Boolean).join(" ");
  return (
    <section data-testid="report-route" className="rounded-xl border border-slate-200 bg-white p-3.5 sm:col-span-2 xl:col-span-1 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white"><Route className="h-4 w-4 text-blue-700 dark:text-blue-400" />{tt("route_card", "Movement & Route")}</h3>
        {menu}
      </div>
      <ol className="m-0 list-none p-0 text-xs">
        {stops.map((stop, i) => {
          const Way = WAY[(stop.next || "by_road") as keyof typeof WAY] ?? Truck;
          return (
            <li key={i} className="relative ps-7">
              {stop.next && <span aria-hidden className="absolute bottom-0 start-[9px] top-5 w-0.5 bg-slate-200 dark:bg-slate-700" />}
              <span className={`absolute start-0 top-0 grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white ${i === 0 ? "bg-blue-600" : stop.next ? "bg-amber-600" : "bg-emerald-600"}`}>{i + 1}</span>
              <p className="m-0 font-bold leading-5 text-slate-900 dark:text-white">{text(stop.place)} <span className="font-medium text-slate-500 dark:text-slate-400">{stop.title}</span></p>
              {stop.where && <p className="m-0 text-slate-600 dark:text-slate-300">{stop.where}</p>}
              {stop.facts.filter(([, v]) => text(v) !== "—").map(([k, v]) => <p key={k} className="m-0 mt-0.5 break-words leading-snug text-slate-900 dark:text-slate-100"><span className="text-slate-500 dark:text-slate-400">{k}: </span><span className="font-semibold">{text(v)}</span></p>)}
              {stop.next ? <p className="m-0 flex items-center gap-1.5 pb-2 pt-1 font-semibold text-blue-700 dark:text-blue-300"><Way className="h-3.5 w-3.5" />{words(stop.next)}</p> : null}
            </li>
          );
        })}
      </ol>
      <div data-testid="report-destination" className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 p-2.5 text-xs dark:bg-emerald-950/40">
        <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-300" />
        <p className="m-0 min-w-0 break-words"><b className="block text-emerald-900 dark:text-emerald-200">{tt("final_destination", "Final Destination")}</b><span className="font-semibold text-slate-800 dark:text-slate-200">{[form.final_destination_address || form.final_delivery_location, city, form.final_destination_state, form.receiving_country_name].filter(Boolean).join(", ") || "—"}</span></p>
      </div>
    </section>
  );
}

/** Top of the live report: the order at a glance, then the customer's full record and the order's own facts. */
export function CustomerOrderReportTop({ lang, form, customer, account, menu, routeMenu, title, onPrint }: { lang: string; form: any; customer?: any; account?: any; menu: () => ReactNode; routeMenu: () => ReactNode; title?: string; onPrint: () => void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const goods: any[] = (form.goods_items || []).filter((g: any) => String(g.goodsName || "").trim());
  const packages = goods.reduce((n, g) => n + (Number(g.quantity) || 0), 0);
  const gross = goods.reduce((n, g) => n + (Number(g.grossWeight || g.totalKg) || 0), 0);
  const name = customer?.customer_name || account?.name || form.customer_name;
  return (
    <>
      <header className="overflow-hidden rounded-xl bg-blue-900 text-white dark:bg-blue-950" data-testid="report-head">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-xs font-medium text-blue-200">{title ?? tt("live_customer_order_report", "Live Customer Order Report")}</p>
            <h2 className="m-0 mt-0.5 break-words text-lg font-bold leading-tight">{text(name)}</h2>
          </div>
          <div className="text-end">
            <p className="m-0 text-xs font-medium text-blue-200">{tt("order_no", "Order No.")}</p>
            <p className="m-0 mt-0.5 font-mono text-base font-bold">{text(form.order_no || form.entry_serial || tt("status_draft", "Draft"))}</p>
          </div>
          <button type="button" onClick={onPrint} data-testid="print-order" className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-xs font-bold text-blue-900 hover:bg-blue-50">
            <Printer className="h-4 w-4" />{tt("print_or_pdf", "Print / PDF")}
          </button>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        <FactCard testId="report-customer" icon={<User className="h-4 w-4 text-blue-700 dark:text-blue-400" />} title={tt("customer_details_title", "Customer Details")} menu={menu()} facts={[
          [tt("customer", "Customer"), text(name)],
          [tt("account_no", "Account No."), text(account?.code || customer?.person_code)],
          [tt("company", "Company"), text(customer?.company_name)],
          [tt("contact_person", "Contact Person"), text(customer?.contact_person)],
          [tt("phone", "Phone"), text(customer?.mobile || customer?.whatsapp || customer?.phone)],
          [tt("email", "Email"), text(customer?.email)],
          [tt("address", "Address"), text([customer?.address, customer?.city_name, customer?.country_name].filter(Boolean).join(", "))],
          [tt("trn_tax_no", "TRN / Tax"), text(customer?.tax_number || customer?.trn)],
          [tt("current_balance", "Balance"), account ? `${Number(account.current_balance || 0).toLocaleString()} ${account.currency || ""}`.trim() : "—"]
        ]} />
        <FactCard testId="report-order" icon={<ClipboardList className="h-4 w-4 text-blue-700 dark:text-blue-400" />} title={tt("order_details_title", "Order Details")} menu={menu()} facts={[
          [tt("order_type", "Order Type"), form.movement_scenario ? `${words(form.operation_type || "import")}: ${scenarioLabel(lang, form.movement_scenario)}` : "—"],
          [tt("transport_mode_col", "Transport Mode"), form.movement_scenario ? orderShipRouteLabel(lang, form) : "—"],
          [tt("country_serial", "Country Serial"), text(form.country_serial)],
          [tt("branch_serial", "Branch Serial"), text(form.branch_serial)],
          [tt("entry_serial", "Entry Serial"), text(form.entry_serial)],
          [tt("loading_date", "Loading Date"), text(form.loading_date)],
          [tt("receiving_date", "Receiving Date"), text(form.receiving_date)],
          [tt("service_type_col", "Service Type"), words(form.service_type)],
          [tt("cargo_type_col", "Cargo Type"), words(form.cargo_type)],
          [tt("incoterms_col", "Incoterms"), text(form.incoterms)],
          [tt("total_packages_col", "Total Packages"), packages ? packages.toLocaleString() : "—"],
          [tt("total_gross_weight_col", "Total Gross Weight"), gross ? `${gross.toLocaleString()} kg` : "—"]
        ]} />
        <RouteCard lang={lang} form={form} menu={routeMenu()} />
      </div>
    </>
  );
}
