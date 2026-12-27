type CountryQuantityInput = {
  countryName: string;
  countryCode: string | null | undefined;
  branchName: string;
  readonly unit: string;
  readonly quantity: number;
};

type UnitQuantity = { unit: string; quantity: number };

function normalizedUnit(value: string) {
  const unit = value?.trim() || "—";
  switch (unit.toLowerCase()) {
    case "bag":
    case "bags": return "Bags";
    case "box":
    case "boxes": return "Boxes";
    case "carton":
    case "cartons": return "Cartons";
    default: return unit;
  }
}

// Preserve units as their own buckets; package types are not interchangeable.
export function stockJournalCountryQuantities(rows: readonly CountryQuantityInput[]) {
  const countries = new Map<string, { code: string; branches: Set<string>; units: Map<string, UnitQuantity> }>();
  for (const row of rows) {
    const country = row.countryName || "";
    let group = countries.get(country);
    if (!group) {
      group = { code: row.countryCode || "", branches: new Set(), units: new Map() };
      countries.set(country, group);
    }
    group.branches.add(row.branchName || "");
    const unit = normalizedUnit(row.unit);
    const key = unit.toLowerCase();
    const previous = group.units.get(key);
    const qty = Number(row.quantity);
    group.units.set(key, { unit: previous?.unit ?? unit, quantity: (previous?.quantity ?? 0) + (Number.isFinite(qty) ? qty : 0) });
  }
  return [...countries.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([country, group]) => ({
    country,
    code: group.code,
    branch: group.branches.size === 1 ? [...group.branches][0] : "",
    units: [...group.units.values()].sort((a, b) => a.unit.localeCompare(b.unit)),
  }));
}

/**
 * The same per-unit totals grouped by any place of the row (branch for a Country Admin, warehouse for a Branch user) —
 * the role-wise 3rd card of Purchase General Stock. Display only: it adds the quantities the rows already carry.
 */
export function stockJournalPlaceQuantities<T extends { readonly unit: string; readonly quantity: number }>(rows: readonly T[], place: (row: T) => string | null | undefined) {
  const groups = new Map<string, { lines: number; units: Map<string, UnitQuantity> }>();
  for (const row of rows) {
    const name = (place(row) || "").trim();
    let group = groups.get(name);
    if (!group) {
      group = { lines: 0, units: new Map() };
      groups.set(name, group);
    }
    group.lines += 1;
    const unit = normalizedUnit(row.unit);
    const key = unit.toLowerCase();
    const previous = group.units.get(key);
    const qty = Number(row.quantity);
    group.units.set(key, { unit: previous?.unit ?? unit, quantity: (previous?.quantity ?? 0) + (Number.isFinite(qty) ? qty : 0) });
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([name, group]) => ({ name, lines: group.lines, units: [...group.units.values()].sort((a, b) => a.unit.localeCompare(b.unit)) }));
}
