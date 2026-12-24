"use client";
import { useEffect, useState } from "react";
import type { PaymentArea, PaymentSource, PostedBill, PaymentScopeCard } from "@/lib/journal/posted-payment-summary";

type Data = { rows: Array<PostedBill & { countryDisplay?: string; branchDisplay?: string }>; showUsd: boolean; scopeCard: PaymentScopeCard };
export function usePostedPaymentRegister(area: PaymentArea, source?: PaymentSource, refreshOn?: unknown, lang?: string) {
  const key = area + ":" + (source || "all") + ":" + (lang || "");
  const [state, setState] = useState<{ key: string; data: Data | null; failed: boolean }>({ key: "", data: null, failed: false });
  useEffect(() => {
    const controller = new AbortController();
    setState({ key, data: null, failed: false });
    void fetch("/api/erp/journal/posted-payment-register?" + new URLSearchParams({ area, source: source || "all", ...(lang ? { lang } : {}) }),
      { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async res => {
        const json = await res.json();
        if (!res.ok || !json.ok || !Array.isArray(json.data?.rows)) throw new Error("Register unavailable");
        if (!controller.signal.aborted) setState({ key, data: json.data, failed: false });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ key, data: null, failed: true }); });
    return () => controller.abort();
  }, [area, source, key, refreshOn, lang]);
  return state.key === key ? state : { key, data: null, failed: false };
}
