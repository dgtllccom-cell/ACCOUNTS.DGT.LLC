import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";

vi.mock("@/lib/api/client", () => ({ apiPost: vi.fn(async () => ({ publicUrl: "http://erp.test/ext/kyc/sample" })) }));
import { KycLinkButton } from "@/features/accounts/components/kyc-link-button";

(globalThis as any).React = React;

describe("customer form link button", () => {
  it("opens the link window on the page body, above the account popup it sits in", async () => {
    const view = render(<KycLinkButton accountId="a1" lang="en" />);
    fireEvent.click(view.getByTestId("kyc-link-button"));
    await waitFor(() => view.getByTestId("kyc-link-url"));
    expect(view.getByTestId("kyc-link-url").textContent).toBe("http://erp.test/ext/kyc/sample");
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
