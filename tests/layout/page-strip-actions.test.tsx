// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { PageStripActions } from "@/components/layout/page-strip-actions";

afterEach(() => { cleanup(); document.body.innerHTML = ""; });

describe("PageStripActions", () => {
  it("renders the buttons in place when the page strip is not on screen", () => {
    render(<div data-testid="host"><PageStripActions><button>Print</button></PageStripActions></div>);
    expect(screen.getByTestId("host").textContent).toContain("Print");
  });

  it("moves the buttons into the strip's actions slot, keeping their handlers", async () => {
    const slot = document.createElement("div");
    slot.id = "erp-page-actions-slot";
    document.body.appendChild(slot);
    let clicked = 0;
    render(<div data-testid="host"><PageStripActions testId="moved"><button onClick={() => { clicked++; }}>Print</button></PageStripActions></div>);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.getByTestId("host").textContent).not.toContain("Print");
    const moved = slot.querySelector("[data-strip-actions]") as HTMLElement;
    expect(moved).toBeTruthy();
    (moved.querySelector("button") as HTMLButtonElement).click();
    expect(clicked).toBe(1);
  });
});
