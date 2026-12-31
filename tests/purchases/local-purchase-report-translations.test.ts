import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readReports, reportText, withReport } from "@/lib/purchases/local-purchase-wizard";

const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("local purchase reports in the selected language", () => {
  const stored = {
    reports: {
      loading: { text: "Received at Jebel Ali warehouse.", savedAt: "2026-12-31T00:00:00Z", savedBy: "SA", translations: { ur: "جبل علی گودام میں وصول ہوا۔", xx: "ignored" } },
      payment: { text: "30 days credit." },
    },
  };

  it("keeps saved translations and shows the reader's language", () => {
    const r = readReports(stored);
    expect(r.loading.translations).toEqual({ ur: "جبل علی گودام میں وصول ہوا۔" });
    expect(reportText(r.loading, "ur")).toBe("جبل علی گودام میں وصول ہوا۔");
    expect(reportText(r.loading, "ar")).toBe("Received at Jebel Ali warehouse.");
    expect(reportText(r.payment, "fa")).toBe("30 days credit.");
    expect(r.goods.text).toBe("");
  });

  it("re-writing a report drops its old translations only", () => {
    const r = withReport(readReports(stored), "loading", "New text", "SA");
    expect(r.loading.text).toBe("New text");
    expect(r.loading.translations).toBeUndefined();
    expect(r.payment.text).toBe("30 days credit.");
  });

  it("the bill prints all four reports, and the reports route changes nothing but the reports", () => {
    const view = src("lib/purchases/local-bill-view.ts");
    expect(view).toContain("loading: d.loadingReport");
    expect(view).toContain("quantity: d.goodsReport");
    expect(view).toContain("final: d.finalReport ||");
    const route = src("app/api/erp/purchases/local-purchase/[id]/reports/route.ts");
    expect(route).toContain("jsonb_set(coalesce(loading_details, '{}'::jsonb), '{reports}'");
    expect(route).not.toMatch(/roznamcha_lines|ledgers|final_cost\s*=|stock_movements/);
  });
});
