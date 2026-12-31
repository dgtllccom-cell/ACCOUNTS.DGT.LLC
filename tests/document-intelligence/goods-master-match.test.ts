import { describe, expect, it } from "vitest";
import { matchGoodsMaster } from "@/lib/document-intelligence/goods-master-match";

const master = [
  { id: "wis", name: "Walnut In Shell", hs: "080231", brands: ["Golden Peak"] },
  { id: "wk", name: "Walnut Kernel", hs: "080232", brands: ["NIL", "DGT.LLC", "Golden Peak"], sizes: ["YUNNAN", "Light Halves"] },
  { id: "ak", name: "Almond Kernel", hs: "0802-12", brands: ["Sunrise"] },
  { id: "pk", name: "Pistachio Kernel", hs: "080252", brands: ["Green Gold"] },
];

describe("matchGoodsMaster", () => {
  it("reads the Dalian contract line as Walnut Kernel, brand YUNNAN, size Extra Light Halves (spelling slip allowed)", () => {
    expect(matchGoodsMaster("YUNNAN WALNUT KENRELS EXTRA LIGHT HALVES", master)).toEqual({ id: "wk", name: "Walnut Kernel", hs: "080232", brand: "YUNNAN", size: "Extra Light Halves" });
  });
  it("uses a master brand found in the text", () => {
    expect(matchGoodsMaster("Almond kernels Sunrise brand 27/30", master)).toMatchObject({ id: "ak", brand: "SUNRISE" });
  });
  it("matches nothing when no master name fits", () => {
    expect(matchGoodsMaster("Black pepper 550 GL", master)).toBeNull();
    expect(matchGoodsMaster("", master)).toBeNull();
  });
});
