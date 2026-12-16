/* eslint-disable @typescript-eslint/no-explicit-any -- app_settings is reached through the untyped admin client, as in bill-report-library */
import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { FORM_DESIGNS_SETTING, cleanFormDesign, cleanFormDesigns, type FormDesigns } from "@/lib/print-templates/form-design";

async function readRow(supabase: any): Promise<{ id: string | null; designs: FormDesigns }> {
  const { data, error } = await supabase.from("app_settings").select("id, setting_value").eq("setting_key", FORM_DESIGNS_SETTING).maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  let value: unknown = data?.setting_value ?? null;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { value = null; } }
  return { id: data?.id ?? null, designs: cleanFormDesigns(value) };
}

/** GET: the print design of every form (looks only, no business data). `canShare`: this login may change them for everyone. */
export async function GET() {
  try {
    const session = await requireErpSession();
    const { designs } = await readRow(createSupabaseAdminClient() as any);
    return apiOk({ designs, canShare: session.isSuperAdmin === true });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PUT { key, design } keeps one form's design for everyone; design null removes it. Super Admin only. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only Super Admin can change a print design for everyone.", 403);
    const body = await request.json().catch(() => null);
    const key = typeof body?.key === "string" ? body.key.trim() : "";
    if (!key || key.length > 160 || ["__proto__", "constructor", "prototype"].includes(key)) return apiError("INVALID_KEY", "The form name is missing or too long.", 400);
    const design = body.design === null ? null : cleanFormDesign(body.design);
    if (body.design !== null && !design) return apiError("INVALID_DESIGN", "The design is not valid.", 400);

    const supabase = createSupabaseAdminClient() as any;
    const row = await readRow(supabase);
    const next = { ...row.designs };
    if (design) next[key] = design; else delete next[key];
    const value = JSON.stringify(next);
    const res = row.id
      ? await supabase.from("app_settings").update({ setting_value: value, updated_at: new Date().toISOString() }).eq("id", row.id)
      : await supabase.from("app_settings").insert({ setting_key: FORM_DESIGNS_SETTING, setting_value: value });
    if (res.error) throw new Error(res.error.message);
    return apiOk({ designs: next });
  } catch (error) {
    return handleApiError(error);
  }
}
