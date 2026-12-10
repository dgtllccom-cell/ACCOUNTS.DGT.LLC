import type { ErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { ErpPermissionError, hasRolePermission, isCountryRoleFor, isGlobalSession } from "@/lib/permissions/middleware";
import type { WarehouseTransferContext } from "@/lib/services/goods-transfer-service";

export function canApproveWarehouseCorrection(session: ErpSession, purchase: {
  country_id: string | null; country_branch_id: string | null; city_branch_id: string | null;
}): boolean {
  try {
    const scope = { countryId: purchase.country_id, countryBranchId: purchase.country_branch_id, cityBranchId: purchase.city_branch_id };
    const copy = { ...session };
    authorizeApiScope(copy, { resource: "purchases", action: "update", ...scope });
    authorizeApiScope(copy, { resource: "approvals", action: "approve", ...scope });
    return true;
  } catch (error) {
    if (error instanceof ErpPermissionError) return false;
    throw error;
  }
}

export function assertWarehouseTransferAccess(session: ErpSession, warehouse: WarehouseTransferContext, options: {
  action?: "read" | "update";
  approval?: boolean;
  routingOnly?: boolean;
} = {}) {
  const action = options.action ?? "update";
  if (!warehouse.country_id) throw new ErpPermissionError("The warehouse's assigned country is not verified.");
  const scope = {
    countryId: warehouse.country_id,
    countryBranchId: options.routingOnly ? null : warehouse.country_branch_id,
    cityBranchId: options.routingOnly ? null : warehouse.city_branch_id,
  };
  const actor = { ...session };
  authorizeApiScope(actor, { resource: "purchases", action, ...scope });
  if (options.approval) authorizeApiScope(actor, { resource: "approvals", action: "approve", ...scope });
  if (isGlobalSession(actor)) return;

  const assigned = new Set((actor.assignments ?? []).flatMap((grant) => grant.warehouseIds ?? []));
  if (assigned.size && !assigned.has(warehouse.id) && !options.routingOnly) {
    throw new ErpPermissionError("This warehouse is outside your warehouse assignment.");
  }
  if (!warehouse.country_branch_id && !warehouse.city_branch_id
    && !isCountryRoleFor(actor, warehouse.country_id) && !assigned.has(warehouse.id)) {
    throw new ErpPermissionError("The warehouse has no verified branch assignment.");
  }
}

export function canSeeWarehouseTransferContext(session: ErpSession, warehouse: WarehouseTransferContext) {
  try {
    // Dispatch may route to another assigned branch in the same country; this only exposes
    // the warehouse directory metadata, not the destination branch's purchases or stock.
    assertWarehouseTransferAccess(session, warehouse, { action: "read", routingOnly: true });
    return true;
  } catch (error) {
    if (error instanceof ErpPermissionError) return false;
    throw error;
  }
}

export function canOperateWarehouseTransfers(session: ErpSession) {
  return hasRolePermission(session, "purchases", "update");
}
