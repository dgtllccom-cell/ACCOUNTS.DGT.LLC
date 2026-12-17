import { describe, it, expect } from "vitest";
import { buildDirectory, splitNumbers, toCsv } from "@/lib/whatsapp/directory";

const entry = (name: string, numbers: string[], countryId = "ae") => ({ name, numbers, countryId, country: "UAE", branch: "Dubai" });

describe("WhatsApp contacts list", () => {
  it("shows a number once and a name once", () => {
    const rows = buildDirectory([
      entry("Ali", ["054 481 6664"]),
      entry("Ali Trading", ["+971544816664"]),
      entry("ali", ["0501112222"]),
      entry("Sara", ["0509998888"]),
      entry("No number", []),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].numbers).toEqual(["+971544816664", "0501112222"]);
    expect(rows[0].names).toEqual(["Ali", "Ali Trading"]);
  });

  it("keeps the same name in two countries apart, and splits two numbers in one field", () => {
    expect(buildDirectory([entry("Ali", ["0501112222"]), entry("Ali", ["03001234567"], "pk")])).toHaveLength(2);
    expect(splitNumbers("0300 1234567 / 0301-7654321")).toEqual(["0300 1234567", "0301-7654321"]);
  });

  it("does not let a cell run as a formula", () => {
    expect(toCsv(["h"], [["=1+1"]])).toContain('"\t=1+1"');
  });
});
