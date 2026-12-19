/* eslint-disable @typescript-eslint/no-explicit-any -- app_settings is reached through the untyped admin client, as in admin/dashboard-settings */
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { addShipType, cleanShipType, parseShipTypes, SHIP_TYPE_LIBRARY_KEY, type ShipTypeEntry } from "@/lib/purchases/ship-type-library";

async function readLibrary(supabase: any): Promise<ShipTypeEntry[]> {
  const { data, error } = await supabase.from("app_settings").select("setting_value").eq("setting_key", SHIP_TYPE_LIBRARY_KEY).maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return parseShipTypes(data?.setting_value ?? null);
}

async function writeLibrary(supabase: any, list: ShipTypeEntry[]) {
  const value = JSON.stringify(list);
  const { data: existing } = await supabase.from("app_settings").select("id").eq("setting_key", SHIP_TYPE_LIBRARY_KEY).maybeSingle();
  const res = existing?.id
    ? await supabase.from("app_settings").update({ setting_value: value, updated_at: new Date().toISOString() }).eq("id", existing.id)
    : await supabase.from("app_settings").insert({ setting_key: SHIP_TYPE_LIBRARY_KEY, setting_value: value });
  if (res.error) throw new Error(res.error.message);
}

/** GET — the loading types saved in Settings, used by every booking and loading form. */
export async function GET() {
  try {
    await requireErpSession();
    return apiOk({ entries: await readLibrary(createSupabaseAdminClient() as any) });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { name, modes, transit } — keep a loading type (the same name is stored once). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const type = cleanShipType(await request.json().catch(() => null));
    if (!type) return apiError("INVALID_SHIP_TYPE", "Write a name and tick at least one way of travel.", 400);
    const supabase = createSupabaseAdminClient() as any;
    const entry: ShipTypeEntry = { ...type, id: randomUUID(), createdAt: new Date().toISOString(), createdBy: session.userId, createdByName: session.fullName };
    const next = addShipType(await readLibrary(supabase), entry);
    if (next.added) await writeLibrary(supabase, next.list);
    return apiOk({ added: next.added, entries: next.list });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE ?id= — Super Admin, or the user who added it. Bookings that use the type keep it. */
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const id = request.nextUrl.searchParams.get("id");
    const supabase = createSupabaseAdminClient() as any;
    const list = await readLibrary(supabase);
    const target = list.find((entry) => entry.id === id);
    if (!target) return apiOk({ entries: list });
    if (!session.isSuperAdmin && target.createdBy !== session.userId) {
      return apiError("FORBIDDEN", "Only Super Admin or the user who added this type can remove it.", 403);
    }
    const entries = list.filter((entry) => entry.id !== id);
    await writeLibrary(supabase, entries);
    return apiOk({ entries });
  } catch (error) {
    return handleApiError(error);
  }
}
