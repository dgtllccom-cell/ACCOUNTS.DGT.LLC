export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import {
  DEFAULT_WAREHOUSE_INVOICE_TEMPLATE,
  WAREHOUSE_INVOICE_PLACEHOLDERS,
} from "@/lib/stock/warehouse-charges";
import {
  ensureWarehouseChargeTables,
  WAREHOUSE_INVOICE_TEMPLATE_KEY,
} from "@/lib/services/warehouse-charges-server";

const putSchema = z.object({
  htmlTemplate: z.string().min(20).max(200_000),
  resetDefault: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const row = await withLocalPg(async (sql) => {
      try {
        const [found] = await sql`
          SELECT template_key, name, html_template, updated_at
          FROM public.document_html_templates
          WHERE template_key = ${WAREHOUSE_INVOICE_TEMPLATE_KEY}
          LIMIT 1
        `;
        return found ?? null;
      } catch {
        return null;
      }
    });

    return apiOk({
      templateKey: WAREHOUSE_INVOICE_TEMPLATE_KEY,
      name: row?.name || "Warehouse Charges Invoice Template",
      htmlTemplate: row?.html_template || DEFAULT_WAREHOUSE_INVOICE_TEMPLATE,
      isDefault: !row,
      updatedAt: row?.updated_at ?? null,
      placeholders: WAREHOUSE_INVOICE_PLACEHOLDERS,
      lang,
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

    const html = body.resetDefault ? DEFAULT_WAREHOUSE_INVOICE_TEMPLATE : body.htmlTemplate.trim();
    if (!html) return apiError("INVALID_TEMPLATE", "Template HTML cannot be empty", 422);

    const saved = await withLocalPg(async (sql) => {
      await ensureWarehouseChargeTables(sql);
      if (body.resetDefault) {
        await sql`
          DELETE FROM public.document_html_templates
          WHERE template_key = ${WAREHOUSE_INVOICE_TEMPLATE_KEY}
        `;
        return {
          templateKey: WAREHOUSE_INVOICE_TEMPLATE_KEY,
          htmlTemplate: DEFAULT_WAREHOUSE_INVOICE_TEMPLATE,
          isDefault: true,
        };
      }

      await sql`
        INSERT INTO public.document_html_templates (template_key, name, html_template, updated_by, updated_at)
        VALUES (
          ${WAREHOUSE_INVOICE_TEMPLATE_KEY},
          'Warehouse Charges Invoice Template',
          ${html},
          ${session.userId}::uuid,
          now()
        )
        ON CONFLICT (template_key) DO UPDATE SET
          html_template = EXCLUDED.html_template,
          updated_by = EXCLUDED.updated_by,
          updated_at = now()
      `;
      return {
        templateKey: WAREHOUSE_INVOICE_TEMPLATE_KEY,
        htmlTemplate: html,
        isDefault: false,
      };
    });

    return apiOk(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
