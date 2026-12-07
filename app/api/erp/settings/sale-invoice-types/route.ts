import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { wantsRawRecord } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";
import { isGlobalSession } from "@/lib/permissions/middleware";
import {
  ensureSaleInvoiceTypesSetup,
  loadSaleInvoiceTypes,
  VALID_SALE_INVOICE_DOC_TYPES,
  type SaleInvoiceTypeRow,
} from "@/lib/services/sale-invoice-types";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(80).optional(),
  docType: z.enum(VALID_SALE_INVOICE_DOC_TYPES).default("sales_invoice"),
  description: z.string().trim().max(400).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(100),
  isActive: z.boolean().default(true),
});

const updateSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(120).optional(),
  docType: z.enum(VALID_SALE_INVOICE_DOC_TYPES).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
});

function assertCanReadSetup(session: Awaited<ReturnType<typeof requireErpSession>>) {
  const resources = ["sales", "inventory", "purchases", "settings", "reports"] as const;
  let lastErr: unknown = null;
  for (const resource of resources) {
    try {
      authorizeApiScope(session, { resource, action: "read" });
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

function assertCanManageSetup(session: Awaited<ReturnType<typeof requireErpSession>>) {
  if (isGlobalSession(session) || session.isSuperAdmin) return;
  authorizeApiScope(session, { resource: "settings", action: "update" });
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertCanReadSetup(session);
    const includeInactive = request.nextUrl.searchParams.get("includeInactive") === "true";
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const rows = await loadSaleInvoiceTypes({
      includeInactive,
      lang,
      raw: wantsRawRecord(request),
    });
    return apiOk({ types: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertCanManageSetup(session);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    void lang;
    await ensureSaleInvoiceTypesSetup();
    const body = createSchema.parse(await request.json());
    const slug = (
      body.code ||
      body.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "") ||
      "invoice_type"
    ).slice(0, 80);

    const created = await withLocalPg(async (sql) => {
      const [row] = await sql<SaleInvoiceTypeRow[]>`
        INSERT INTO public.sale_invoice_types (code, name, doc_type, description, sort_order, is_active, updated_at)
        VALUES (${slug}, ${body.name}, ${body.docType}, ${body.description ?? null}, ${body.sortOrder}, ${body.isActive}, now())
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          doc_type = EXCLUDED.doc_type,
          description = EXCLUDED.description,
          sort_order = EXCLUDED.sort_order,
          is_active = EXCLUDED.is_active,
          deleted_at = NULL,
          updated_at = now()
        RETURNING id::text AS id, code, name, doc_type, description, is_active, sort_order
      `;
      return row;
    });
    return apiCreated({ type: created });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertCanManageSetup(session);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    void lang;
    const body = updateSchema.parse(await request.json());
    const updated = await withLocalPg(async (sql) => {
      const [row] = await sql<SaleInvoiceTypeRow[]>`
        UPDATE public.sale_invoice_types
        SET
          name = COALESCE(${body.name ?? null}, name),
          doc_type = COALESCE(${body.docType ?? null}, doc_type),
          description = CASE WHEN ${body.description !== undefined} THEN ${body.description ?? null} ELSE description END,
          sort_order = COALESCE(${body.sortOrder ?? null}, sort_order),
          is_active = COALESCE(${body.isActive ?? null}, is_active),
          updated_at = now()
        WHERE id = ${body.id}::uuid AND deleted_at IS NULL
        RETURNING id::text AS id, code, name, doc_type, description, is_active, sort_order
      `;
      if (!row) throw new ApiClientError("Invoice type not found.", { status: 404, code: "NOT_FOUND" });
      return row;
    });
    return apiOk({ type: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
