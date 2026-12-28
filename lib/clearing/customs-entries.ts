/**
 * The four customs forms of the Clearing Agent. Every customs place of an order goes to one of them: the sender chooses it, and until
 * then the place itself says which one it is. What the agent writes stays with the order (`customs_entries`), one entry for each place.
 */
import { officeChoiceMark, officeChosen, officePlaces, type OfficeTask } from "@/lib/clearing/office-work";
import { cleanNumbers } from "@/lib/clearing/customs-numbers";
import { orderStages } from "@/lib/clearing/order-stages";
import { transportPlan, type Carrier } from "@/lib/clearing/transport-plan";

type Rec = Record<string, any>;
export type CustomsForm = "import" | "export" | "down_transit" | "up_transit";
export type EntryStatus = "submitted" | "under_inspection" | "rejected" | "cleared";
export const ENTRY_STATUSES: EntryStatus[] = ["submitted", "under_inspection", "rejected", "cleared"];
export type CustomsEntry = { form: CustomsForm; status: EntryStatus; serials?: { superAdmin: string; country: string; branch: string; entry: string }; values: Record<string, string>; savedBy?: string; savedAt?: string; clearedBy?: string; clearedAt?: string };

export const CUSTOMS_FORMS: Array<{ id: CustomsForm; href: string; key: string; name: string; prefix: string }> = [
  { id: "import", href: "/dashboard/clearing-agent/import-customs-entry", key: "cf_import", name: "Import Customs Entry", prefix: "CIM" },
  { id: "export", href: "/dashboard/clearing-agent/export-customs-entry", key: "cf_export", name: "Export Customs Entry", prefix: "CEX" },
  { id: "down_transit", href: "/dashboard/clearing-agent/down-transit-entry", key: "cf_down", name: "Down Transit Customs Entry", prefix: "CDT" },
  { id: "up_transit", href: "/dashboard/clearing-agent/up-transit-entry", key: "cf_up", name: "Up Transit Customs Entry", prefix: "CUT" }
];
export const isCustomsForm = (v: unknown): v is CustomsForm => CUSTOMS_FORMS.some((f) => f.id === v);
export const customsForm = (id: CustomsForm) => CUSTOMS_FORMS.find((f) => f.id === id)!;
export const customsLink = (form: CustomsForm, orderId: string, key: string) => `${customsForm(form).href}?work=${encodeURIComponent(`${orderId}|${key}`)}`;

/** Goods leave the loading country and enter the receiving one. In between: from a sea port inland is up transit, from inland to a sea port is down transit. */
export function usualForm(o: Rec, key: string): CustomsForm {
  if (key === "loading") return "export";
  if (key === "receiving") return "import";
  const stages: Rec[] = o.intermediate_stages ?? [], i = stages.findIndex((s) => `stage-${s.id}` === key), s = stages[i];
  if (s?.operation === "import") return "import";
  if (s?.operation === "re_export") return "export";
  const comes = i > 0 ? stages[i - 1].onwardMode : o.transport_mode;
  const inByPort = s?.entryPointType === "port" || comes === "by_sea", outByPort = s?.exitPointType === "port" || s?.onwardMode === "by_sea";
  if (inByPort !== outByPort) return outByPort ? "down_transit" : "up_transit";
  return o.movement_type === "down_transit" ? "down_transit" : "up_transit";
}
export const formOf = (o: Rec, key: string): CustomsForm => (isCustomsForm(o.customs_forms?.[key]) ? o.customs_forms[key] : usualForm(o, key));

