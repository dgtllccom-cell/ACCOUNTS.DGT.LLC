import { describe, expect, it, vi } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import type { WarehouseTransferContext } from "@/lib/services/goods-transfer-service";

vi.mock("@/lib/auth/session", () => ({ requireErpSession: vi.fn() }));

import {
  assertWarehouseTransferAccess,
  canApproveWarehouseCorrection,
  canSeeWarehouseTransferContext,
} from "@/lib/services/warehouse-transfer-access";

const actor = (overrides = {}) => ({
  role: "branch_admin",
  roles: ["branch_admin"],
  userId: "actor",
  permissions: ["purchases:read", "purchases:update"],
  operationalDomains: ["business"],
  mobileProfile: "standard",
  assignments: [],
  countryIds: ["are"],
  countryBranchIds: ["main"],
  cityBranchIds: ["dubai"],
  ...overrides,
}) as unknown as ErpSession;

const wh = (overrides = {}) => ({
  id: "damaan",
  warehouse_name: "DAMAAN Warehouse",
  warehouse_code: "W1",
  country_id: "are",
  country_branch_id: "main",
  city_branch_id: "dubai",
  account_no: "ACC-000069",
  ...overrides,
}) as WarehouseTransferContext;

describe("warehouse transfer scope and approval", () => {
  it("allows a scoped warehouse update, but does not imply correction approval", () => {
    expect(() => assertWarehouseTransferAccess(actor(), wh())).not.toThrow();
    expect(canApproveWarehouseCorrection(actor(), wh())).toBe(false);
    expect(() => assertWarehouseTransferAccess(actor(), wh(), { approval: true })).toThrow(/approval/i);
  });

  it("routes dispatch to another city but disallows direct receipt by source-only staff", () => {
    const destination = wh({ city_branch_id: "sharjah" });
    expect(() => assertWarehouseTransferAccess(actor(), destination, { routingOnly: true })).not.toThrow();
    expect(() => assertWarehouseTransferAccess(actor(), destination)).toThrow(/city branch/i);
    expect(() => assertWarehouseTransferAccess(actor(), wh({ country_id: "afg" }), { routingOnly: true })).toThrow(/country scope/i);
    expect(() => assertWarehouseTransferAccess(actor({ cityBranchIds: ["sharjah"] }), destination)).not.toThrow();
  });

  it("checks the warehouse assignment and refuses unverified branch mapping", () => {
    const unknown = wh({ country_branch_id: null, city_branch_id: null });
    expect(() => assertWarehouseTransferAccess(actor(), unknown)).toThrow(/verified branch/i);
    expect(canSeeWarehouseTransferContext(actor(), unknown)).toBe(false);
    expect(() => assertWarehouseTransferAccess(actor({ assignments: [{ warehouseIds: ["damaan"] }] }), unknown)).not.toThrow();
    expect(() => assertWarehouseTransferAccess(actor({ assignments: [{ warehouseIds: ["asad"] }] }), wh())).toThrow(/warehouse assignment/i);
  });

  it("requires an actual approval permission scoped to the selected branch", () => {
    const approver = actor({ permissions: ["purchases:update", "approvals:approve"] });
    expect(canApproveWarehouseCorrection(approver, wh())).toBe(true);
    expect(() => assertWarehouseTransferAccess(approver, wh(), { approval: true })).not.toThrow();
    expect(() => assertWarehouseTransferAccess(approver, wh({ city_branch_id: "sharjah" }), { approval: true })).toThrow(/city branch/i);
  });
});
