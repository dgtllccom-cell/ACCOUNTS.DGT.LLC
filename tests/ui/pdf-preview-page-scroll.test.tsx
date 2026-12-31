import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfPreviewModal } from "@/components/ui/pdf-preview-modal";

(globalThis as any).React = React;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));
afterEach(cleanup);

it("leaves the page's own scrolling alone while it is closed, so the fixed left menu stays in place", () => {
  const { unmount } = render(<PdfPreviewModal />);
  expect(document.body.style.overflow).toBe("");
  unmount();
  expect(document.body.style.overflow).toBe("");
});
