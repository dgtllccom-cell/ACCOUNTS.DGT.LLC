import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ServerLanguageProvider, useActiveLanguage } from "@/lib/i18n/use-active-language";

function LangProbe() {
  const lang = useActiveLanguage();
  return <span data-testid="lang">{lang}</span>;
}

describe("ServerLanguageProvider", () => {
  it("threads each SSR language directly to client components before hydration", () => {
    for (const expected of ["en", "ur", "ar", "fa", "ps"] as const) {
      const html = renderToString(
        <ServerLanguageProvider initialLang={expected}>
          <LangProbe />
        </ServerLanguageProvider>
      );
      expect(html).toContain(`>${expected}</span>`);
    }
  });
});
