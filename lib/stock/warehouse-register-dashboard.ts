import type { BalanceBill } from "@/lib/services/stock-balance-report-service";
import type { ErpSession } from "@/lib/auth/session";
import type { SqlScope } from "@/lib/api/scope-middleware";
import { normalizeUnit } from "@/lib/stock-balance/model";

export type RegisterRole = "super_admin" | "country_admin" | "branch_admin";
type ViewLocation = { countryId?: string; countryBranchId?: string; cityBranchId?: string };
type RegisterView = { role: RegisterRole; options: RegisterRole[]; location: ViewLocation };

const unique = (xs: Array<string | null | undefined>) => [...new Set(xs.filter((x): x is string => Boolean(x)))];
const only = (xs: string[]) => xs.length === 1 ? xs[0] : undefined;

export function warehouseRegisterView(session: ErpSession, scope: SqlScope, request: string | null): RegisterView | null {
  const active: RegisterRole = scope.kind === "all" ? "super_admin" : scope.kind === "country" ? "country_admin" : "branch_admin";
  const grants = session.assignments ?? [];
  // Roll-down uses an actual unambiguous assignment. A display mode cannot mint a role or select an arbitrary branch.
  const countryId = only(unique(grants.map(a => a.countryId))) ?? (scope.kind === "country" ? only(scope.ids) : undefined);
  const cityBranchId = only(unique(grants.map(a => a.cityBranchId))) ?? (scope.kind === "cityBranch" ? only(scope.ids) : undefined);
  const countryBranchId = only(unique(grants.map(a => a.countryBranchId)))
    ?? (scope.kind === "countryBranch" ? only(scope.ids) : undefined);
  const options: RegisterRole[] = [active];
  if (active === "super_admin" && countryId) options.push("country_admin");
  if (active !== "branch_admin" && (cityBranchId || countryBranchId)) options.push("branch_admin");
  if (request && !options.includes(request as RegisterRole)) return null;
  const role = request ? request as RegisterRole : active;
  const location = role === "super_admin" ? {} : role === "country_admin"
    ? (countryId ? { countryId } : {})
    : cityBranchId ? { cityBranchId } : countryBranchId ? { countryBranchId } : {};
  return { role, options, location };
}

type Row = Record<string, unknown>;
type UnitBalance = { unit: string; quantity: number };
type Stock = { unit: string; onHand: number | null; reserved: number | null; loading: number | null; remaining: number | null; available: number | null };
type Group = { id: string; label: string; bills: number; available: UnitBalance[] };

const text = (v: unknown) => String(v ?? "").trim();
const amount = (v: unknown) => v == null || text(v) === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const value4 = (v: number) => Math.round(v * 10_000) / 10_000;
const unitOf = (v: unknown) => normalizeUnit(text(v));

export function warehouseDashboard(
  role: RegisterRole, bills: Pick<BalanceBill, "id" | "countryId" | "countryName" | "countryBranchId" | "cityBranchId" | "branchName" | "branchFullLabel" | "entries">[],
  balances: Row[], loads: Row[], creators: Row[], managedAvailability: Row[],
) {
  const groups = new Map<string, Group>();
  const stock = new Map<string, Stock>();
  const creatorByBill = new Map(creators.map(row => [text(row.bill_id), row]));
  let missingStockUnits = false;
  const group = (id: string, label: string) => {
    let found = groups.get(id);
    if (!found) { found = { id, label, bills: 0, available: [] }; groups.set(id, found); }
    return found;
  };
  const addStock = (unit: string, k: keyof Omit<Stock, "unit">, v: unknown) => {
    const n = amount(v);
    if (!unit || n === null) return;
    const found = stock.get(unit) ?? { unit, onHand: null, reserved: null, loading: null, remaining: null, available: null };
    found[k] = value4((found[k] ?? 0) + n);
    stock.set(unit, found);
  };
  const addAvailable = (target: Group, unit: string, v: unknown) => {
    const n = amount(v);
    if (!unit || n === null) return;
    const slot = target.available.find(x => x.unit === unit);
    if (slot) slot.quantity = value4(slot.quantity + n);
    else target.available.push({ unit, quantity: n });
  };
  for (const bill of bills) {
    const owner = creatorByBill.get(bill.id);
    const target = role === "branch_admin" ? group(text(owner?.creator_id) || "unknown", text(owner?.creator_name))
      : role === "country_admin" ? group(bill.cityBranchId || bill.countryBranchId || "unknown", bill.branchName || bill.branchFullLabel || "")
      : group(bill.countryId || "unknown", bill.countryName || "");
    target.bills += 1;
    for (const row of bill.entries) addStock(unitOf(row.unit), "remaining", row.remaining?.qty);
  }
  for (const r of balances) {
    const unit = unitOf(r.inventory_unit);
    if (!unit && [r.quantity_on_hand, r.quantity_reserved, r.quantity_available].some(x => (amount(x) ?? 0) !== 0)) missingStockUnits = true;
    addStock(unit, "onHand", r.quantity_on_hand);
    addStock(unit, "reserved", r.quantity_reserved);
    addStock(unit, "available", r.quantity_available);
    if (role === "super_admin") addAvailable(group(text(r.country_id) || "unknown", text(r.country_name)), unit, r.quantity_available);
    if (role === "country_admin") addAvailable(group(text(r.city_branch_id || r.country_branch_id) || "unknown", text(r.city_branch_name || r.country_branch_name)), unit, r.quantity_available);
  }
  for (const r of loads) addStock(unitOf(r.unit), "loading", r.loaded_quantity);
  if (role === "branch_admin") {
    // Only exact lot→source bill→creator attribution; never distribute pooled warehouse balances among people.
    for (const r of managedAvailability) {
      const owner = creatorByBill.get(text(r.bill_id));
      if (owner && text(owner.creator_id)) addAvailable(group(text(owner.creator_id), text(owner.creator_name)), unitOf(r.unit), r.quantity);
    }
  }
  return {
    groups: [...groups.values()].sort((a, b) => b.bills - a.bills || a.label.localeCompare(b.label)),
    stockByUnit: [...stock.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
    missingStockUnits,
  };
}
