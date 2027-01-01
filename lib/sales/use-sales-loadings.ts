"use client";

import { useEffect, useState } from "react";
import { loadSalesLoadingPages } from "@/lib/sales/loading-pagination";
import type { LoadingRecord } from "@/lib/sales/loading-workflow";

/** The loadings already saved for sales bills, so that a payment list shows where the goods were loaded. Without them the bill's own plan is shown. */
export function useSalesLoadings(on: boolean, source: "booking" | "local"): LoadingRecord[] {
  const [records, setRecords] = useState<LoadingRecord[]>([]);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    loadSalesLoadingPages(new URLSearchParams({ source }), stop.signal).then((data) => { if (!stop.signal.aborted) setRecords(data.records); }).catch(() => {});
    return () => stop.abort();
  }, [on, source]);
  return records;
}
