import { describe, expect, it } from "vitest";
import { splitReportPoints } from "@/lib/reports/report-text";

describe("splitReportPoints", () => {
  it("puts inline numbered points on their own lines", () => {
    expect(splitReportPoints("Report: 1. Load at Kashgar. 2. Tie the tarpaulin. 3. Count 2,500 cartons.")).toBe("Report:\n1. Load at Kashgar.\n2. Tie the tarpaulin.\n3. Count 2,500 cartons.");
  });
  it("leaves dates, decimals, amounts and already-listed text alone", () => {
    const s = "Loading 31-12-2026, 10.25 kg, USD 4,650.00 and 2 trucks.";
    expect(splitReportPoints(s)).toBe(s);
    const listed = "1. One\n2. Two";
    expect(splitReportPoints(listed)).toBe(listed);
  });
});
