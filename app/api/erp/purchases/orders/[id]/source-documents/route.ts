import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { guardIntake } from "@/lib/services/document-intake-api";
import { rowInScope } from "@/lib/document-intelligence/scope";
import { withReadPg } from "@/lib/db/local-postgres";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const revalidate = 0;

const idSchema = z.object({ id: z.string().uuid() });

/**
 * The original documents (scanned contracts) a Purchase Booking was entered from, through the Document Intake Center.
 * Read-only. A document counts when its reviewed draft was consumed by this booking, the job was linked/matched to it,
 * or — for bookings saved before the link existed — the job's contract number equals the booking's contract number in
 * the same country. Scope is checked per document; the file itself is streamed by /api/erp/document-intelligence/[id]/file.
 */
export async function GET(_r: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { scope } = await guardIntake("read");
    const { id } = idSchema.parse(await ctx.params);
    const documents = await withReadPg(async (sql) => {
      const order = (await sql`
        SELECT id, purchase_contract_no, country_id FROM public.purchase_orders WHERE id = ${id} LIMIT 1`)?.[0] as
        | { id: string; purchase_contract_no: string | null; country_id: string | null }
        | undefined;
      if (!order) return [];
      const contractNo = String(order.purchase_contract_no ?? "").trim();
      const rows = (await sql`
        SELECT DISTINCT j.id, j.job_no, j.original_filename, j.mime_type, j.created_at,
               j.country_id, j.country_branch_id, j.city_branch_id, j.clearing_agent_id, j.operational_domain
        FROM public.document_intake_jobs j
        WHERE j.deleted_at IS NULL AND j.status <> 'cancelled' AND (
          j.matched_source_id = ${order.id}
          OR j.id IN (SELECT d.job_id FROM public.document_intake_drafts d
                      WHERE d.deleted_at IS NULL AND (d.consumed_source_id = ${order.id} OR d.linked_source_id = ${order.id}))
          OR (${contractNo} <> '' AND j.country_id IS NOT DISTINCT FROM ${order.country_id} AND j.id IN (
                SELECT f.job_id FROM public.document_intake_fields f
                WHERE f.field_key = 'contract_number'
                  AND upper(trim(coalesce(f.corrected_value, f.normalized_value, f.raw_value, ''))) = upper(${contractNo})))
        )
        ORDER BY j.created_at
        LIMIT 10`) as any[];
      return rows
        .filter((row) => rowInScope(scope, row))
        .map((row) => ({
          jobId: row.id as string,
          jobNo: row.job_no as string,
          filename: row.original_filename as string,
          mime: row.mime_type as string | null,
          downloadUrl: `/api/erp/document-intelligence/${row.id}/file?download=1`,
        }));
    });
    return apiOk({ documents });
  } catch (error) {
    return handleApiError(error);
  }
}
