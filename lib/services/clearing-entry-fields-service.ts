/* eslint-disable @typescript-eslint/no-explicit-any -- app_settings is reached through the untyped admin client, as in the print designs route */
import { ENTRY_FIELDS_SETTING, cleanSetup, type EntrySetup } from "@/lib/clearing/entry-fields";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function readRow(): Promise<{ id: string | null; setup: EntrySetup }> {
  const { data, error } = await (createSupabaseAdminClient() as any).from("app_settings").select("id, setting_value").eq("setting_key", ENTRY_FIELDS_SETTING).maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  let value: unknown = data?.setting_value ?? null;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { value = null; } }
  return { id: data?.id ?? null, setup: cleanSetup(value) };
}
export const readEntrySetup = async (): Promise<EntrySetup> => (await readRow()).setup;
export async function saveEntrySetup(setup: EntrySetup): Promise<EntrySetup> {
  const row = await readRow(), table = (createSupabaseAdminClient() as any).from("app_settings"), value = JSON.stringify(setup);
  const res = row.id ? await table.update({ setting_value: value, updated_at: new Date().toISOString() }).eq("id", row.id) : await table.insert({ setting_key: ENTRY_FIELDS_SETTING, setting_value: value });
  if (res.error) throw new Error(res.error.message);
  return setup;
}
