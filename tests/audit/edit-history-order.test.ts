import { describe, expect, it } from "vitest";
import { buildEditHistoryReport } from "@/lib/audit/edit-history-service";

const base = {
  session: { userId: "u1", fullName: "Admin", email: null } as any,
  scopeLevel: "global" as const, scopeLabel: "Global", countryName: "UAE",
  mainBranches: [], cityBranches: [], profiles: [{ id: "u1", full_name: "Admin" }], assignments: [],
};
const row = (table: string, id: string, no: string, at: Date, action = "update") => ({
  id: `${id}-${at.getTime()}`, record_table: table, record_id: id, action, actor_id: "u1", country_id: null, city_branch_id: null,
  created_at: at, before_data: { sales_order_no: no, purchase_order_no: no }, after_data: { sales_order_no: no, purchase_order_no: no },
});

describe("edit history register ordering", () => {
  it("puts the most recently edited bill first when dates come from the database as Date objects", () => {
    const report = buildEditHistoryReport({ ...base, rows: [
      row("sales_orders", "a", "SO-00000005", new Date("2026-12-17T18:05:47Z")),
      row("sales_orders", "a", "SO-00000005", new Date("2026-12-19T06:32:20Z")),
      row("purchase_orders", "b", "AE-001-0008", new Date("2026-12-19T06:40:00Z")),
      row("goods", "c", "G-1", new Date("2026-12-01T11:57:29Z")),
    ] });
    expect(report.data.map((r) => r.reference)).toEqual(["AE-001-0008", "SO-00000005", "goods:c"]);
    const sales = report.data.find((r) => r.reference === "SO-00000005")!;
    expect(sales.editCount).toBe(2);
    expect(String(sales.lastEdited)).toBe("2026-12-19T06:32:20.000Z");
  });
});

describe("Local Purchase in the edit history", () => {
  it("is labelled Local Purchase and shows its journal number as the bill reference", async () => {
    const { humanizeTableName, extractReference } = await import("@/lib/audit/edit-history-service");
    expect(humanizeTableName("local_purchases")).toBe("Local Purchase");
    expect(extractReference("local_purchases", { journal_serial_no: "LP-JRN-00000004" }, "id-1")).toBe("LP-JRN-00000004");
  });
});
