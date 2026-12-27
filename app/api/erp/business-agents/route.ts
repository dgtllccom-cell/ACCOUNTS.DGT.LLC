import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorize } from "@/lib/permissions/middleware";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields } from "@/lib/i18n/localize-records";
import { isExpenseKind } from "@/lib/expenses/linked-expense-kinds";

export const dynamic = "force-dynamic";

const SOURCES = ["purchase_booking", "local_purchase", "sales_booking", "local_sales"] as const;
const PARTY_MODES = ["own_office", "others", "direct"] as const;
const STATUSES = ["pending", "completed", "cancelled"] as const;

/**
 * GET /api/erp/business-agents  (READ ONLY — owner request 27-Dec-2026, "Business Agent" register)
 *   ?kind=clearing_agent|<expense kind>|all (default clearing_agent)  ?source=purchase_booking|local_purchase|sales_booking|local_sales
 *   ?agentType=own_office|others|direct  ?status=pending|completed|cancelled  ?limit=
 *
 * One row per expense bill type saved from the P/S Global Journal Transfer form (bill_expense_pending_bills), so every Clearing
 * Agent transfer — purchase, local purchase, sales booking, local sales — appears automatically from the same data, with no new table.
 * Joined read-only to the Bill Expenses register (bill no / source), the linked Expenses Bill (serial, amount, posted) and the
 * lane / loading row (container, truck, B/L, status, where the goods are now). Country / branch scope is enforced here.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorize(session, { resource: "reports", action: "read" });
    const scope = sessionSqlScope(session);
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));

    const kindParam = (sp.get("kind") || "clearing_agent").trim();
    const kind = kindParam === "all" ? null : isExpenseKind(kindParam) ? kindParam : "clearing_agent";
    const source = SOURCES.find((s) => s === sp.get("source")) ?? null;
    const agentType = PARTY_MODES.find((s) => s === sp.get("agentType")) ?? null;
    const status = STATUSES.find((s) => s === sp.get("status")) ?? null;
    const limit = Math.min(Math.max(Number(sp.get("limit") || 1000), 1), 2000);
    const hideAmounts = Boolean(session.permissions?.includes("finance_amounts:deny")) && !session.isSuperAdmin;

    const out = await withLocalPg(async (sql) => {
      const [ready] = await sql`select to_regclass('public.bill_expense_pending_bills') is not null as ok`;
      if (!ready?.ok) return { ready: false, rows: [] as any[] };
      const rows = await sql`
        select
          pb.id, pb.bill_expense_id, pb.lane_id, pb.seq, pb.expense_kind, pb.type_label, pb.party_mode, pb.party_label,
          pb.agent_user_id, pb.account_id, pb.status, pb.expenses_bill_id, pb.created_at, pb.completed_at,
          be.bill_no, be.manual_bill_no, be.source_module, be.party_name, be.currency as bill_currency,
          cb.name as country_branch_name, cib.city_name as city_branch_name, c.name as country_name,
          pr.full_name as agent_user_name,
          ac.name as account_name, ac.code as account_code,
          eb.serial_no as expense_serial_no, coalesce(eb.transferred_to_roznamcha, false) as posted,
          eb.base_currency as expense_currency,
          (select coalesce(sum(x.grand_amount), 0) from public.expenses_bill_lines x where x.bill_id = eb.id) as expense_total,
          l.container_number, l.truck_number, l.bl_number, l.goods_name, l.lane_status, l.current_location, l.destination_text,
          l.owner_type, l.owner_agent_name, l.owner_user_name
        from public.bill_expense_pending_bills pb
        join public.bill_expenses be on be.id = pb.bill_expense_id
        left join public.expenses_bills eb on eb.id = pb.expenses_bill_id and eb.deleted_at is null
        left join public.purchase_lane_loads l on l.id = pb.lane_id and l.deleted_at is null
        left join public.countries c on c.id = coalesce(pb.country_id, be.country_id)
        left join public.country_branches cb on cb.id = coalesce(pb.country_branch_id, be.country_branch_id)
        left join public.city_branches cib on cib.id = coalesce(pb.city_branch_id, be.city_branch_id)
        left join public.profiles pr on pr.id = pb.agent_user_id
        left join public.accounts ac on ac.id = pb.account_id
        where ${sqlScopeCondition(sql, scope, "be")}
          and be.eligibility = 'active'
          and (${kind}::text is null or pb.expense_kind = ${kind}::text)
          and (${source}::text is null or be.source_module = ${source}::text)
          and (${agentType}::text is null or pb.party_mode = ${agentType}::text)
          and (${status}::text is null or pb.status = ${status}::text)
        order by pb.created_at desc, pb.seq
        limit ${limit}`;
      return { ready: true, rows: rows as any[] };
    });
    if (!out) return apiOk({ ready: false, hideAmounts, rows: [] });

    let localized: any[] = out.rows;
    try { localized = await localizeRecordFields<any>(localized, "bill_expenses", ["party_name"], lang); } catch { /* keep original names */ }
    const rows = localized.map((r) => {
      const agentName =
        r.party_mode === "own_office" ? (r.agent_user_name || r.party_label || r.city_branch_name || r.country_branch_name || "")
        : r.party_mode === "others" ? (r.account_name || r.party_label || "")
        : (r.party_label || "");
      return {
        id: String(r.id), billExpenseId: String(r.bill_expense_id), laneId: r.lane_id ? String(r.lane_id) : null, seq: Number(r.seq),
        kind: r.expense_kind, typeLabel: r.type_label, agentType: r.party_mode,
        agentKey: r.party_mode === "own_office" ? `u:${r.agent_user_id ?? r.party_label ?? ""}` : r.party_mode === "others" ? `a:${r.account_id ?? r.party_label ?? ""}` : `d:${r.party_label ?? ""}`,
        agentName, accountNo: r.account_code ?? null,
        officeLabel: [r.country_name, r.country_branch_name, r.city_branch_name].filter(Boolean).join(" / ") || null,
        billNo: r.bill_no ?? null, manualBillNo: r.manual_bill_no ?? null, sourceModule: r.source_module, billParty: r.party_name ?? null,
        containerNo: r.container_number ?? null, truckNo: r.truck_number ?? null, blNo: r.bl_number ?? null, goodsName: r.goods_name ?? null,
        status: r.status, expenseSerialNo: r.expense_serial_no ?? null, posted: Boolean(r.posted),
        amount: hideAmounts || r.expenses_bill_id == null ? null : Number(r.expense_total ?? 0),
        currency: r.expense_currency || r.bill_currency || null,
        laneStatus: r.lane_status ?? null, currentLocation: r.current_location || r.destination_text || null,
        holder: r.owner_agent_name || r.owner_user_name || null, holderType: r.owner_type ?? null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
        completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      };
    });
    return apiOk({ ready: out.ready, hideAmounts, rows });
  } catch (error) {
    return handleApiError(error);
  }
}
