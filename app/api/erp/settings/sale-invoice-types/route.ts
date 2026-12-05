import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { localizeRecordFields, wantsRawRecord } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";
import { isGlobalSession } from "@/lib/permissions/middleware";

export const dynamic = "force-dynamic";

export interface SaleInvoiceTypeRow {
  id: string;
  code: string;
  name: string;
  doc_type: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}

const VALID_DOC_TYPES = [
  "sales_invoice",
  "proforma_invoice",
  "commercial_invoice",
  "export_invoice",
  "tax_invoice",
  "packing_list",
] as const;

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(80).optional(),
  docType: z.enum(VALID_DOC_TYPES).default("sales_invoice"),
  description: z.string().trim().max(400).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(100),
  isActive: z.boolean().default(true),
});

const updateSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(120).optional(),
  docType: z.enum(VALID_DOC_TYPES).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
});

async function ensureSaleInvoiceTypesSetup() {
  await withLocalPg(async (sql) => {
    await sql`
      CREATE TABLE IF NOT EXISTS public.sale_invoice_types (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code text NOT NULL UNIQUE,
        name text NOT NULL,
        doc_type text NOT NULL DEFAULT 'sales_invoice',
        description text,
        is_active boolean NOT NULL DEFAULT true,
        sort_order integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      )
    `;
    await sql`
      INSERT INTO public.sale_invoice_types (code, name, doc_type, sort_order, is_active)
      VALUES
        ('sales_invoice', 'Sales Invoice', 'sales_invoice', 10, true),
        ('proforma_invoice', 'Proforma Invoice', 'proforma_invoice', 20, true),
        ('commercial_invoice', 'Commercial Invoice', 'commercial_invoice', 30, true),
        ('stock_transfer', 'Stock Transfer', 'export_invoice', 40, true)
      ON CONFLICT (code) DO NOTHING
    `;
  });
}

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

export async function loadSaleInvoiceTypes(opts?: { includeInactive?: boolean; lang?: string; raw?: boolean }) {
  const includeInactive = Boolean(opts?.includeInactive);
  const runRead = async () => {
    const fn = async (sql: any) =>
      sql<SaleInvoiceTypeRow[]>`
        SELECT id::text AS id, code, name, doc_type, description, is_active, sort_order
        FROM public.sale_invoice_types
        WHERE deleted_at IS NULL
          AND (${includeInactive ? sql`true` : sql`is_active = true`})
        ORDER BY sort_order ASC, name ASC
      `;
    return (await withReadPg(fn)) ?? (await withLocalPg(fn));
  };

  let rows: SaleInvoiceTypeRow[] = [];
  try {
    rows = (await runRead()) ?? [];
  } catch {
    await ensureSaleInvoiceTypesSetup();
    rows = (await runRead()) ?? [];
  }
  if (rows.length === 0 && !includeInactive) {
    await ensureSaleInvoiceTypesSetup();
    rows = (await runRead()) ?? [];
  }

  if (rows.length > 0 && !opts?.raw && opts?.lang) {
    rows = await localizeRecordFields<SaleInvoiceTypeRow>(
      rows,
      "sale_invoice_types",
      ["name", "description"],
      opts.lang as never,
    );
  }
  return rows;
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
