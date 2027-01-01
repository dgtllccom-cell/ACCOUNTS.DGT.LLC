/** Expense bills of a journal load: the completed ones and the types saved without an amount yet (owner, 1 Jan 2027: a type gets its column as soon as it is added). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database rows
type Row = Record<string, any>;

/** Super Admin always, a Country Admin in the own country (the load itself is scope-checked): an unpaid purchase bill does not stop them from adding expense bills. */
export const mayAddExpenseBillUnpaid = (who: { isSuperAdmin?: boolean | null; roles?: string[] | null } | null | undefined): boolean =>
  Boolean(who?.isSuperAdmin || (who?.roles ?? []).some((r) => r === "super_admin" || r === "business_super_admin" || r === "country_admin"));

/** One bill shows on the load it was added to; without that link (older bills) on every load of the bill. */
export function laneExpenseBills(r: Row, laneIds: ReadonlySet<string>, done: Row[], pending: Row[], showMoney: boolean) {
  const here = (laneId: unknown) => !laneId || String(laneId) === String(r.id) || !laneIds.has(String(laneId));
  const typed = new Map(pending.filter((p) => p.expenses_bill_id).map((p) => [String(p.expenses_bill_id), p]));
  const name = (kind: unknown, label: unknown) => (String(kind || "other") === "other" && label ? { label: String(label) } : {});
  return [
    ...done.filter((b) => here(typed.get(String(b.id))?.lane_id)).map((b) => ({
      id: String(b.id), serialNo: String(b.serial_no ?? ""), kind: b.expense_kind ?? null, ...name(b.expense_kind, typed.get(String(b.id))?.type_label), billDate: b.bill_date ?? null, createdAt: b.created_at ?? null, posted: !!b.transferred_to_roznamcha,
      ...(showMoney ? { total: Math.round(Number(b.total || 0) * 100) / 100, currency: b.base_currency } : {}),
    })),
    ...pending.filter((p) => p.status === "pending" && here(p.lane_id)).map((p) => ({
      id: String(p.id), serialNo: "", kind: p.expense_kind ?? null, ...name(p.expense_kind, p.type_label), billDate: null, createdAt: p.created_at ?? null, posted: false, pending: true,
    })),
  ];
}
