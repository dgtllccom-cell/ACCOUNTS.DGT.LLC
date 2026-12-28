/* eslint-disable @typescript-eslint/no-explicit-any -- app_settings is reached through the untyped admin client, as in the print designs route */
import { ENTRY_FIELDS_SETTING, cleanSetup, type EntrySetup } from "@/lib/clearing/entry-fields";
import type { CustomsForm } from "@/lib/clearing/customs-entries";
import { STARTING_NAMES, newNumberKey, type NumberName } from "@/lib/clearing/customs-numbers";
import { withKeyedLock } from "@/lib/db/keyed-lock";
import { withReadPg } from "@/lib/db/local-postgres";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Read straight from the database, as the entries themselves are. Where the settings table does not exist there is no setting; any other failure is not hidden, or a save would drop own fields. */
async function readRow(): Promise<{ id: string | null; setup: EntrySetup }> {
  const rows = await withReadPg(async (sql) => {
    const [at] = await sql`select to_regclass('public.app_settings') is not null as ok`;
    return at?.ok ? await sql`select id, setting_value from public.app_settings where setting_key = ${ENTRY_FIELDS_SETTING} limit 1` : [];
  }) as unknown as Array<{ id: string; setting_value: unknown }>;
  let value: unknown = rows[0]?.setting_value ?? null;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { value = null; } }
  return { id: rows[0]?.id ?? null, setup: cleanSetup(value) };
}
export const readEntrySetup = async (): Promise<EntrySetup> => (await readRow()).setup;
export async function saveEntrySetup(setup: EntrySetup): Promise<EntrySetup> {
  const row = await readRow(), table = (createSupabaseAdminClient() as any).from("app_settings"), value = JSON.stringify(setup);
  const res = row.id ? await table.update({ setting_value: value, updated_at: new Date().toISOString() }).eq("id", row.id) : await table.insert({ setting_key: ENTRY_FIELDS_SETTING, setting_value: value });
  if (res.error) throw new Error(res.error.message);
  return setup;
}

/** "+ New" in an entry: one more name for its country, in the form it was missing in. A name that stands there already is given back; a name of another form is opened for this one. */
export const addNumberName = (name: string, country: string, form: CustomsForm): Promise<NumberName> => withKeyedLock(`setting:${ENTRY_FIELDS_SETTING}`, async () => {
  const setup = await readEntrySetup(), all = setup.names ?? STARTING_NAMES, same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase(), was = all.find((x) => same(x.country, country) && same(x.name, name));
  // the country's first own name: the general ones go with it, or they would be gone from its entries
  const first = !all.some((x) => same(x.country, country)) ? all.filter((x) => !x.country).map((x) => ({ ...x, key: newNumberKey(), country })) : [];
  const made: NumberName = was ? { ...was, forms: !was.forms.length || was.forms.includes(form) ? was.forms : [...was.forms, form], ways: [] } : { key: newNumberKey(), name, country, forms: [form], ways: [] };
  await saveEntrySetup(cleanSetup({ ...setup, names: was ? all.map((x) => (x.key === was.key ? made : x)) : [...all, ...first, made] }));
  return made;
});
