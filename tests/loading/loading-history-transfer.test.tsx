// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { PdHistory, type PdEntry } from "@/features/purchases/components/purchase-loading-bill-detail";

it("an untransferred loading is red, a transferred one is not", async () => {
  Object.assign(globalThis as any, { IS_REACT_ACT_ENVIRONMENT: true, React });
  const amounts = { purchase: 1, final: 1, paid: 1, paidFinal: 1, advance: 1, advanceFinal: 1, remaining: 0, remainingFinal: 0 };
  const entry = (key: string, untransferred: boolean) => ({ key, testId: key, untransferred, serial: key, date: "", importer: "", exporter: "", notify: "", remainingDate: "", remainingDays: null, goods: [], bl: "", blDate: "", vessel: "", qty: 1, gross: 1, net: 1, amounts,
    loadCountry: "", loadPort: "", loadDate: "", recCountry: "", recPort: "", recDate: "", containers: [], select: null, lane: null, location: null, next: null, actions: null }) as unknown as PdEntry;
  const host = document.createElement("div");
  await act(async () => { createRoot(host).render(<PdHistory lang="en" title="h" unit="BAGS" money={{ purchaseCurrency: "USD", finalCurrency: "AED" } as never} entries={[entry("a", true), entry("b", false)]} empty="" />); });
  expect(host.querySelector('[data-testid="a"]')!.className).toContain("bg-rose-50");
  expect(host.querySelector('[data-testid="b"]')!.className).not.toContain("rose");
});
