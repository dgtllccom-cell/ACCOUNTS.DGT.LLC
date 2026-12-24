"use client";
import { useEffect, useState } from "react";
import type { PaymentArea, PaymentSource, PostedBill, PaymentScopeCard } from "@/lib/journal/posted-payment-summary";

export type PostedPaymentRegisterData = { rows: Array<PostedBill & { countryDisplay?: string; branchDisplay?: string }>; showUsd: boolean; scopeCard: PaymentScopeCard };
export type PostedPaymentRegisterResult = { key: string; data: PostedPaymentRegisterData | null; failed: boolean };
export function usePostedPaymentRegister(area: PaymentArea, source?: PaymentSource, refreshOn?: unknown, lang?: string, enabled = true): PostedPaymentRegisterResult {
  const key = area + ":" + (source || "all") + ":" + (lang || "");
  const [state, setState] = useState<PostedPaymentRegisterResult>({ key: "", data: null, failed: false });
  useEffect(() => {
    if (!enabled) return;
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
  }, [area, source, key, refreshOn, lang, enabled]);
  return enabled && state.key === key ? state : { key, data: null, failed: false };
}
