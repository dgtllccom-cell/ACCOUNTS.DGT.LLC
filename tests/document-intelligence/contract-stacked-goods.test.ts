import { describe, expect, it } from "vitest";
import { parseTradeContract } from "@/lib/document-intelligence/contract-parser";
import { extractLineItems } from "@/lib/document-intelligence/extractors";

// the goods table of a digital PDF whose cells come out one under the other (Dalian contract, 31-Dec-2026)
const TEXT = `ORIGINAL SALES CONTRACT
Contract NO./: DSA2025-0908 Date: September 8, 2025
Seller:DALIAN SUNSHINE IMP.& EXP .
Buyer（买方）：DAMMAN GENERAL TRADING LLC.
1.Commodity&Specification 2.Quantity 3.Packing 4.Unit price&Terms 5.Amount
YUNNAN WALNUT KENRELS
EXTRA LIGHT HALVES
Halves:>90%
Extra Light:>90%
Packed in 10kg net weight blank
carton, no mark
112.5TONS
(11250CTNS)
10KG
Net Weight
By refrigerator
container
CFRJebel Ali,UAE
USD5030/TON $565,875.00
TOTAL 112.5TONS
11250CTNS
USD565,875.00
TOTAL VALUE: $565,875.00 SAY U.S DOLLAR FIVE HUNDRED SIXTY FIVE THOUSAND EIGHT HUNDRED SEVENTY FIVE ONLY.
1. Packing: AS MENTIONED ABOVE`;

describe("contract goods table printed as stacked cells", () => {
  it("reads goods, specification, quantity, packages, unit price and amount", () => {
    const c = parseTradeContract(TEXT);
    expect(c.goods).toHaveLength(1);
    expect(c.goods[0]).toMatchObject({
      description: "YUNNAN WALNUT KENRELS EXTRA LIGHT HALVES", quantity: 112.5, unit: "MT", unitPrice: 5030, amount: 565875,
      currency: "USD", consistent: true, packages: 11250, packageUnit: "CTNS", kgPerPackage: 10,
    });
    expect(c.goods[0].specification).toContain("Halves:>90%");
    expect(c.total?.amount).toBe(565875);
  });
  it("gives the review a full item line", () => {
    const [li] = extractLineItems(TEXT, []);
    expect(li).toMatchObject({ quantity: 112.5, unit: "mt", packages: 11250, netWeight: 112500, unitPrice: 5030, amount: 565875 });
  });
});
