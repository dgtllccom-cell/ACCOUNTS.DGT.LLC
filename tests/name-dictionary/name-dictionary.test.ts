import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { arabicKey, detectNameLang, latinKey, nameKey, scriptMatches, tokenizeName, type NameLang } from "@/lib/name-dictionary/normalize";
import { NameDictionaryIndex, lookupName, mergeNameForms, resolveChoices, type NameComponent } from "@/lib/name-dictionary/engine";
import { planImport, validateTable, type ExistingComponent } from "@/lib/name-dictionary/import";
import { parseCsv } from "@/lib/name-dictionary/read-table";
import { runCoverage, toExamples } from "@/lib/name-dictionary/coverage";

// TEST-ONLY fixtures (tests/fixtures/name-dictionary) — never imported into any database.
const FIX = path.join(__dirname, "..", "fixtures", "name-dictionary");
const componentsCsv = parseCsv(readFileSync(path.join(FIX, "TEST-ONLY-components.csv"), "utf8"));

function buildIndex(): { index: NameDictionaryIndex; components: NameComponent[]; existing: ExistingComponent[] } {
  const table = validateTable(componentsCsv.headers, componentsCsv.records);
  const plan = planImport(table.rows, []);
  const components: NameComponent[] = [];
  plan.actions.forEach((a, i) => {
    if (a.kind !== "insert") return;
    components.push({ id: `c${i}`, type: a.row.type, status: a.row.status, forms: a.row.forms, variants: a.row.variants });
  });
  const existing = components.map((c) => ({ id: c.id, type: c.type, status: c.status, forms: c.forms, variants: c.variants ?? {} }));
  return { index: new NameDictionaryIndex(components), components, existing };
}

describe("normalisation", () => {
  it("folds Latin case, punctuation, doubled letters and final h", () => {
    expect(latinKey("Najeeb-Ullah")).toBe(latinKey("najeebulla"));
    expect(latinKey("HASSAN")).toBe(latinKey("Hasan"));
    expect(latinKey("Najeeb")).not.toBe(latinKey("Najib")); // vowels join only through approved variants
  });
  it("folds Arabic-script letter variants, diacritics, tatweel and ZWNJ", () => {
    expect(arabicKey("علي")).toBe(arabicKey("علی"));
    expect(arabicKey("كابل")).toBe(arabicKey("کابل"));
    expect(arabicKey("نجیب‌الله")).toBe(arabicKey("نجیب اللہ"));
    expect(arabicKey("مُحَمَّد")).toBe(arabicKey("محمد"));
    expect(arabicKey("مـحـمد")).toBe(arabicKey("محمد"));
    expect(arabicKey("پوپلزئی")).toBe(arabicKey("پوپلزی"));
    expect(arabicKey("ګل")).toBe(arabicKey("گل"));
  });
  it("detects the typed language and checks scripts", () => {
    expect(detectNameLang("Ali")).toBe("en");
    expect(detectNameLang("پېښور")).toBe("ps");
    expect(detectNameLang("قندھار")).toBe("ur");
    expect(detectNameLang("کابل", "fa")).toBe("fa");
    expect(scriptMatches("Karim", "ur")).toBe(false);
    expect(scriptMatches("کریم", "en")).toBe(false);
    expect(tokenizeName("  Haji   Najeebullah-Popalzai ")).toEqual(["Haji", "Najeebullah", "Popalzai"]);
    expect(nameKey("Kabul", "ur")).toBe(latinKey("Kabul"));
  });
});

