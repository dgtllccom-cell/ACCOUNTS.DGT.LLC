import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { mayPostOrderBills } from "@/lib/clearing/bill-roles";
import { canAccessCityBranch } from "@/lib/permissions/middleware";
import { listExpenseAccounts, setExpenseAccount } from "@/lib/services/clearing-order-flow-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The company expense account (DR) of each kind of order bill, per branch. */
export async function GET() {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "read" });
    return apiOk({ accounts: await listExpenseAccounts() });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    const body = z.object({ branchId: z.string().uuid(), kind: z.enum(["customer", "customs", "truck", "warehouse", "other"]), accountId: z.string().uuid() }).parse(await req.json());
    if (!mayPostOrderBills(session) || !canAccessCityBranch(session, body.branchId)) throw new ApiClientError("Only the admin of this branch can set its expense accounts.", { status: 403, code: "ADMIN_ONLY" });
    await setExpenseAccount(session, body.branchId, body.kind, body.accountId);
    await auditApiAction(req, { action: "clearing.expense_account.set", entityTable: "clearing_expense_accounts", entityId: body.branchId, after: body }).catch(() => null);
    return apiOk({ accounts: await listExpenseAccounts() });
  } catch (error) {
    return handleApiError(error);
  }
}
