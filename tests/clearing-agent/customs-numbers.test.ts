import { expect, it } from "vitest";
import { STARTING_NAMES, besideNumbers, cleanNames, cleanNumbers, namesFor, numbersOf, wayOfPlace, withNumbers } from "@/lib/clearing/customs-numbers";
import { ENTRY_FIELDS, missingToClear, readEntry } from "@/lib/clearing/customs-entries";
import { cleanSetup, keepHidden } from "@/lib/clearing/entry-fields";

const of = (...x: Parameters<typeof namesFor>) => namesFor(...x).map((y) => y.name);
it("every country has its own names, by form and by way", () => {
  expect(of(undefined, "Pakistan", "import", "by_road")).toEqual(["GD No.", "Barnama No.", "Kanta Parchi No.", "IGM No.", "Gate Pass No."]);
  expect(of(undefined, "pakistan", "export", "by_sea")).toEqual(["GD No.", "Kanta Parchi No.", "EGM No.", "Gate Pass No."]);
  expect(of(undefined, "India", "export")[0]).toBe("Shipping Bill No."); expect(of(undefined, "Uzbekistan", "import")).toEqual(["Declaration No. (GD)", "Manifest No."]);
});
it("the way of a place is how the goods come to it", () => {
  const o = { transport_mode: "by_sea", intermediate_stages: [{ id: "a", onwardMode: "by_road" }, { id: "b", onwardMode: "by_rail" }] };
  expect(["loading", "stage-a", "stage-b", "receiving"].map((k) => wayOfPlace(o, k))).toEqual(["by_sea", "by_sea", "by_road", "by_rail"]);
});
it("the numbers fill the fields the table and the clearing check read", () => {
  const names = namesFor(undefined, "Pakistan", "import"), list = [{ key: "n_pk_gd", name: "GD No.", no: "KAPW-1", date: "2026-12-01" }, { key: "n_pk_igm", name: "IGM No.", no: "IGM-2", date: "2026-12-02" }];
  const v = withNumbers({ station: "Karachi", releaseDate: "2026-12-03" }, list, names), { values } = readEntry("import", v);
  expect(values).toMatchObject({ declarationNo: "KAPW-1", declarationDate: "2026-12-01", manifestNo: "IGM-2" }); expect(missingToClear("import", values)).toEqual([]); expect(cleanNumbers(values.numbers)).toEqual(list);
  expect(besideNumbers(ENTRY_FIELDS.import, names).map((f) => f.key)).not.toContain("declarationNo");
  // taken off again: nothing stays behind
  const gone = readEntry("import", withNumbers(values, [], names)).values; expect(gone.declarationNo).toBeUndefined(); expect(keepHidden(ENTRY_FIELDS.import, values, gone).numbers).toBeUndefined();
});
it("an entry written before shows its declaration as a number", () => {
  expect(numbersOf({ declarationNo: "GD-9", declarationDate: "2026-01-02", manifestNo: "M-1" }, namesFor(undefined, "Pakistan", "import"))).toEqual([{ key: "n_pk_gd", name: "GD No.", no: "GD-9", date: "2026-01-02" }, { key: "n_pk_igm", name: "IGM No.", no: "M-1", date: "" }]);
});
it("reads only whole names and numbers, and keeps them in the setting", () => {
  expect(cleanNumbers("not json")).toEqual([]); expect(cleanNumbers([{ key: "zz", name: "EGM", no: " 7 ", date: "2026-13-40" }, { name: "x" }])).toEqual([{ key: "", name: "EGM", no: "7", date: "" }]);
  expect(cleanNames(undefined)).toBeUndefined(); expect(cleanSetup({ names: [{ key: "n_test1", name: " EGM  No. ", country: "Pakistan", forms: ["export", "nope"], ways: ["by_road", "by_sea", "by_air", "by_rail"], fills: "duty" }, { key: "bad", name: "x" }] }).names).toEqual([{ key: "n_test1", name: "EGM No.", country: "Pakistan", forms: ["export"], ways: [] }]);
  expect(cleanNames(STARTING_NAMES)).toEqual(STARTING_NAMES);
});
