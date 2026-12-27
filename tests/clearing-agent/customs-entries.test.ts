import { describe, expect, it } from "vitest";
import { chargesOf, customsWorks, formOf, missingToClear, readEntry, workState } from "@/lib/clearing/customs-entries";

const stage = (id: string, over: object) => ({ id, countryName: "Pakistan", operation: "transit", handledBy: "external_agent", agentAccountId: "a1", agentAccountName: "Agent", entryPoint: "In", exitPoint: "Out", ...over });
const order = (over: object = {}) => ({
  loading_country_name: "China", receiving_country_name: "India", transport_mode: "by_sea", loading_customs_handled_by: "external_agent", loading_customs_agent_account_id: "a1", loading_customs_agent_account_name: "Agent",
  receiving_customs_required: false, intermediate_stages: [stage("up", { onwardMode: "by_road" }), stage("down", { onwardMode: "by_sea" }), stage("re", { operation: "re_export", onwardMode: "by_road" })], ...over
});

describe("customs forms", () => {
  it("knows the usual form of every place, and the sender's choice wins", () => {
    const o = order();
    expect(["loading", "stage-up", "stage-down", "stage-re", "receiving"].map((k) => formOf(o, k))).toEqual(["export", "up_transit", "down_transit", "export", "import"]);
    expect(formOf(order({ customs_forms: { loading: "import" } }), "loading")).toBe("import");
    expect(formOf(order({ customs_forms: { loading: "nonsense" } }), "loading")).toBe("export");
  });
  it("shows work only where customs is needed, as sent once it was given to the agent", () => {
    const works = customsWorks(order({ office_notes: { loading: { mark: "a:a1", at: "2026-12-27T10:00:00Z", by: "Me" } } }));
    expect(works.map((w) => w.key)).toEqual(["loading", "stage-up", "stage-down", "stage-re"]);
    expect(works.map((w) => w.sent)).toEqual([true, false, false, false]);
    expect(workState(works[0])).toBe("new");
  });
  it("keeps the form's own fields, refuses wrong ones and adds the charges", () => {
    const { values, wrong } = readEntry("import", { declarationNo: " GD-1 ", declarationDate: "2026-13-40", duty: "100.5", salesTax: "20", permitNo: "x", currency: "PKR" });
    expect(values).toEqual({ declarationNo: "GD-1", duty: "100.5", salesTax: "20", currency: "PKR" });
    expect(wrong.map((x) => x.key)).toEqual(["declarationDate"]);
    expect(chargesOf("import", values)).toBe(120.5);
    expect(missingToClear("import", values).map((x) => x.key)).toEqual(["declarationDate", "station", "releaseDate"]);
  });
});
