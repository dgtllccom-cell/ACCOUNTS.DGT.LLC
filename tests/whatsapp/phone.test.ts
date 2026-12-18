import { describe, it, expect } from "vitest";
import { callingCode, toInternational } from "@/lib/whatsapp/phone";

describe("phone to international form", () => {
  it("gives one form for every way the same Pakistani number was typed", () => {
    for (const typed of ["00923337764088", "92333-7764088", "92 333-7764088", "03337764088", "+92 333 7764088", "333 7764088"]) {
      expect(toInternational(typed, "92")).toBe("+923337764088");
    }
  });

  it("keeps a number that already carries its own country code, even in another country's account", () => {
    expect(toInternational("+971 54 481 6664", "92")).toBe("+971544816664");
    expect(toInternational("+86 13804284481", "971")).toBe("+8613804284481");
  });

  it("adds the account's country code to a local number", () => {
    expect(toInternational("054 481 6664", "971")).toBe("+971544816664");
  });

  it("drops a trunk 0 written after the code", () => {
    expect(toInternational("93 070-3623705", "92")).toBe("+93703623705");
  });

  it("refuses placeholders and short junk", () => {
    expect(toInternational("0000000000000", "92")).toBeNull();
    expect(toInternational("000000000", "92")).toBeNull();
    expect(toInternational("09231111", "92")).toBeNull();
    expect(toInternational("", "92")).toBeNull();
    expect(toInternational("0300 1234567", "")).toBeNull();
  });

  it("reads the code from the country row, or from the country when the row has none", () => {
    expect(callingCode("+971", "AE")).toBe("971");
    expect(callingCode(null, "OM")).toBe("968");
    expect(callingCode(null, "ZZ")).toBe("");
  });
});
