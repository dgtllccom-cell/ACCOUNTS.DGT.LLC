/* eslint-disable @typescript-eslint/no-explicit-any */
import { assertEmployeeAccess } from "@/lib/services/hr-api";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiCreated, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { requireOfficeSession, officeScopeWhere } from "@/lib/api/office-hr";
import { employeeDutyContext } from "@/lib/hr-attendance/server";
import { dutyHours, earlyLeaveMinutes, expectedDuty, lateMinutes, statusFromTimes, workHours } from "@/lib/hr-attendance/rules";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  employeeId: z.string().uuid(),
  attendanceDate: z.string().min(8),
  checkIn: z.string().nullable().optional(),
  checkOut: z.string().nullable().optional(),
  status: z.string().optional(),
  workHours: z.number().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  countryId: z.string().uuid().nullable().optional(),
  cityBranchId: z.string().uuid().nullable().optional()
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireOfficeSession(false);
    const p = request.nextUrl.searchParams;
    const from = p.get("from"); const to = p.get("to");
    const data = await withLocalPg(async (sql) => {
      const scope = officeScopeWhere(sql, session, "a");
      const rows = await sql`
        select a.*, e.employee_code,
               coalesce(nullif(trim(concat_ws(' ', cu.first_name, cu.last_name)), ''), cu.customer_name) employee_name,
               e.designation, e.department
        from office_attendance a
        join employees e on e.id = a.employee_id
        left join customers cu on cu.id = e.person_master_id
        where a.deleted_at is null
          and (${from ? sql`a.attendance_date >= ${from}` : sql`true`})
          and (${to ? sql`a.attendance_date <= ${to}` : sql`true`})
          and ${scope}
        order by a.attendance_date desc, a.created_at desc
        limit 500`;
      return rows;
    });
    return apiOk({ attendance: data ?? [] });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireOfficeSession(true);
    const body = createSchema.parse(await request.json());
    // The employee must be inside the caller's scope; country / branch come from the employee
    // record, never from the request body.
    await assertEmployeeAccess(session, body.employeeId);
    const id = await withLocalPg(async (sql) => {
      const emp = ((await sql`select country_id, city_branch_id from employees where id = ${body.employeeId}::uuid`) as any[])[0];
      body.countryId = emp?.country_id ?? null;
      body.cityBranchId = emp?.city_branch_id ?? null;
      // Expected duty = the employee's own duty time (his form), else his country's rule; late / early / hours follow from it.
      const ctx = await employeeDutyContext(sql, body.employeeId, [Number(body.attendanceDate.slice(0, 4))]);
      const duty = ctx ? expectedDuty(ctx.emp, ctx.rules) : null;
      const late = duty ? lateMinutes(body.checkIn, duty.from) : null;
      const early = duty ? earlyLeaveMinutes(body.checkOut, duty.to) : null;
      const status = body.status || (duty ? statusFromTimes(body.checkIn, duty.from) : "Present");
      const row = {
        employee_id: body.employeeId,
        attendance_date: body.attendanceDate,
        check_in: body.checkIn || null,
        check_out: body.checkOut || null,
        status,
        work_hours: body.workHours ?? workHours(body.checkIn, body.checkOut),
        late_minutes: /absent|leave/i.test(status) ? null : late,
        early_leave_minutes: /absent|leave/i.test(status) ? null : early,
        expected_hours: duty ? dutyHours(duty.from, duty.to) : null,
        source: "manual",
        notes: body.notes ?? null,
        country_id: body.countryId ?? null,
        city_branch_id: body.cityBranchId ?? null,
        created_by: session.userId
      };
      // One record per employee per day: a second manual entry for the same day updates it instead of duplicating.
      const existing = ((await sql`select id from office_attendance where employee_id = ${body.employeeId}::uuid and attendance_date = ${body.attendanceDate} and deleted_at is null limit 1`) as any[])[0];
      if (existing) {
        const { created_by: _c, employee_id: _e, attendance_date: _d, ...patch } = row;
        void _c; void _e; void _d;
        await sql`update office_attendance set ${sql({ ...patch, updated_at: new Date().toISOString() })} where id = ${existing.id}`;
        return existing.id as string;
      }
      const [r] = await sql`insert into office_attendance ${sql(row)} returning id`;
      return r.id as string;
    });
    return apiCreated({ id });
  } catch (error) {
    return handleApiError(error);
  }
}
