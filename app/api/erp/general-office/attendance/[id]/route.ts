/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { requireOfficeSession } from "@/lib/api/office-hr";
import { assertEmployeeAccess } from "@/lib/services/hr-api";
import { employeeDutyContext } from "@/lib/hr-attendance/server";
import { earlyLeaveMinutes, expectedDuty, lateMinutes, workHours } from "@/lib/hr-attendance/rules";

/** The record's employee must be inside the caller's scope (Super Admin all, Country Admin his country, Branch his branch). */
async function assertRecordInScope(session: Awaited<ReturnType<typeof requireOfficeSession>>, id: string) {
  const row = ((await withLocalPg(async (sql) => sql`select employee_id from office_attendance where id = ${id} and deleted_at is null`)) as any[] | null)?.[0];
  await assertEmployeeAccess(session, row?.employee_id ?? null);
  return row as { employee_id: string };
}

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  attendanceDate: z.string().optional(),
  checkIn: z.string().nullable().optional(),
  checkOut: z.string().nullable().optional(),
  status: z.string().optional(),
  workHours: z.number().nullable().optional(),
  notes: z.string().max(1000).nullable().optional()
});

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireOfficeSession(true);
    const { id } = await ctx.params;
    const b = patchSchema.parse(await request.json());
    const rec = await assertRecordInScope(session, id);
    await withLocalPg(async (sql) => {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if ("attendanceDate" in b) patch.attendance_date = b.attendanceDate;
      if ("checkIn" in b) patch.check_in = b.checkIn || null;
      if ("checkOut" in b) patch.check_out = b.checkOut || null;
      if ("status" in b) patch.status = b.status;
      if ("workHours" in b) patch.work_hours = b.workHours ?? null;
      if ("notes" in b) patch.notes = b.notes ?? null;
      if ("checkIn" in b || "checkOut" in b) {
        const cur = ((await sql`select attendance_date::text d, check_in::text ci, check_out::text co, status from office_attendance where id = ${id}`) as any[])[0];
        const ci = "checkIn" in b ? b.checkIn : cur?.ci;
        const co = "checkOut" in b ? b.checkOut : cur?.co;
        const dctx = await employeeDutyContext(sql, rec.employee_id, [Number(String(cur?.d ?? "").slice(0, 4)) || new Date().getFullYear()]);
        if (dctx) {
          const duty = expectedDuty(dctx.emp, dctx.rules);
          const st = String(("status" in b ? b.status : cur?.status) ?? "");
          patch.late_minutes = /absent|leave/i.test(st) ? null : lateMinutes(ci, duty.from);
          patch.early_leave_minutes = /absent|leave/i.test(st) ? null : earlyLeaveMinutes(co, duty.to);
        }
        if (!("workHours" in b)) patch.work_hours = workHours(ci, co);
      }
      await sql`update office_attendance set ${sql(patch)} where id = ${id} and deleted_at is null`;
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
    await assertRecordInScope(session, id);
    await withLocalPg(async (sql) => sql`update office_attendance set deleted_at = now() where id = ${id}`);
    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
