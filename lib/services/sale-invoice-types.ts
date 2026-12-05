import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { localizeRecordFields } from "@/lib/i18n/localize-records";

export interface SaleInvoiceTypeRow {
  id: string;
  code: string;
  name: string;
  doc_type: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}

export const VALID_SALE_INVOICE_DOC_TYPES = [
  "sales_invoice",
  "proforma_invoice",
  "commercial_invoice",
  "export_invoice",
  "tax_invoice",
  "packing_list",
] as const;

export async function ensureSaleInvoiceTypesSetup() {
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

export async function loadSaleInvoiceTypes(opts?: {
  includeInactive?: boolean;
  lang?: string;
  raw?: boolean;
}) {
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
