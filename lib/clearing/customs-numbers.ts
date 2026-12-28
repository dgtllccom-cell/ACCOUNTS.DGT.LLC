/**
 * The numbers of a customs entry (GD, EGM, IGM, barnama, weighbridge slip …). Every country has its own, and at a border, a sea port, an
 * airport and a railway they differ again. Their names are kept in the Agent Entry Master Form; an entry holds as many as were added to it,
 * each with its number and date, in `values.numbers`. A name that `fills` one of the ERP's fields writes that field, so the table, the check
 * before clearing and the print keep reading it there.
 */
import type { CustomsEntry, CustomsForm, EntryField } from "@/lib/clearing/customs-entries";

type Rec = Record<string, any>;
export const NUMBER_WAYS = ["by_road", "by_sea", "by_air", "by_rail"] as const;
export type NumberWay = (typeof NUMBER_WAYS)[number];
const FORMS: CustomsForm[] = ["import", "export", "down_transit", "up_transit"];
/** `forms` and `ways` empty: all of them. `country` is the ISO code (PK, AE …), never the name, which changes with the language; empty: every country that has no names of its own. */
export type NumberName = { key: string; name: string; country: string; forms: CustomsForm[]; ways: NumberWay[]; /** the main declaration number of this country */ main?: boolean; fills?: string };
export type CustomsNumber = { key: string; name: string; no: string; date: string };

const FILLS = ["manifestNo", "gatePassNo", "permitNo", "bondNo", "exportFormNo"];
const n = (country: string, code: string, name: string, forms: CustomsForm[] = [], ways: NumberWay[] = [], more: Partial<NumberName> = {}): NumberName => ({ key: `n_${code}`, name, country, forms, ways, ...more });
const TRANSIT: CustomsForm[] = ["down_transit", "up_transit"], main = { main: true };
/** What the ERP starts with. The Super Admin changes, adds and removes them in the master form. */
export const STARTING_NAMES: NumberName[] = [
  n("", "any_gd", "Declaration No. (GD)", [], [], main), n("", "any_manifest", "Manifest No.", [], [], { fills: "manifestNo" }),
  n("PK", "pk_gd", "GD No.", [], [], main), n("PK", "pk_barnama", "Barnama No.", [], ["by_road"]), n("PK", "pk_kanta", "Kanta Parchi No."), n("PK", "pk_igm", "IGM No.", ["import", "up_transit"], [], { fills: "manifestNo" }), n("PK", "pk_egm", "EGM No.", ["export", "down_transit"]), n("PK", "pk_gate", "Gate Pass No.", [], [], { fills: "gatePassNo" }), n("PK", "pk_tp", "Transit Permit No.", TRANSIT, [], { fills: "permitNo" }),
  n("AF", "af_decl", "Customs Declaration No.", [], [], main), n("AF", "af_barnama", "Barnama No.", [], ["by_road"]), n("AF", "af_kanta", "Kanta Parchi No."), n("AF", "af_t1", "T1 Transit No.", TRANSIT, [], { fills: "permitNo" }),
  n("AE", "ae_boe", "Bill of Entry No.", [], [], main), n("AE", "ae_do", "Delivery Order No.", ["import"]), n("AE", "ae_manifest", "Manifest No.", [], [], { fills: "manifestNo" }), n("AE", "ae_exit", "Exit / Entry Certificate No.", ["export", ...TRANSIT]),
  n("IN", "in_boe", "Bill of Entry No.", ["import", ...TRANSIT], [], main), n("IN", "in_sb", "Shipping Bill No.", ["export"], [], main), n("IN", "in_igm", "IGM No.", ["import", "up_transit"], [], { fills: "manifestNo" }), n("IN", "in_egm", "EGM No.", ["export", "down_transit"])
];