describe("lookup — all five directions", () => {
  const { index } = buildIndex();
  const expected = { en: "Haji Najeebullah Popalzai", ur: "حاجی نجیب اللہ پوپلزئی", fa: "حاجی نجیب‌الله پوپلزی", ar: "حاجي نجيب الله بوبلزي", ps: "حاجي نجیب الله پوپلزی" };

  it("single approved name is found from every language", () => {
    for (const [lang, text] of [["en", "Kandahar"], ["ur", "قندھار"], ["fa", "قندهار"], ["ar", "قندهار"], ["ps", "کندهار"]] as Array<[NameLang, string]>) {
      const r = lookupName(index, text, lang);
      expect(r.status, `${lang}`).toBe("exact");
      expect(r.autoFill).toBe(true);
      expect(r.composed).toEqual({ en: "Kandahar", ur: "قندھار", fa: "قندهار", ar: "قندهار", ps: "کندهار" });
    }
  });

  it("compound name Haji Najeebullah Popalzai composes correctly from each of the five languages", () => {
    for (const lang of ["en", "ur", "fa", "ar", "ps"] as NameLang[]) {
      const r = lookupName(index, expected[lang], lang);
      expect(r.status, lang).toBe("composed");
      expect(r.autoFill).toBe(true);
      expect(r.needsReview).toBe(false);
      expect(r.composed).toEqual(expected);
      expect(r.segments.map((s) => s.matches[0].type)).toEqual(["title", "given", "tribe"]);
    }
  });

  it("approved spelling variants are recognised and the approved spelling is returned", () => {
    const r = lookupName(index, "Mohammed Ali", "en");
    expect(r.status).toBe("composed");
    expect(r.composed?.en).toBe("Muhammad Ali");
    expect(r.composed?.ur).toBe("محمد علی");
    expect(lookupName(index, "Najeeb Ullah Popalzay", "en").composed?.en).toBe("Najeebullah Popalzai");
  });

  it("a multi-word component wins over its parts", () => {
    const r = lookupName(index, "عبد الرحمن أجكزي", "ar");
    expect(r.segments).toHaveLength(2);
    expect(r.composed?.en).toBe("Abdul Rahman Achakzai");
  });

  it("same spelling for two types with identical forms is not ambiguous (Khan)", () => {
    const r = lookupName(index, "Khan", "en");
    expect(r.status).toBe("exact");
  });

  it("an ambiguous match is never chosen silently", () => {
    const r = lookupName(index, "احسان", "ur");
    expect(r.status).toBe("ambiguous");
    expect(r.autoFill).toBe(false);
    expect(r.composed).toBeNull();
    expect(r.candidates.map((c) => c.forms.en).sort()).toEqual(["Ehsan", "Ihsan"]);
    const picked = resolveChoices({ ...r, segments: r.segments }, { 0: r.candidates.find((c) => c.forms.en === "Ihsan")!.id });
    expect(picked.composed?.en).toBe("Ihsan");
    expect(picked.autoFill).toBe(true);
  });

  it("unknown names get a transliteration suggestion flagged for review, never auto-filled", () => {
    const r = lookupName(index, "Zarghun", "en");
    expect(r.status).toBe("unknown");
    expect(r.needsReview).toBe(true);
    expect(r.autoFill).toBe(false);
    expect(r.composed?.en).toBe("Zarghun");
    expect(r.composed?.ur).toMatch(/[\u0600-\u06FF]/);
    const p = lookupName(index, "Haji Zarghun Popalzai", "en");
    expect(p.status).toBe("partial");
    expect(p.autoFill).toBe(false);
    expect(p.composed?.ur.startsWith("حاجی ")).toBe(true);
  });

  it("review candidates are suggested as pending (forms offered) but never auto-fill", () => {
    const r = lookupName(index, "Gulalai", "en");
    expect(r.status).toBe("pending");
    expect(r.segments[0].status).toBe("pending");
    expect(r.autoFill).toBe(false);
    expect(r.needsReview).toBe(true);
    expect(r.composed?.ps).toBe("ګلالۍ");
    const c = lookupName(index, "Haji Gulalai", "en");
    expect(c.status).toBe("pending");
    expect(c.composed?.ur).toBe("حاجی گلالئی");
    expect(c.autoFill).toBe(false);
  });

  it("several different review candidates for one spelling require a choice", () => {
    const pendingIdx = new NameDictionaryIndex([
      { id: "a", type: "given", status: "needs_review", forms: { en: "Zahir", ur: "ظاہر", fa: "ظاهر", ar: "ظاهر", ps: "ظاهر" }, variants: { en: ["Zahyr"] } },
      { id: "b", type: "given", status: "needs_review", forms: { en: "Zaheer", ur: "ظہیر", fa: "ظهیر", ar: "ظهير", ps: "ظهیر" }, variants: { en: ["Zahyr"] } }
    ]);
    expect(lookupName(pendingIdx, "Zahir", "en").status).toBe("pending"); // exact spelling of one entry is not ambiguous
    const r = lookupName(pendingIdx, "Zahyr", "en");
    expect(r.status).toBe("ambiguous");
    expect(r.composed).toBeNull();
    const picked = resolveChoices(r, { 0: "b" });
    expect(picked.composed?.en).toBe("Zaheer");
    expect(picked.autoFill).toBe(false); // a chosen review candidate stays unverified
    expect(picked.needsReview).toBe(true);
  });

  it("prefix suggestions for a dropdown", () => {
    expect(index.suggest("Naj", "en").map((c) => c.forms.en)).toContain("Najeebullah");
    expect(index.suggest("پوپ", "ur").map((c) => c.forms.en)).toContain("Popalzai");
  });

  it("auto-fill never replaces a field the user edited", () => {
    const merged = mergeNameForms({ en: "Haji N. Popalzai", ur: "" }, expected, new Set<NameLang>(["en"]));
    expect(merged.en).toBe("Haji N. Popalzai");
    expect(merged.ur).toBe(expected.ur);
  });
});

