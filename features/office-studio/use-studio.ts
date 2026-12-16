"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { studioWord, type StudioWordKey } from "@/lib/i18n/office-studio";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { RTL_PRINT_LANGS } from "@/lib/print-templates/render";
import type { PrintCompany, PrintLang } from "@/lib/print-templates/types";

export function useStudioWords() {
  const lang = useActiveLanguage() as PrintLang;
  return useMemo(() => ({ lang, dir: RTL_PRINT_LANGS.includes(lang) ? ("rtl" as const) : ("ltr" as const), w: (key: StudioWordKey) => studioWord(key, lang) }), [lang]);
}

const COMPANY_KEY = "office-studio-company";
const COMPANY_FIELDS = ["name", "address", "phone", "email", "website", "taxNumber", "logoUrl", "stampUrl"] as const;

function readCompany(): PrintCompany | null {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPANY_KEY) ?? "null") as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") return null;
    const own = Object.fromEntries(COMPANY_FIELDS.map((f) => [f, typeof raw[f] === "string" ? raw[f] : ""])) as unknown as PrintCompany;
    return COMPANY_FIELDS.some((f) => own[f]) ? own : null;
  } catch { return null; }
}

/**
 * Whose name is printed. What the user typed on this device comes first; without it, the login's own branch from the
 * ERP's branding records; without that, nothing. No company is ever built into the program.
 */
export function useCompany(lang: PrintLang, useBranch = true) {
  const [branch, setBranch] = useState<PrintCompany>({ name: "" });
  const [own, setOwn] = useState<PrintCompany | null>(null);
  const [stored, setStored] = useState(true);
  useEffect(() => { setOwn(readCompany()); }, []);
  useEffect(() => {
    if (!useBranch) return;
    let live = true;
    resolveDocumentBranding({}, lang).then((b) => {
      if (live) setBranch({ name: b.legalName || b.entityName || "", address: b.address, phone: b.phone, email: b.email, website: b.website, taxNumber: b.taxNumber, logoUrl: b.logoUrl, stampUrl: b.stampUrl });
    }).catch(() => { /* the heading stays empty; the document can still be printed */ });
    return () => { live = false; };
  }, [lang, useBranch]);
  const save = useCallback((next: PrintCompany | null) => {
    setOwn(next);
    try { if (next) localStorage.setItem(COMPANY_KEY, JSON.stringify(next)); else localStorage.removeItem(COMPANY_KEY); setStored(true); } catch { setStored(false); }
  }, []);
  return { company: own ?? branch, isOwn: own !== null, stored, save };
}
