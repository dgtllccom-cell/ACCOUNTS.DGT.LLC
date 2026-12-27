import { describe, expect, it } from "vitest";
import { chargesOf, missingToClear, readEntry } from "@/lib/clearing/customs-entries";
import { cleanSetup, fieldsOf, keepHidden } from "@/lib/clearing/entry-fields";

const own = { key: "x_ticket1", name: "Ticket No.", type: "text", group: "declaration", must: true }, tax = { key: "x_newtax1", name: "New Tax", type: "text", group: "charges" };

describe("Agent Entry Master Form", () => {
  it("adds own fields to one form only, and a charge is always an amount", () => {
    const setup = cleanSetup({ import: { own: [own, tax] } });
    expect(fieldsOf("import", setup).slice(-2)).toMatchObject([{ key: "x_ticket1", must: true }, { key: "x_newtax1", type: "number" }]);
    expect(fieldsOf("export", setup).some((f) => f.key.startsWith("x_"))).toBe(false);
  });
  it("own fields are read, needed and counted like the ERP's own", () => {
    const fields = fieldsOf("import", cleanSetup({ import: { own: [own, tax] } })), { values, wrong } = readEntry("import", { duty: "100", x_newtax1: "25", x_other: "no" }, fields);
    expect(wrong).toEqual([]);
    expect(values).toEqual({ duty: "100", x_newtax1: "25" });
    expect(chargesOf("import", values, fields)).toBe(125);
    expect(missingToClear("import", values, fields).map((f) => f.key)).toContain("x_ticket1");
  });
  it("a field left out is neither shown nor needed, and what was written in it stays", () => {
    const fields = fieldsOf("import", cleanSetup({ import: { rules: { station: { off: true }, hsCode: { must: true } } } }));
    expect(fields.some((f) => f.key === "station")).toBe(false);
    expect(missingToClear("import", {}, fields).map((f) => f.key)).toEqual(["declarationNo", "declarationDate", "hsCode", "releaseDate"]);
    expect(keepHidden(fields, { station: "Karachi", hsCode: "1", currency: "AED" }, { hsCode: "2" })).toEqual({ station: "Karachi", hsCode: "2" });
  });
  it("leaves out what does not belong in the setting", () => {
    expect(cleanSetup({ import: { rules: { nothing: { off: true }, duty: { off: "yes" } }, own: [{ ...own, key: "duty" }, { ...own, name: " " }, { ...own, group: "x" }, own, own] }, other: {} })).toEqual({ import: { own: [own] } });
    expect(cleanSetup(null)).toEqual({});
  });
});