describe("import validation — idempotent, never overwrites approved", () => {
  it("validates scripts, types and duplicates", () => {
    const table = validateTable(componentsCsv.headers, componentsCsv.records);
    expect(table.missing).toEqual([]);
    const plan = planImport(table.rows, []);
    expect(plan.counts.error).toBe(1); // invalid component_type
    const karim = plan.actions.find((a) => a.kind === "insert" && a.row.forms.en === "Karim");
    // same English + type twice in the file (Khan is two different types → fine); Bilal duplicate merged
    expect(karim && karim.kind === "insert" && karim.row.status).toBe("needs_review");
    expect(karim && karim.kind === "insert" && karim.row.reviewReasons).toContain("wrong_script_ur");
    // duplicate Bilal row in the same file is merged (variant "Belal" added), not inserted twice
    expect(plan.actions.filter((a) => a.kind === "insert" && a.row.forms.en === "Bilal")).toHaveLength(1);
  });

  it("re-importing the same file creates nothing", () => {
    const { existing } = buildIndex();
    const table = validateTable(componentsCsv.headers, componentsCsv.records);
    const plan = planImport(table.rows, existing);
    expect(plan.counts.insert).toBe(0);
    expect(plan.counts.update).toBe(0);
    expect(plan.counts.conflict).toBe(0);
  });

  it("an approved entry with different spellings is reported as a conflict and kept", () => {
    const { existing } = buildIndex();
    const changed = componentsCsv.records.map((r) => (r.en === "Kabul" ? { ...r, ur: "کابُل شہر" } : r));
    const plan = planImport(validateTable(componentsCsv.headers, changed).rows, existing);
    const c = plan.actions.find((a) => a.kind === "conflict");
    expect(c && c.kind === "conflict" && c.row.forms.en).toBe("Kabul");
    expect(plan.counts.update).toBe(0);
  });

  it("a new spelling of an already approved spelling of another name is not approved silently", () => {
    const { existing } = buildIndex();
    const extra = [...componentsCsv.records, { component_type: "place", en: "Kaabul City", ur: "کابل", fa: "کابل", ar: "كابل", ps: "کابل", variants_en: "", status: "approved", notes: "" }];
    const plan = planImport(validateTable(componentsCsv.headers, extra).rows, existing);
    const ins = plan.actions.find((a) => a.kind === "insert" && a.row.forms.en === "Kaabul City");
    expect(ins && ins.kind === "insert" && ins.row.status).toBe("needs_review");
  });

  it("component_id is the stable key: re-import with ids is idempotent and cross-group duplicates are flagged", () => {
    const headers = ["component_id", "group", "component_type", "en", "ur", "fa", "ar", "ps", "source_type", "status"];
    const recs = [
      { component_id: "PN-1", group: "Previous Pashtun list", component_type: "given name", en: "Adil", ur: "عادل", fa: "عادل", ar: "عادل", ps: "عادل", source_type: "x", status: "needs_review" },
      { component_id: "INT-9", group: "Kazakh names", component_type: "given name", en: "Adil", ur: "عادل", fa: "عادل", ar: "عادل", ps: "عادل", source_type: "x", status: "needs_review" },
      { component_id: "INT-10", group: "Owner terms", component_type: "unconfirmed clan / family spelling", en: "Malizai", ur: "ملیزئی", fa: "ملیزی", ar: "مليزاي", ps: "ملیزی", source_type: "x", status: "owner_confirmation" },
      { component_id: "INT-11", group: "Shared", component_type: "region / nationality descriptor", en: "Kabuli", ur: "کابلی", fa: "کابلی", ar: "كابلي", ps: "کابلی", source_type: "x", status: "needs_review" }
    ];
    const t = validateTable(headers, recs);
    expect(t.missing).toEqual([]);
    const plan = planImport(t.rows, []);
    expect(plan.counts.insert).toBe(4);
    const rows = plan.actions.flatMap((a) => (a.kind === "insert" ? [a.row] : []));
    expect(rows.map((r) => r.type)).toEqual(["given", "given", "tribe", "descriptor"]);
    expect(rows[2].status).toBe("owner_confirmation");
    expect(rows[0].reviewReasons).toContain("duplicate_en:INT-9");
    const existing = rows.map((r, i) => ({ id: `e${i}`, externalId: r.externalId, type: r.type, status: r.status, forms: r.forms, variants: r.variants }));
    const again = planImport(validateTable(headers, recs).rows, existing);
    expect(again.counts.insert).toBe(0);
    expect(again.counts.update).toBe(0);
    expect(again.counts.unchanged).toBe(4);
    // a file correction refreshes an unreviewed entry, but never one a reviewer edited
    const fixed = recs.map((r) => (r.component_id === "INT-11" ? { ...r, ar: "كابلى" } : r));
    expect(planImport(validateTable(headers, fixed).rows, existing).counts.update).toBe(1);
    expect(planImport(validateTable(headers, fixed).rows, existing.map((e) => ({ ...e, edited: true }))).counts.update).toBe(0);
  });

  it("spelling hints: Arabic with Persian/Urdu letters is flagged, گ→ج in Arabic is fine", () => {
    const t = validateTable(["component_type", "en", "ur", "fa", "ar", "ps"], [
      { component_type: "given", en: "Gulab", ur: "گلاب", fa: "گلاب", ar: "جلاب", ps: "ګلاب" },
      { component_type: "given", en: "Pervez", ur: "پرویز", fa: "پرویز", ar: "پرویز", ps: "پرویز" }
    ]);
    const [a, b] = t.rows as any[];
    expect(a.reviewReasons.filter((r: string) => r.startsWith("warn:"))).toEqual([]);
    expect(b.reviewReasons).toContain("warn:ar_non_arabic_letters");
  });

  it("new variants for an approved entry are only added", () => {
    const { existing } = buildIndex();
    const withVariant = componentsCsv.records.map((r) => (r.en === "Ali" ? { ...r, variants_en: "Aly" } : r));
    const plan = planImport(validateTable(componentsCsv.headers, withVariant).rows, existing);
    const a = plan.actions.find((x) => x.kind === "add_variants");
    expect(a && a.kind === "add_variants" && a.variants.en).toEqual(["Aly"]);
  });
});

describe("coverage harness (lookup examples, no records created)", () => {
  it("runs every example in all five directions", () => {
    const { index } = buildIndex();
    const csv = parseCsv(readFileSync(path.join(FIX, "TEST-ONLY-lookup-examples.csv"), "utf8"));
    const report = runCoverage(index, toExamples(csv.headers, csv.records));
    expect(report.examples).toBe(4);
    expect(report.checks).toBe(20);
    expect(report.failures).toEqual([]);
    expect(report.correct).toBe(20);
  });
});