export const NUMBER_KEY = /^n_[a-z0-9_]{2,40}$/;
export const newNumberKey = () => `n_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const line = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Reads the names from outside; `undefined` when none were ever set, then the starting names count. */
export function cleanNames(input: unknown): NumberName[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const out: NumberName[] = [];
  for (const x of input.slice(0, 2000)) {
    const name = line(x?.name, 60), country = String(x?.country ?? "").trim().toUpperCase();
    if (!name || !/^([A-Z]{2})?$/.test(country) || !NUMBER_KEY.test(String(x?.key)) || out.some((y) => y.key === x.key)) continue;
    const forms = FORMS.filter((f) => Array.isArray(x.forms) && x.forms.includes(f)), ways = NUMBER_WAYS.filter((w) => Array.isArray(x.ways) && x.ways.includes(w));
    out.push({ key: x.key, name, country, forms: forms.length === FORMS.length ? [] : forms, ways: ways.length === NUMBER_WAYS.length ? [] : ways, ...(x.main === true ? { main: true } : FILLS.includes(x.fills) ? { fills: x.fills } : {}) });
  }
  return out;
}

/** The names an entry can choose from: those of its country, for its form and the way the goods come. */
export function namesFor(names: NumberName[] | undefined, country: string, form: CustomsForm, way?: NumberWay): NumberName[] {
  const all = names ?? STARTING_NAMES, own = all.filter((x) => x.country && x.country === country);
  return (own.length ? own : all.filter((x) => !x.country)).filter((x) => (!x.forms.length || x.forms.includes(form)) && (!way || !x.ways.length || x.ways.includes(way))).sort((a, b) => Number(Boolean(b.main)) - Number(Boolean(a.main)));
}
/** One more name for a country. A name that stands there already is only opened for the form it was missing in. A country's first own name takes the general ones along, or they would be gone from its entries. */
export function withName(names: NumberName[] | undefined, name: string, country: string, form?: CustomsForm): { names: NumberName[]; made: NumberName } {
  const all = names ?? STARTING_NAMES, was = all.find((x) => x.country === country && x.name.toLowerCase() === name.toLowerCase());
  const first = country && !all.some((x) => x.country === country) ? all.filter((x) => !x.country && x.name.toLowerCase() !== name.toLowerCase()).map((x, i) => ({ ...x, key: `${newNumberKey()}${i}`, country })) : [];
  const made: NumberName = was ? { ...was, forms: !was.forms.length || !form || was.forms.includes(form) ? was.forms : [...was.forms, form], ways: [] } : { key: newNumberKey(), name, country, forms: form ? [form] : [], ways: [] };
  return { names: was ? all.map((x) => (x.key === was.key ? made : x)) : [...all, ...first, made], made };
}
export type CountryCode = { id: string; name: string; iso2: string; currency: string };
/** The country of a customs place as its code: by the record the order points to, else by the name it carries. */
export function codeOfPlace(o: Rec, key: string, countries: readonly CountryCode[]): string {
  const stage = ((o.intermediate_stages ?? []) as Rec[]).find((x) => `stage-${x.id}` === key), id = stage ? stage.countryId : o[`${key}_country_id`], name = String((stage ? stage.countryName : o[`${key}_country_name`]) ?? "").trim().toLowerCase();
  return ((id && countries.find((c) => c.id === id)) || countries.find((c) => name && c.name.trim().toLowerCase() === name))?.iso2 ?? "";
}
/** How the goods reach a customs place of the order; at the loading place, how they leave it. */
export function wayOfPlace(o: Rec, key: string): NumberWay {
  const stages: Rec[] = o.intermediate_stages ?? [], i = stages.findIndex((s) => `stage-${s.id}` === key);
  const way = key === "receiving" ? (stages.length ? stages.at(-1)!.onwardMode : o.transport_mode) : i > 0 ? stages[i - 1].onwardMode : o.transport_mode;
  return NUMBER_WAYS.includes(way) ? way : "by_road";
}

export function cleanNumbers(input: unknown): CustomsNumber[] {
  let list = input;
  if (typeof list === "string") { try { list = JSON.parse(list); } catch { return []; } }
  return (Array.isArray(list) ? list : []).slice(0, 40).map((x) => ({ key: NUMBER_KEY.test(String(x?.key)) ? String(x.key) : "", name: line(x?.name, 60), no: line(x?.no, 80), date: /^\d{4}-\d{2}-\d{2}$/.test(String(x?.date)) && !Number.isNaN(Date.parse(x.date)) ? String(x.date) : "" })).filter((x) => x.name && x.no);
}
/** The numbers of an entry. One written before the numbers had their own list shows what stands in its fields. */
export function numbersOf(values: Rec, names: readonly NumberName[]): CustomsNumber[] {
  if (values.numbers) return cleanNumbers(values.numbers);
  const m = names.find((x) => x.main), out: CustomsNumber[] = values.declarationNo ? [{ key: m?.key ?? "", name: m?.name ?? "Declaration No. (GD)", no: values.declarationNo, date: values.declarationDate ?? "" }] : [];
  for (const x of names) if (x.fills && values[x.fills]) out.push({ key: x.key, name: x.name, no: values[x.fills], date: "" });
  return out;
}
const filled = (names: readonly NumberName[]) => [...new Set(names.flatMap((x) => (x.main ? ["declarationNo", "declarationDate"] : x.fills ? [x.fills] : [])))];
/** Fields that are written through the numbers are not asked a second time. */
export const besideNumbers = (fields: EntryField[], names: readonly NumberName[]) => { const skip = filled(names); return fields.filter((f) => !skip.includes(f.key)); };
/** The values with the numbers in them, and with the fields the numbers stand for. */
export function withNumbers(values: Record<string, string>, numbers: readonly CustomsNumber[], names: readonly NumberName[]): Record<string, string> {
  const out = { ...values, numbers: numbers.length ? JSON.stringify(numbers) : "" };
  for (const k of filled(names)) out[k as keyof typeof out] = "";
  for (const x of numbers) {
    const name = names.find((y) => y.key === x.key);
    if (name?.main && !out["declarationNo" as keyof typeof out]) Object.assign(out, { declarationNo: x.no, declarationDate: x.date });
    else if (name?.fills && !out[name.fills as keyof typeof out]) Object.assign(out, { [name.fills]: x.no });
  }
  return out;
}
export const entryNumbers = (e: CustomsEntry | undefined) => cleanNumbers(e?.values?.numbers);