export type EntryField = { key: string; word: string; name: string; type: "text" | "date" | "number"; group: "declaration" | "way" | "charges"; /** needed before the goods are cleared */ must?: boolean };
const f = (group: EntryField["group"], type: EntryField["type"], key: string, word: string, name: string, must?: boolean): EntryField => ({ group, type, key, word, name, must });
const DECLARATION = [f("declaration", "text", "declarationNo", "ce_declaration_no", "Declaration No. (GD)", true), f("declaration", "date", "declarationDate", "ce_declaration_date", "Declaration Date", true), f("declaration", "text", "station", "ce_station", "Customs Station", true), f("declaration", "text", "hsCode", "ce_hs", "HS Code"), f("declaration", "number", "value", "ce_value", "Declared Value")];
const TRANSIT = [
  ...DECLARATION, f("declaration", "text", "permitNo", "ce_permit", "Transit Permit No.", true), f("declaration", "text", "bondNo", "ce_bond", "Bond / Guarantee No."), f("declaration", "number", "bondAmount", "ce_bond_amount", "Bond Amount"),
  f("way", "text", "entryPoint", "ce_entry_point", "Entry Port / Border", true), f("way", "date", "entryDate", "ce_entry_date", "Entry Date", true), f("way", "text", "exitPoint", "ce_exit_point", "Exit Port / Border", true), f("way", "date", "lastExitDate", "ce_last_exit", "Must Leave Before"), f("way", "date", "exitDate", "ce_exit_date", "Exit Date", true),
  f("way", "text", "sealNo", "ce_seal", "Seal No."), f("way", "text", "trackerNo", "ce_tracker", "Tracker No."),
  f("charges", "number", "transitFee", "ce_transit_fee", "Transit Fee"), f("charges", "number", "otherCharges", "ce_other", "Other Charges")
];
export const ENTRY_FIELDS: Record<CustomsForm, EntryField[]> = {
  import: [
    ...DECLARATION, f("declaration", "text", "manifestNo", "ce_manifest", "Manifest No. (IGM)"), f("declaration", "text", "invoiceNo", "ce_invoice", "Invoice No."),
    f("way", "text", "blNo", "ce_bl", "BL / Waybill No."), f("way", "text", "containerNo", "ce_container", "Container No."), f("way", "date", "arrivalDate", "ce_arrival", "Arrival Date"), f("way", "text", "gatePassNo", "ce_gate_pass", "Gate Pass No."), f("way", "date", "releaseDate", "ce_release", "Release Date", true),
    f("charges", "number", "duty", "ce_duty", "Customs Duty"), f("charges", "number", "salesTax", "ce_sales_tax", "Sales Tax / VAT"), f("charges", "number", "incomeTax", "ce_income_tax", "Income Tax"), f("charges", "number", "otherCharges", "ce_other", "Other Charges")
  ],
  export: [
    ...DECLARATION, f("declaration", "text", "invoiceNo", "ce_invoice", "Invoice No."), f("declaration", "text", "exportFormNo", "ce_export_form", "Export Form No."), f("declaration", "text", "originNo", "ce_origin", "Origin Certificate No."),
    f("way", "text", "blNo", "ce_bl", "BL / Waybill No."), f("way", "text", "containerNo", "ce_container", "Container No."), f("way", "text", "sealNo", "ce_seal", "Seal No."), f("way", "text", "exitPoint", "ce_exit_point", "Exit Port / Border"), f("way", "date", "exitDate", "ce_exit_date", "Exit Date", true),
    f("charges", "number", "duty", "ce_export_duty", "Export Duty"), f("charges", "number", "otherCharges", "ce_other", "Other Charges")
  ],
  down_transit: TRANSIT, up_transit: TRANSIT
};
const EXTRA = ["currency", "remarks"];
/** `fields`: those of the Agent Entry Master Form (`fieldsOf`); without them the ERP's own */
export const chargesOf = (form: CustomsForm, values: Rec, fields: EntryField[] = ENTRY_FIELDS[form]): number => Math.round(fields.filter((x) => x.group === "charges").reduce((n, x) => n + (Number(values[x.key]) || 0), 0) * 100) / 100;
export const missingToClear = (form: CustomsForm, values: Rec, fields: EntryField[] = ENTRY_FIELDS[form]): EntryField[] => fields.filter((x) => x.must && !String(values[x.key] ?? "").trim());
/** Keeps the fields of this form only, each in its own shape; `wrong` are the ones that cannot be read. */
export function readEntry(form: CustomsForm, input: Rec, fields: EntryField[] = ENTRY_FIELDS[form]): { values: Record<string, string>; wrong: EntryField[] } {
  const values: Record<string, string> = {}, wrong: EntryField[] = [];
  for (const x of fields) {
    const v = String(input[x.key] ?? "").trim().slice(0, 200);
    if (!v) continue;
    if (x.type === "number" ? !(Number(v) >= 0 && Number(v) < 1e13) : x.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) wrong.push(x); else values[x.key] = v;
  }
  for (const k of EXTRA) if (String(input[k] ?? "").trim()) values[k] = String(input[k]).trim().slice(0, k === "currency" ? 3 : 1000);
  const numbers = cleanNumbers(input.numbers);
  if (numbers.length) values.numbers = JSON.stringify(numbers);
  return { values, wrong };
}

export type CustomsWork = {
  key: string; form: CustomsForm; place: string; from: string; to: string; external: boolean; officeName: string; branchId: string; branchName: string; userId: string; userName: string;
  /** given to the agent: when and by whom */
  sentAt?: string; sentBy?: string; sent: boolean; task?: OfficeTask; entry?: CustomsEntry; done: boolean; doneAt?: string; carrier: Carrier;
};
/** Every customs place of the order that has an office, in travel order. */
export function customsWorks(o: Rec): CustomsWork[] {
  const stages = orderStages(o), plan = transportPlan(o);
  return officePlaces(o).flatMap((p, i) => {
    if (!p.needed || !p.place || !officeChosen(p)) return [];
    const stage = stages.find((s) => s.key === `customs-${p.key}`), note = o.office_notes?.[p.key], task = o.office_tasks?.[p.key] as OfficeTask | undefined, entry = o.customs_entries?.[p.key] as CustomsEntry | undefined;
    return [{
      key: p.key, form: formOf(o, p.key), place: p.place, from: stage?.from || "", to: stage?.to || "", external: p.external, officeName: p.external ? p.accountName : p.branchName, branchId: p.branchId, branchName: p.branchName, userId: p.external ? "" : p.userId, userName: p.external ? "" : p.userName,
      sentAt: note?.at, sentBy: note?.by, sent: note?.mark === officeChoiceMark(p) || Boolean(task) || Boolean(entry) || Boolean(stage?.done), task, entry, done: Boolean(stage?.done), doneAt: stage?.at, carrier: plan.find((x) => x.key === `leg-${Math.max(0, i - 1)}`)?.carrier ?? {}
    }];
  });
}
export type WorkState = "new" | EntryStatus;
export const workState = (w: CustomsWork): WorkState => (w.done ? "cleared" : w.entry?.status ?? "new");
/** What the order already knows, so the agent does not write it again. */
export function startValues(o: Rec, w: CustomsWork): Record<string, string> {
  const side = w.key === "loading" || w.key === "receiving" ? w.key : "", hs = [...new Set(((o.goods_items ?? []) as Rec[]).map((g) => String(g.goodsChsCode || "").trim()).filter(Boolean))].join(", "), c = w.carrier;
  return {
    station: (side && (o[`${side}_customs_name`] || o[`${side}_customs_port_border`])) || w.from || "", hsCode: hs, blNo: c.blNo || c.waybillNo || "", containerNo: c.containerNo || "", sealNo: c.sealNo || "",
    entryPoint: w.from, exitPoint: w.form === "export" ? w.from : w.to || w.from, invoiceNo: o.invoice_no || "", ...(w.entry?.values ?? {})
  };
}
