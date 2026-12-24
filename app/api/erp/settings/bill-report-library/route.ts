/* eslint-disable @typescript-eslint/no-explicit-any -- app_settings is reached through the untyped admin client, as in admin/dashboard-settings */
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  BILL_REPORT_LIBRARY_KEY,
  addToLibrary,
  isBillReportKind,
  normalizeReportText,
  parseLibrary,
  type BillReportEntry,
} from "@/lib/reports/bill-report-library";

async function readLibrary(supabase: any): Promise<BillReportEntry[]> {
  const { data, error } = await supabase.from("app_settings").select("setting_value").eq("setting_key", BILL_REPORT_LIBRARY_KEY).maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return parseLibrary(data?.setting_value ?? null);
}

async function writeLibrary(supabase: any, list: BillReportEntry[]) {
  const value = JSON.stringify(list);
  const { data: existing } = await supabase.from("app_settings").select("id").eq("setting_key", BILL_REPORT_LIBRARY_KEY).maybeSingle();
  const res = existing?.id
    ? await supabase.from("app_settings").update({ setting_value: value, updated_at: new Date().toISOString() }).eq("id", existing.id)
    : await supabase.from("app_settings").insert({ setting_key: BILL_REPORT_LIBRARY_KEY, setting_value: value });
  if (res.error) throw new Error(res.error.message);
}

/** GET ?kind=loading|payment|goods|final — the shared Bill Report Details library (newest first). */
export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const supabase = createSupabaseAdminClient() as any;
    const kind = request.nextUrl.searchParams.get("kind");
    const list = await readLibrary(supabase);
    return apiOk({ entries: isBillReportKind(kind) ? list.filter((e) => e.kind === kind) : list });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { kind, text } — keep a report text for reuse (same text is stored once). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json().catch(() => ({}));
    if (!isBillReportKind(body?.kind)) return apiError("INVALID_KIND", "Report type must be loading, payment, goods or final.", 400);
    const text = normalizeReportText(body?.text);
    if (!text) return apiError("EMPTY_TEXT", "Report text is empty.", 400);
    const supabase = createSupabaseAdminClient() as any;
    const list = await readLibrary(supabase);
    const entry: BillReportEntry = {
      id: randomUUID(),
      kind: body.kind,
      text,
      createdAt: new Date().toISOString(),
      createdBy: session.userId,
      createdByName: session.fullName,
    };
    const next = addToLibrary(list, entry);
    if (next.added) await writeLibrary(supabase, next.list);
    return apiOk({ added: next.added, entry: next.added ? entry : null });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE ?id= — remove a kept text (Super Admin, or the user who kept it). */
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const id = request.nextUrl.searchParams.get("id");
    if (!id) return apiError("MISSING_ID", "id is required.", 400);
    const supabase = createSupabaseAdminClient() as any;
    const list = await readLibrary(supabase);
    const target = list.find((e) => e.id === id);
    if (!target) return apiOk({ removed: false });
    if (!session.isSuperAdmin && target.createdBy !== session.userId) {
      return apiError("FORBIDDEN", "Only Super Admin or the user who saved this text can remove it.", 403);
    }
    await writeLibrary(supabase, list.filter((e) => e.id !== id));
    return apiOk({ removed: true });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH { id, text } — correct a kept text (Super Admin, or the user who kept it). The bills already saved keep their own copy. */
export async function PATCH(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return apiError("MISSING_ID", "id is required.", 400);
    const text = normalizeReportText(body?.text);
    if (!text) return apiError("EMPTY_TEXT", "Report text is empty.", 400);
    const supabase = createSupabaseAdminClient() as any;
    const list = await readLibrary(supabase);
    const target = list.find((e) => e.id === id);
    if (!target) return apiError("NOT_FOUND", "This saved text no longer exists.", 404);
    if (!session.isSuperAdmin && target.createdBy !== session.userId) {
      return apiError("FORBIDDEN", "Only Super Admin or the user who saved this text can edit it.", 403);
    }
    const key = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
    if (list.some((e) => e.id !== id && e.kind === target.kind && key(e.text) === key(text))) {
      return apiError("DUPLICATE", "This text is already saved in this report.", 409);
    }
    await writeLibrary(supabase, list.map((e) => (e.id === id ? { ...e, text } : e)));
    return apiOk({ updated: true });
  } catch (error) {
    return handleApiError(error);
  }
}
