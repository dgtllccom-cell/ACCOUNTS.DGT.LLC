/* eslint-disable @typescript-eslint/no-explicit-any -- DB rows from postgres.js are untyped */
export const dynamic = "force-dynamic";

/**
 * Editable print / PDF templates of the Warehouse Expenses Bill, kept in the document template system
 * (public.document_html_templates, keys warehouse_expenses_bill_cold / warehouse_expenses_bill_dry).
 * GET returns the saved template or the built-in default; PUT saves or resets it. The print fills the placeholders.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { DEFAULT_WAREHOUSE_BILL_TEMPLATE, WAREHOUSE_BILL_TEMPLATE_KEYS, WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS } from "@/lib/reports/warehouse-bill-print";

const kindSchema = z.enum(["cold", "dry"]);
const putSchema = z.object({
  kind: kindSchema,
  htmlTemplate: z.string().max(200_000).optional().default(""),
  resetDefault: z.boolean().optional().default(false),
});

const NAMES = { cold: "Warehouse Expenses Bill — Cold store", dry: "Warehouse Expenses Bill — General (dry) warehouse" } as const;

export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const kind = kindSchema.parse(request.nextUrl.searchParams.get("kind") ?? "dry");
    const key = WAREHOUSE_BILL_TEMPLATE_KEYS[kind];
    const row = await withLocalPg(async (sql) => {
      try {
        const [found] = await sql`SELECT html_template, updated_at FROM public.document_html_templates WHERE template_key = ${key} LIMIT 1`;
        return found ?? null;
      } catch {
        return null;
      }
    });
    return apiOk({
      kind, templateKey: key, htmlTemplate: (row as any)?.html_template || DEFAULT_WAREHOUSE_BILL_TEMPLATE,
      isDefault: !row, updatedAt: (row as any)?.updated_at ?? null, placeholders: WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "warehouses", action: "update" });
    const body = putSchema.parse(await request.json());
    const key = WAREHOUSE_BILL_TEMPLATE_KEYS[body.kind];
    const html = body.htmlTemplate.trim();
    const reset = body.resetDefault || html.length < 20;
    const saved = await withLocalPg(async (sql) => {
      if (reset) {
        await sql`DELETE FROM public.document_html_templates WHERE template_key = ${key}`;
        return { kind: body.kind, templateKey: key, htmlTemplate: DEFAULT_WAREHOUSE_BILL_TEMPLATE, isDefault: true };
      }
      await sql`
        INSERT INTO public.document_html_templates (template_key, name, html_template, updated_by, updated_at)
        VALUES (${key}, ${NAMES[body.kind]}, ${html}, ${session.userId}::uuid, now())
        ON CONFLICT (template_key) DO UPDATE SET html_template = EXCLUDED.html_template, updated_by = EXCLUDED.updated_by, updated_at = now()
      `;
      return { kind: body.kind, templateKey: key, htmlTemplate: html, isDefault: false };
    });
    return apiOk(saved ?? { kind: body.kind, templateKey: key, htmlTemplate: DEFAULT_WAREHOUSE_BILL_TEMPLATE, isDefault: true });
  } catch (error) {
    return handleApiError(error);
  }
}
