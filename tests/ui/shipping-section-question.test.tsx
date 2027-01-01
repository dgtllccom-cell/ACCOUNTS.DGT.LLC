import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ShippingSectionQuestion } from "@/features/accounts/components/shipping-section-question";

(globalThis as any).React = React;
afterEach(cleanup);

describe("Shipping Line chosen on a business account", () => {
  it("asks business or shipping section", () => {
    const business = vi.fn(), shipping = vi.fn(), cancel = vi.fn();
    render(<ShippingSectionQuestion onBusiness={business} onShipping={shipping} onCancel={cancel} />);
    fireEvent.click(screen.getByTestId("shipq-business")); fireEvent.click(screen.getByTestId("shipq-shipping"));
    expect(business).toHaveBeenCalledOnce(); expect(shipping).toHaveBeenCalledOnce(); expect(cancel).not.toHaveBeenCalled();
  });
  it("both places where the form offers Shipping Line ask first, and Business means category Clearing Agent", () => {
    const form = readFileSync("features/accounts/components/new-account-setup.tsx", "utf8");
    expect(form).toContain("if (dom === \"shipping\") askShipping(openIn)");
    expect(form).toContain("askShipping(() => handleTradeKindChange(kind))");
    expect(form).toMatch(/chooseBusinessForShipping\(\)[\s\S]{0,260}setCategory\("AG"\)/);
    expect(form).toContain("<ShippingSectionQuestion");
  });
});
