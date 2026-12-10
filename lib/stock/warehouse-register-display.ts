export type WarehouseLotUnitTotal = {
  unit: string;
  transit: number;
  received: number;
  dispatched: number;
  remaining: number;
  available: number;
  reserved: number;
};

export function formatWarehouseLotTotals(rows: WarehouseLotUnitTotal[], field: Exclude<keyof WarehouseLotUnitTotal, "unit">) {
  if (!rows.length) return "—";
  return rows.map((row) => `${Number(row[field]).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${row.unit}`).join(" / ");
}
