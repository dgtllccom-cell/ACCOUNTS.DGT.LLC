"use client";

import { Download, Printer } from "lucide-react";
import { RowMoreMenu } from "@/components/layout/top-bar-tools";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

/**
 * ⋮ → Print / PDF Download for a page that draws its own top bar (so the global ERP bar and its ⋮ step aside).
 * Uses the shared engine: the page's own content (or the open window) goes to the print preview — slim A4,
 * thin grid lines, no menus or buttons — where Print and "Download PDF" both work. Presentation only.
 */
export function PagePrintMenu({ title }: { title?: string }) {
  const lang = useActiveLanguage();
  const run = () => {
    void import("@/lib/reports/print-dom-fragment").then(({ printScreen }) => printScreen(title));
  };
  return (
    <span className="no-print inline-flex" data-print-exclude>
      <RowMoreMenu label={t(lang, "tb.more_actions", "More actions")}>
        <button type="button" role="menuitem" onClick={run}>
          <Printer className="h-4 w-4" aria-hidden />
          {t(lang, "pa.print", "Print")}
        </button>
        <button type="button" role="menuitem" onClick={run}>
          <Download className="h-4 w-4" aria-hidden />
          {t(lang, "pa.pdf_download", "PDF Download")}
        </button>
      </RowMoreMenu>
    </span>
  );
}
