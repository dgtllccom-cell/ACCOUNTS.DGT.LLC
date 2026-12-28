/**
 * The Agent Entry Master Form: the Super Admin decides once which fields each of the four customs forms has. The ERP's own fields can be
 * left out or made mandatory; own fields (a tax, a ticket, a permit) can be added. The form, its table, its check, its total and its print follow.
 */
import { cleanNames, type NumberName } from "@/lib/clearing/customs-numbers";
import { CUSTOMS_FORMS, ENTRY_FIELDS, type CustomsForm, type EntryField } from "@/lib/clearing/customs-entries";

export const ENTRY_FIELDS_SETTING = "clearing_entry_fields";
export type FieldRule = { off?: boolean; must?: boolean };
export type OwnField = { key: string; name: string; type: EntryField["type"]; group: EntryField["group"]; must?: boolean };
export type FormSetup = { rules?: Record<string, FieldRule>; own?: OwnField[] };
export type EntrySetup = Partial<Record<CustomsForm, FormSetup>> & { /** the names of the customs numbers, by country */ names?: NumberName[] };
const TYPES: EntryField["type"][] = ["text", "date", "number"], GROUPS: EntryField["group"][] = ["declaration", "way", "charges"];
export const OWN_KEY = /^x_[a-z0-9]{4,24}$/;

/** Reads a setting from outside: what is not known or not whole is left out. */
export function cleanSetup(input: unknown): EntrySetup {
  const out: EntrySetup = {}, all = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  for (const { id } of CUSTOMS_FORMS) {
    const one = all[id];
    if (!one || typeof one !== "object") continue;
    const rules: Record<string, FieldRule> = {}, own: OwnField[] = [];
    for (const f of ENTRY_FIELDS[id]) {
      const r = one.rules?.[f.key];
      if (!r || typeof r !== "object") continue;
      const next: FieldRule = { ...(r.off === true ? { off: true } : {}), ...(typeof r.must === "boolean" && r.must !== Boolean(f.must) ? { must: r.must } : {}) };
      if (Object.keys(next).length) rules[f.key] = next;
    }
    for (const x of Array.isArray(one.own) ? one.own.slice(0, 40) : []) {
      const name = String(x?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!name || !OWN_KEY.test(String(x?.key)) || !TYPES.includes(x.type) || !GROUPS.includes(x.group) || own.some((y) => y.key === x.key)) continue;
      // a charge is always an amount
      own.push({ key: x.key, name, type: x.group === "charges" ? "number" : x.type, group: x.group, ...(x.must === true ? { must: true } : {}) });
    }
    if (Object.keys(rules).length || own.length) out[id] = { ...(Object.keys(rules).length ? { rules } : {}), ...(own.length ? { own } : {}) };
  }
  const names = cleanNames(all.names);
  if (names) out.names = names;
  return out;
}

/** The fields of a form as they are used now. */
export function fieldsOf(form: CustomsForm, setup?: EntrySetup | null): EntryField[] {
  const s = setup?.[form];
  return [
    ...ENTRY_FIELDS[form].filter((f) => !s?.rules?.[f.key]?.off).map((f) => ({ ...f, must: s?.rules?.[f.key]?.must ?? f.must })),
    ...(s?.own ?? []).map((x): EntryField => ({ ...x, word: "" }))
  ];
}
/** A field that was left out later keeps what was already written in it. */
export const keepHidden = (fields: EntryField[], before: Record<string, string> | undefined, now: Record<string, string>): Record<string, string> => ({ ...Object.fromEntries(Object.entries(before ?? {}).filter(([k]) => !fields.some((f) => f.key === k) && !["currency", "remarks", "numbers"].includes(k))), ...now });
