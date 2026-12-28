"use client";

/**
 * Stock pipeline: click a bill and the whole bill opens (owner's approved demo, 28-Dec-2026) — who bought, from whom and to whom it was
 * sold on top, then the bill, loading and stock reports, the goods, every loading and the sales. READ-ONLY: built from the SAME rows as
 * the bill's table line, so every figure adds up to that line.
 */
import React, { useMemo } from "react";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { RecordWindow } from "@/components/design/record-view";
import { stockBillView, type StockParties } from "@/lib/stock-journal/record-views";
import type { BillDetail } from "@/lib/stock-journal/bill-detail";

export function StockPipelineBillDetail({ s, detail, parties, scope, onClose }: { s: ErpScreen; detail: BillDetail; parties?: StockParties; scope?: React.ComponentProps<typeof RecordWindow>["scope"]; onClose: () => void }) {
  const view = useMemo(() => stockBillView((k, en) => s.tGlobal(`rv.${k}`, en), detail, parties ?? {}, (u) => (u ? translateValue(s.lang, u) : "")), [s, detail, parties]);
  return <RecordWindow lang={s.lang} view={view} onClose={onClose} formKey="record|stock-bill" scope={scope} testId="stp-bill-detail" />;
}
