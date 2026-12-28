import React from "react";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { LsLoadingNos } from "@/features/purchases/components/loading-statement-chrome";

const e = (n: number) => ({ key: `k${n}`, no: `PLR-${n}`, date: `2${n}/12/2026`, serials: [`G-${n}`] });
const cell = (n: number) => render(<table><tbody><tr><LsLoadingNos entries={Array.from({ length: n }, (_, i) => e(i + 1))} emptyText="No loading yet" /></tr></tbody></table>);
it("shows only how many loading entries a bill has; a click opens each with its number and date", () => {
  cell(5);
  const b = screen.getByTestId("ls-entries");
  expect(b.textContent).toContain("5 Entries"); expect(screen.queryByText("PLR-3")).toBeNull();
  fireEvent.click(b);
  expect(screen.getByText("PLR-3")).toBeDefined(); expect(screen.getByText("23/12/2026")).toBeDefined();
  fireEvent.click(b); expect(screen.queryByText("PLR-3")).toBeNull();
});
it("says so when nothing is loaded, and one entry in the singular", () => {
  cell(0); expect(screen.getByText("No loading yet")).toBeDefined();
  cell(1); expect(screen.getByTestId("ls-entries").textContent).toBe("1 Entry");
});
