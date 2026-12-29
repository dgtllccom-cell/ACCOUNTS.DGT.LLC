// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getUiDictionaries } from "@/lib/i18n/ui";
import { COMPONENT_TYPES } from "@/lib/name-dictionary/engine";

describe("Name Dictionary review screen — no raw values", () => {
  const dicts = getUiDictionaries() as Record<string, Record<string, string>>;
  const keys = [
    ...COMPONENT_TYPES.map((t) => `namedict.type_${t}`),
    ...["error", "conflict", "needs_review", "failed"].map((k) => `namedict.imp_kind_${k}`),
    "namedict.imp_missing_columns", "namedict.imp_invalid_type", "namedict.imp_same_as_line", "namedict.imp_approved_kept"
  ];
  it("every name type (incl. descriptor) and import-problem label exists in all five languages", () => {
    for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
      for (const k of keys) {
        expect(dicts[lang][k], `${lang} ${k}`).toBeTruthy();
        if (lang !== "en") expect(dicts[lang][k], `${lang} ${k}`).not.toBe(dicts.en[k]);
      }
    }
    expect(dicts.en["namedict.type_descriptor"]).not.toBe("descriptor");
  });
});
