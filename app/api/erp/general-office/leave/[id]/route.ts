/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { requireOfficeSession } from "@/lib/api/office-hr";
import { assertEmployeeAccess } from "@/lib/services/hr-api";
import { employeeDutyContext } from "@/lib/hr-attendance/server";
import { leaveDaysCharged, workWeek } from "@/lib/hr-attendance/rules";

/** Approve / reject / edit only inside the caller's scope: Super Admin all, Country Admin his country, Branch his branch. */
async function assertLeaveInScope(session: Awaited<ReturnType<typeof requireOfficeSession>>, id: string) {
  const row = ((await withLocalPg(async (sql) => sql`select employee_id, from_date::text from_date, to_date::text to_date from office_leave_requests where id = ${id} and deleted_at is null`)) as any[] | null)?.[0];
  await assertEmployeeAccess(session, row?.employee_id ?? null);
  return row as { employee_id: string; from_date: string; to_date: string };
}

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  leaveType: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  reason: z.string().max(1000).nullable().optional(),
  status: z.string().optional()
});

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireOfficeSession(true);
    const { id } = await ctx.params;
    const b = patchSchema.parse(await request.json());
    const rec = await assertLeaveInScope(session, id);
    await withLocalPg(async (sql) => {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if ("leaveType" in b) patch.leave_type = b.leaveType;
      if ("fromDate" in b) patch.from_date = b.fromDate;
      if ("toDate" in b) patch.to_date = b.toDate;
      if ("reason" in b) patch.reason = b.reason ?? null;
      if ("fromDate" in b || "toDate" in b) {
        const from = b.fromDate ?? rec.from_date;
        const to = b.toDate ?? rec.to_date;
        const ctx = await employeeDutyContext(sql, rec.employee_id, [...new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])]);
        if (ctx) patch.days = leaveDaysCharged(from, to, workWeek(ctx.emp, ctx.rules), ctx.holidays);
      }
      if ("status" in b) { patch.status = b.status; if (b.status === "Approved" || b.status === "Rejected") patch.approved_by = session.userId; }
      await sql`update office_leave_requests set ${sql(patch)} where id = ${id} and deleted_at is null`;
      return true;
    });
    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireOfficeSession(true);
    const { id } = await ctx.params;
    await assertLeaveInScope(session, id);
    await withLocalPg(async (sql) => sql`update office_leave_requests set deleted_at = now() where id = ${id}`);
    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
