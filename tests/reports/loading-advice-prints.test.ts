import { describe, expect, it } from "vitest";
import { buildLoadingPrint, type LoadingPrintInput } from "@/lib/reports/loading-advice-prints";

const input = (kind: "loading" | "container"): LoadingPrintInput => ({
  lang: "en", dir: "ltr", say: (_k, fb) => fb, kind,
  company: { name: "ACME <Trading>", branchLine: "Dubai", contact: "", logoUrl: "https://x.test/logo.png" },
  serial: "PLR-1", billNo: "AE-1", bl: "BL-1",
  parties: { shipper: { name: "Ningbo Co.", address: "" }, consignee: { name: "", address: "" }, notify: { name: "Haji", address: "Dubai" }, deliveryAgent: "" },
  places: { receipt: "", loadingPort: "Ningbo", loadingCountry: "China", dischargePort: "Khalifa", dischargeCountry: "UAE", delivery: "" },
  vessel: "COSCO", voyage: "", loadingDate: "2026-12-22", expectedArrival: "2027-02-01", unit: "BAGS",
  containers: [
    { no: "C1", size: "40 FT", seal: "S1", lines: [{ goods: "Licorice", hs: "121190", origin: "China" }], qty: 250, gross: 12500, net: 12375 },
    { no: "C2", size: "40 FT", seal: "S2", lines: [{ goods: "Licorice Powder", hs: "130212", origin: "China" }], qty: 250, gross: 12500, net: 12375 },
  ],
  amounts: { purchase: 8662.5, final: 31834.69, paid: 1250, remaining: 7412.5 }, currency: "USD", finalCurrency: "AED", rateLabel: "× 3.675",
  remarks: "", issue: "Dubai · 26/12/2026",
});

describe("loading prints", () => {
  it("prints the loading advice with parties, containers, total line and this loading's amount", () => {
    const html = buildLoadingPrint(input("loading"));
    expect(html).toContain("Loading advice");
    expect(html).toContain("Ningbo Co.");
    expect(html).toContain("Licorice Powder");
    expect(html).toContain("130212");
    expect(html).not.toMatch(/Bill of Lading/i);
    expect(html).toContain("500 BAGS");
    expect(html).toContain("8,662.50");
    expect(html).toContain("7,412.50");
    expect(html).toContain("ACME &lt;Trading&gt;");
    expect(html).toContain("size:A4 portrait");
  });
  it("prints a container slip and shows — for a missing party", () => {
    const html = buildLoadingPrint({ ...input("container"), containers: input("container").containers.slice(0, 1) });
    expect(html).toContain("Container loading slip");
    expect(html).toContain("—");
  });
});
