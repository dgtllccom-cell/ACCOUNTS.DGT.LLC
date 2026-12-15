import { NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rethrowIfNextControlFlow } from "@/lib/api/response";

export async function GET() {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "tax_codes", action: "read" });

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("tax_codes")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Map to camelCase
    const formatted = (data || []).map(r => ({
      id: r.id,
      taxName: r.tax_name,
      taxPct: Number(r.tax_pct),
      countryName: r.country_name,
    }));

    return NextResponse.json(formatted);
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "tax_codes", action: "create" });

    const body = await req.json();
    if (!body.taxName || body.taxPct == null || !body.countryName) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const supabase = createSupabaseAdminClient();

    // The same country / name / percentage must not exist twice.
    const { data: same } = await supabase
      .from("tax_codes")
      .select("id")
      .eq("country_name", String(body.countryName))
      .eq("tax_name", String(body.taxName).trim())
      .eq("tax_pct", Number(body.taxPct))
      .eq("is_active", true)
      .limit(1);
    if (same && same.length > 0) {
      return NextResponse.json({ error: "This tax already exists for this country" }, { status: 409 });
    }

    const { data, error } = await supabase
      .from("tax_codes")
      .insert({
        tax_name: body.taxName,
        tax_pct: Number(body.taxPct),
        country_name: body.countryName,
        is_active: true
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      id: data.id,
      taxName: data.tax_name,
      taxPct: Number(data.tax_pct),
      countryName: data.country_name,
    });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
