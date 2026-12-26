"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Palette } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { PageStripActions } from "@/components/layout/page-strip-actions";

/**
 * Cash Entry visual style — appearance ONLY. It sets one attribute (`data-cash-style`) on the page wrapper; the matching CSS in
 * app/cash-entry-styles.css re-skins the existing form. It never touches the form's data, fields, validation or behaviour, and it is
 * stored separately from the Light / Dark / System setting (`erp_theme_mode`), so the two can be combined freely.
 */
export type CashEntryStyle = "standard" | "titanium" | "swiss" | "executive";
const STYLES: CashEntryStyle[] = ["standard", "titanium", "swiss", "executive"];
const STORAGE_KEY = "erp_cash_style";

export function CashEntryStyleScope({
  lang,
  hideBar = false,
  children
}: {
  lang?: string | null;
  hideBar?: boolean;
  children: ReactNode;
}) {
  const s = useErpScreen("cashstyle", lang);
  // "standard" on the server and on first paint (no hydration mismatch), then the saved choice
  const [style, setStyle] = useState<CashEntryStyle>("standard");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as CashEntryStyle | null;
      if (saved && STYLES.includes(saved)) setStyle(saved);
    } catch {}
  }, []);
  const choose = (next: CashEntryStyle) => {
    setStyle(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
  };
  const labels: Record<CashEntryStyle, string> = {
    standard: s.t("standard", "Standard"),
    titanium: s.t("titanium", "Titanium Dark FinTech"),
    swiss: s.t("swiss", "Swiss Minimalist"),
    executive: s.t("executive", "Executive Split Desk"),
  };
  return (
    <div className="space-y-2" data-cash-style={style} dir={s.dir}>
      {!hideBar && (
        // Owner 26-Dec-2026: the style choice moves up into the white strip next to Back, as one small dropdown
        <PageStripActions testId="cash-style-strip">
          <label className="no-print inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground" data-cash-style-bar title={s.t("hint", "Appearance only — your entries and data are not affected.")}>
            <Palette className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">{s.t("label", "Visual style")}</span>
            <select aria-label={s.t("label", "Visual style")} value={style} onChange={(e) => choose(e.target.value as CashEntryStyle)}
              className="bg-transparent text-[11px] font-bold text-foreground outline-none">
              {STYLES.map((id) => <option key={id} value={id}>{labels[id]}</option>)}
            </select>
          </label>
        </PageStripActions>
      )}
      {children}
    </div>
  );
}
