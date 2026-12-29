import { beforeEach, describe, expect, it, vi } from "vitest";

const pooled = vi.fn();
vi.mock("@/lib/db/local-postgres", () => ({
  withPooledPg: (fn: (sql: unknown) => unknown) => pooled(fn),
  withLocalPg: vi.fn(),
}));

import { fitMenuGroups, isMenuPosition, parseMenuLayout } from "@/lib/ui/menu-layout-model";
import { __resetMenuLayoutCache, readMenuLayout } from "@/lib/ui/menu-layout";

describe("menu position model", () => {
  it("accepts only side / top", () => {
    expect(isMenuPosition("side")).toBe(true);
    expect(isMenuPosition("top")).toBe(true);
    expect(isMenuPosition("bottom")).toBe(false);
    expect(isMenuPosition(null)).toBe(false);
  });
  it("parses stored values, falling back to side", () => {
    expect(parseMenuLayout({ position: "top" })).toBe("top");
    expect(parseMenuLayout('{"position":"top"}')).toBe("top");
    expect(parseMenuLayout({ position: "left" })).toBe("side");
    expect(parseMenuLayout(null)).toBe("side");
    expect(parseMenuLayout("garbage")).toBe("side");
  });
});

describe("readMenuLayout", () => {
  beforeEach(() => {
    pooled.mockReset();
    __resetMenuLayoutCache();
  });
  it("is side when no database is configured", async () => {
    pooled.mockResolvedValue(null);
    expect(await readMenuLayout()).toBe("side");
  });
  it("is side when the table is missing (query throws)", async () => {
    pooled.mockRejectedValue(Object.assign(new Error('relation "public.erp_ui_settings" does not exist'), { code: "42P01" }));
    expect(await readMenuLayout()).toBe("side");
  });
  it("is side when the row is missing", async () => {
    pooled.mockResolvedValue([]);
    expect(await readMenuLayout()).toBe("side");
  });
  it("reads a saved top position", async () => {
    pooled.mockResolvedValue([{ value: { position: "top" } }]);
    expect(await readMenuLayout()).toBe("top");
  });
});

describe("top menu overflow", () => {
  it("keeps every group when all fit (no More)", () => {
    expect(fitMenuGroups([100, 100, 100], 300, 60)).toBe(3);
  });
  it("moves the groups that do not fit, leaving room for More", () => {
    expect(fitMenuGroups([100, 100, 100, 100], 350, 60)).toBe(2);
    expect(fitMenuGroups([100, 100, 100, 100], 399, 60)).toBe(3);
  });
  it("can move everything when the bar is tiny", () => {
    expect(fitMenuGroups([100, 100], 120, 60)).toBe(0);
  });
});
