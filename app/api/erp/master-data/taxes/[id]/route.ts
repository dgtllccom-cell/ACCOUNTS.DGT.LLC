import { NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rethrowIfNextControlFlow } from "@/lib/api/response";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "tax_codes", action: "delete" });

    const supabase = createSupabaseAdminClient();
    const { error } = await supabase
      .from("tax_codes")
      .delete()
      .eq("id", (await params).id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "tax_codes", action: "update" });

    const body = await req.json();
    const taxName = String(body?.taxName ?? "").trim();
    const countryName = String(body?.countryName ?? "").trim();
    const taxPct = Number(body?.taxPct);
    if (!taxName || !countryName || !Number.isFinite(taxPct) || taxPct < 0 || taxPct > 100) {
      return NextResponse.json({ error: "Tax name, country and a percentage between 0 and 100 are required" }, { status: 400 });
    }

    const id = (await params).id;
    const supabase = createSupabaseAdminClient();

    // The same country / name / percentage must not exist twice.
    const { data: same } = await supabase
      .from("tax_codes")
      .select("id")
      .eq("country_name", countryName)
      .eq("tax_name", taxName)
      .eq("tax_pct", taxPct)
      .eq("is_active", true)
      .neq("id", id)
      .limit(1);
    if (same && same.length > 0) {
      return NextResponse.json({ error: "This tax already exists for this country" }, { status: 409 });
    }

    const { data, error } = await supabase
      .from("tax_codes")
      .update({ tax_name: taxName, tax_pct: taxPct, country_name: countryName })
      .eq("id", id)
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
