"use client";

import { buildUniversalPrintHtml, type UniversalPrintInput } from "@/lib/reports/universal-print-engine";
import { printStore } from "@/lib/store/print-store";
import { slimWarehouseRegisterHtml } from "@/lib/reports/warehouse-print-style";

/** Warehouse register / ledger print: the universal engine's document (Print + PDF identical), made slim for A4. */
export function openWarehouseRegisterPrint(input: UniversalPrintInput) {
  const build = (lang?: string) => slimWarehouseRegisterHtml(buildUniversalPrintHtml(lang ? { ...input, lang: lang as UniversalPrintInput["lang"] } : input));
  printStore.openPrint(build(), input.title, {
    lang: input.lang as string | undefined, templateKey: `${input.moduleType ?? "inventory"}:${input.reportType ?? "register"}:warehouse`,
    rebuild: ({ lang }) => build(lang),
  });
}
