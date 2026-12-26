import { t } from "@/lib/i18n/ui";
import { SHIP_ROUTES, mainMode, routeOf, sameRoute, type ShipRoute } from "@/lib/purchases/booking-steps";
import { orderWays } from "@/lib/clearing/transport-plan";
import type { OptionKind } from "@/lib/master-data/option-masters-client";

type StageOperation = "import" | "transit" | "re_export";
/** never: straight from loading to the final destination. always: a country in between. ask: the user says Yes or No. */
export type TransitRule = "never" | "always" | "ask";
type Scenario = { value: string; transit: TransitRule; stage?: StageOperation };
type Flow = { scenarios: Scenario[]; optionKind: OptionKind; hint: string };

/** What each Operation Type offers on the customer order. The first scenario is the usual one. */
export const OPERATION_FLOWS: Record<string, Flow> = {
  import: { optionKind: "order_type_import", hint: "Goods arrive from another country and we clear them at our port or border", scenarios: [
    { value: "Import Only", transit: "never" }, { value: "Import → Re-export", transit: "always", stage: "re_export" }, { value: "Port to Warehouse", transit: "never" }, { value: "Border Clearance", transit: "never" }, { value: "Cross Stuffing", transit: "ask" }] },
  export: { optionKind: "order_type_export", hint: "Goods bought in our country go out to another country", scenarios: [
    { value: "Export Only", transit: "never" }, { value: "Export with Transit", transit: "always" }, { value: "Warehouse to Port", transit: "never" }, { value: "Border Clearance", transit: "never" }, { value: "Cross Stuffing", transit: "ask" }] },
  transit: { optionKind: "order_type_transit", hint: "Goods pass through a country, by our office or another office there", scenarios: [
    { value: "Transit Corridor", transit: "always" }, { value: "Cross Stuffing", transit: "always" }, { value: "Border Clearance", transit: "always" }] },
  in_transit: { optionKind: "order_type_in_transit", hint: "Goods are already on the way through a country", scenarios: [
    { value: "Transit Corridor", transit: "always" }, { value: "Cross Stuffing", transit: "always" }, { value: "Border Clearance", transit: "always" }] },
  re_export: { optionKind: "order_type_re_export", hint: "Goods that came in go out again to another country", scenarios: [
    { value: "Re-export Only", transit: "never" }, { value: "Import → Re-export", transit: "always", stage: "re_export" }, { value: "Cross Stuffing", transit: "ask" }] },
  domestic: { optionKind: "order_type_domestic", hint: "Goods move inside one country", scenarios: [
    { value: "Port to Warehouse", transit: "never" }, { value: "Warehouse to Warehouse", transit: "never" }] }
};

/** The rule of the ticked scenario. A name the users added themselves asks, except where the operation itself is transit. */
export const scenarioRule = (operation: string | null | undefined, scenario: string | null | undefined): { transit: TransitRule; stage: StageOperation } => {
  const op = String(operation || "import");
  const found = operationFlow(op).scenarios.find((s) => s.value === scenario);
  return { transit: found?.transit ?? (op === "transit" || op === "in_transit" ? "always" : "ask"), stage: found?.stage ?? "transit" };
};

export const operationFlow = (operation: string | null | undefined): Flow => OPERATION_FLOWS[String(operation || "import")] ?? OPERATION_FLOWS.import;

const SCENARIO_KEYS: Record<string, string> = {
  "Import → Re-export": "scenario_import_reexport", "Import Only": "scenario_import_only", "Transit Corridor": "scenario_transit_corridor",
  "Cross Stuffing": "scenario_cross_stuffing", "Port to Warehouse": "scenario_port_to_warehouse", "Border Clearance": "scenario_border_clearance",
  "Export Only": "scenario_export_only", "Export with Transit": "scenario_export_transit", "Warehouse to Port": "scenario_warehouse_to_port", "Re-export Only": "scenario_reexport_only", "Warehouse to Warehouse": "scenario_warehouse_to_warehouse"
};
export const scenarioLabel = (lang: string, value: string | null | undefined) => (value ? t(lang as never, `com.${SCENARIO_KEYS[value] ?? "scenario"}`, value === "" ? "—" : value) : "—");


