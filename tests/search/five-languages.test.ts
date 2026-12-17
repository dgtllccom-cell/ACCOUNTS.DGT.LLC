import { describe, expect, it } from "vitest";
import { allowedMenuPages } from "@/components/layout/digital-dock-premium-sidebar";
import { translateHeader } from "@/lib/i18n/table-headers";
import { findPages } from "@/lib/search/page-finder";
import { pageNames, SUPPORTED_LANGUAGES_FOR_SEARCH } from "@/lib/search/page-names";

const pages = allowedMenuPages(["super_admin"], ["*:*"]).map((p) => ({ ...p, title: p.label, names: pageNames(p.label) }));

describe("every page of the menu is found by its name in each of the five languages", () => {
  it.each(SUPPORTED_LANGUAGES_FOR_SEARCH)("%s", (lang) => {
    const notFound = pages.filter((p) => !findPages(translateHeader(lang, p.label), pages, 20).some((f) => f.href === p.href)).map((p) => p.label);
    const untranslated = lang === "en" ? [] : pages.filter((p) => !/[؀-ۿ]/.test(translateHeader(lang, p.label))).map((p) => p.label);
    console.log(`${lang}: ${pages.length - notFound.length}/${pages.length} pages found by name`);
    expect({ notFound, untranslated }).toEqual({ notFound: [], untranslated: [] });
  });

  it("accepts the same letters typed on an Arabic or Persian keyboard", () => {
    const one = [{ href: "/a", label: "Cash Entry", title: "Cash Entry", section: "", names: ["کیش انٹری"] }];
    expect(findPages("كيش انٹري", one)).toHaveLength(1);
  });
});
