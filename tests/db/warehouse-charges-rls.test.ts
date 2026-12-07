import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ensureWarehouseChargeTables, WAREHOUSE_CHARGE_TABLES } from "@/lib/services/warehouse-charges-server";

describe("warehouse charge tables stay off the public Supabase API", () => {
  it("migration 20261271 enables RLS and revokes anon / authenticated on every table", () => {
    const sql = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20261271_warehouse_charges_rls.sql"), "utf8");
    for (const table of WAREHOUSE_CHARGE_TABLES) expect(sql).toContain(`'${table}'`);
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.%I FROM %s/);
    expect(sql).toMatch(/', anon'/);
    expect(sql).toMatch(/', authenticated'/);
  });

  it("the runtime create path closes any table that is still open", async () => {
    const statements: string[] = [];
    const tagged = vi.fn(async (strings: TemplateStringsArray) => {
      const text = strings.join("?");
      if (text.includes("FROM pg_class")) return [{ relname: "warehouse_charge_invoices" }];
      if (text.includes("FROM pg_roles")) return [{ rolname: "anon" }, { rolname: "authenticated" }];
      return [];
    }) as unknown as Record<string, unknown> & ((...args: unknown[]) => unknown);
    (tagged as Record<string, unknown>).unsafe = vi.fn(async (text: string) => { statements.push(text); return []; });
    await ensureWarehouseChargeTables(tagged as never);
    expect(statements).toEqual([
      "ALTER TABLE public.warehouse_charge_invoices ENABLE ROW LEVEL SECURITY",
      "REVOKE ALL ON public.warehouse_charge_invoices FROM PUBLIC, anon, authenticated",
    ]);
  });
});