/** Points every order must take from the Loading & Receiving master: both countries, and the entry and exit of each border crossed. */
export function missingRoutePoints(lang: string, form: any): string[] {
  const tt = (key: string, fb: string) => t(lang as never, `com.${key}`, fb);
  const stages: any[] = Array.isArray(form.intermediate_stages) ? form.intermediate_stages : [];
  const out: string[] = [];
  if (!form.loading_country_id) out.push(tt("loading_country_title", "Loading Country (Origin)"));
  if (!form.receiving_country_id) out.push(tt("receiving_country_title", "Receiving Country (Destination)"));
  // inside one country nothing crosses a border
  if (!stages.length && form.loading_country_id && form.loading_country_id === form.receiving_country_id) return out;
  if (!form.exit_border_port_name && !form.loading_port_name) out.push(tt("need_loading_exit", "Loading: exit port / border"));
  stages.forEach((st, i) => {
    const name = st.countryName || `${tt("transit_card_title", "Transit")} ${i + 1}`;
    if (!st.countryId) out.push(`${name}: ${tt("country_lbl", "Country")}`);
    if (!st.entryPoint) out.push(`${name}: ${tt("need_entry", "entry port / border")}`);
    if (!st.exitPoint) out.push(`${name}: ${tt("need_exit", "exit port / border")}`);
  });
  if (!form.entry_border_port_name && !form.destination_port_name) out.push(tt("need_receiving_entry", "Receiving: entry port / border"));
  return out;
}

/** The master's ways of travel (Settings → Loading Types) and the order's own mode names. */
export const ORDER_MODE = { "By Sea": "by_sea", "By Road": "by_road", "By Train": "by_rail", "By Air": "by_air" } as const;
/** The order's transport fields, as the shared Ship Type drop-down reads them. */
export const orderShipForm = (form: any): Record<string, unknown> => ({
  // a type with two ways is known by its main one; transport_mode is then the way the goods start with
  shippingMode: form.ship_modes?.length > 1 ? mainMode(form.ship_modes) : Object.entries(ORDER_MODE).find(([, v]) => v === (form.transport_mode || "by_road"))?.[0],
  shipRoute: form.ship_route, shipModes: form.ship_modes, hasTransit: form.intermediate_stages?.length ? "yes" : "no"
});
/** Name of a type on the order. A single direct way reads "By Sea Only", so it is not mistaken for one with a country in between. */
export const orderShipTypeLabel = (lang: string, r: ShipRoute): string => {
  const built = SHIP_ROUTES.find((x) => sameRoute(x.name, r.name));
  if (!built?.key) return r.name;
  const name = built.name === "By Sea" ? t(lang as never, "pbk.ship_sea", "By Sea") : t(lang as never, `pbk.${built.key}`, built.name);
  return !built.transit && built.modes.length === 1 && !r.transit ? t(lang as never, "com.way_only", "{way} Only").replace("{way}", name) : name;
};
export const orderShipRouteLabel = (lang: string, form: any): string => {
  // with countries in between, the ways one after the other as they are really travelled
  if (form.intermediate_stages?.length) {
    const names: Record<string, string> = { by_road: t(lang as never, "com.opt_road_full", "By Road"), by_sea: t(lang as never, "com.opt_sea_full", "By Sea"), by_air: t(lang as never, "com.opt_air_full", "By Air"), by_rail: t(lang as never, "com.opt_rail_full", "By Rail") };
    return orderWays(form).filter((w, i, all) => w !== all[i - 1]).map((w) => names[w]).join(" → ");
  }
  const now = routeOf(orderShipForm(form));
  // By Train and By Air have no transit type of their own in the master
  return orderShipTypeLabel(lang, { ...now, transit: Boolean(form.intermediate_stages?.length) });
};

/** Which types of the master fit the ticked scenario. */
export const shipTypeFits = (rule: TransitRule) => (r: ShipRoute): boolean => {
  const builtIn = SHIP_ROUTES.some((x) => sameRoute(x.name, r.name));
  if (rule === "never") return !r.transit && (r.modes.length === 1 || !builtIn);
  if (rule === "always") return r.transit || r.modes.length > 1 || !SHIP_ROUTES.some((x) => x.transit && x.modes.length === 1 && x.modes[0] === r.modes[0]);
  return true;
};

/** The office named at an end of the route also does its leg: loading for a direct route, receiving for the last leg after a transit country. */
export function withLegOffices<L extends object>(form: any, legs: L[]): L[] {
  if (!legs?.length) return legs;
  const side = legs.length === 1 ? "loading" : "receiving";
  const external = form[`${side}_customs_handled_by`] === "external_agent";
  const office = external
    ? { handlerType: "external_partner", partnerType: "clearing_agent", partnerAccountId: form[`${side}_customs_agent_account_id`] || "", partnerName: form[`${side}_customs_agent_account_name`] || "", branchId: "", branchName: "" }
    : { handlerType: "our_branch", partnerAccountId: "", partnerName: "", branchId: form[`${side}_customs_branch_id`] || "", branchName: form[`${side}_customs_branch_name`] || "" };
  return legs.map((l, i) => ({ ...l, ...(i === legs.length - 1 ? office : {}), insuranceRequired: Boolean(form.cargo_insurance) }));
}
