"use client";

import { useEffect, useMemo, useState } from "react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { studioWord, type StudioWordKey } from "@/lib/i18n/office-studio";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { RTL_PRINT_LANGS } from "@/lib/print-templates/render";
import type { PrintCompany, PrintLang } from "@/lib/print-templates/types";

export function useStudioWords() {
  const lang = useActiveLanguage() as PrintLang;
  return useMemo(() => ({ lang, dir: RTL_PRINT_LANGS.includes(lang) ? ("rtl" as const) : ("ltr" as const), w: (key: StudioWordKey) => studioWord(key, lang) }), [lang]);
}

/** The login's own company heading, from the ERP's branding records. */
export function useCompany(lang: PrintLang, given?: PrintCompany): PrintCompany {
  const [company, setCompany] = useState<PrintCompany>(given ?? { name: "" });
  useEffect(() => {
    if (given) return;
    let live = true;
    resolveDocumentBranding({}, lang).then((b) => {
      if (live) setCompany({ name: b.legalName || b.entityName || "", address: b.address, phone: b.phone, email: b.email, website: b.website, taxNumber: b.taxNumber, logoUrl: b.logoUrl, stampUrl: b.stampUrl });
    }).catch(() => { /* the heading stays empty; the document can still be printed */ });
    return () => { live = false; };
  }, [lang, given]);
  return company;
}
