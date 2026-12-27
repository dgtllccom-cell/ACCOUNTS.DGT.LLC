// @vitest-environment jsdom
import React, { useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
(globalThis as any).React = React;
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/dashboard/sales/demo", push: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => nav, useSearchParams: () => new URLSearchParams() }));
import { DemoTopBar } from "@/components/design/demo-kit";
import { ErpPageActions } from "@/components/layout/erp-page-actions";
import { PageStripActions } from "@/components/layout/page-strip-actions";
import { TopBarTools } from "@/components/layout/top-bar-tools";

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const Frame = ({ children }: { children: React.ReactNode }) => <main data-erp-content=""><ErpPageActions />{children}</main>;
afterEach(() => { cleanup(); nav.push.mockClear(); });

describe("one bar per page", () => {
  it("puts Back, the page's moved buttons and Actions inside the page's blue bar", async () => {
    render(<Frame><DemoTopBar title="Sales" /><PageStripActions><button>Print list</button></PageStripActions></Frame>);
    await settle();
    const bar = screen.getByTestId("demo-top");
    expect(bar.textContent).toContain("Back"); expect(bar.textContent).toContain("Print list"); expect(bar.textContent).toContain("Actions");
    expect(screen.getByTestId("erp-page-strip").hidden).toBe(true);
    expect(screen.getAllByTestId("erp-strip-back")).toHaveLength(1);
    screen.getByTestId("erp-strip-back").click();
    expect(nav.push).toHaveBeenCalled();
  });
  it("is itself the bar on a page without one, and takes its buttons back when the page's bar goes", async () => {
    let hide = () => {};
    const Page = () => { const [on, setOn] = useState(true); hide = () => setOn(false); return on ? <DemoTopBar title="Sales" /> : <p>Other page</p>; };
    render(<Frame><Page /></Frame>);
    await settle();
    act(() => hide());
    // at once, before the next page looks for the slot
    const strip = screen.getByTestId("erp-page-strip");
    expect(strip.hidden).toBe(false); expect(strip.contains(document.getElementById("erp-page-actions-slot"))).toBe(true); expect(strip.textContent).toContain("Back");
  });
  it("keeps the page's own Back and does not add a second one", async () => {
    render(<Frame><DemoTopBar title="Sales" onBack={() => undefined} backLabel="Back to list" /></Frame>);
    await settle();
    expect(screen.getByTestId("demo-top").querySelector('[data-in-band="own"]')).toBeTruthy();
  });
  it("does not use a bar in a window or in a page with its own header", async () => {
    render(<Frame><div role="dialog"><DemoTopBar title="Window" /></div></Frame>);
    await settle();
    expect(screen.getByTestId("erp-page-strip").hidden).toBe(false);
  });
  it("gives a page's title and buttons to the strip instead of a second bar", async () => {
    render(<Frame><TopBarTools title="Customers"><button>Add Customer</button></TopBarTools></Frame>);
    await settle();
    expect(screen.queryByTestId("tb-bar")).toBeNull();
    expect(screen.getByTestId("erp-page-strip").textContent).toContain("Add Customer");
  });
});
