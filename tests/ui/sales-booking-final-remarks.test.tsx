import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";
// @ts-expect-error JSX view module
import { SalesBookingStep5 } from "@/features/sales/components/sales-booking-step5.jsx";

const pdf = vi.hoisted(() => ({ printedContent: vi.fn() }));
vi.mock("html2pdf.js", () => ({
  default: () => ({
    set: () => ({
      from: (element: HTMLElement) => ({ save: async () => { pdf.printedContent(element.innerHTML); } }),
    }),
  }),
}));

const base = { salesOrderNo: "QA-SALES-REMARKS", salesDate: "2026-12-03" };
const notes = {
  goodsEntryRemarks: "Packing note from goods entry",
  orderReportRemarks: "Independent goods inspection note",
  salesReportRemarks: "Final journal narration note",
  loadingReport: "Loading checkpoint note",
  paymentReport: "Payment reconciliation note",
  notifyPartyReport: "Notify consignee note",
};

afterEach(() => {
  cleanup();
  document.querySelectorAll("iframe").forEach(frame => frame.remove());
  pdf.printedContent.mockClear();
});

function openDocument(lang = "en") {
  fireEvent.click(screen.getByRole("button", { name: t(lang, "acct.print_preview", "Preview PDF") }));
  return screen.getByRole("dialog");
}

it("preserves each independent field on the final voucher and in the canonical preview, print and PDF", async () => {
  const save = vi.fn();
  const post = vi.fn();
  const { container } = render(<SalesBookingStep5 form={{ ...base, ...notes }} planB useTransferReport
    onSaveDraft={save} onConfirmTransfer={post} />);
  const voucher = within(container);
  const preview = within(openDocument());
  for (const value of Object.values(notes)) {
    expect(voucher.getAllByText(value)).toHaveLength(1);
    expect(preview.getAllByText(value)).toHaveLength(1);
  }
  expect(voucher.getByText("Goods Entry Remarks").nextElementSibling?.textContent).toBe(notes.goodsEntryRemarks);
  expect(voucher.getByText("Goods Report").nextElementSibling?.textContent).toBe(notes.orderReportRemarks);
  expect(preview.getByText("Goods Entry Remarks").nextElementSibling?.textContent).toBe(notes.goodsEntryRemarks);
  expect(preview.getByText("Goods Report").nextElementSibling?.textContent).toBe(notes.orderReportRemarks);

  fireEvent.click(preview.getByRole("button", { name: "Print" }));
  const frame = document.querySelector("iframe");
  const html = frame?.srcdoc || "";
  // JSDOM does not implement the OS print dialog. Inspect the real markup sent
  // to that output and stop the test frame before its load invokes window.print.
  if (frame) { frame.onload = null; frame.remove(); }
  fireEvent.click(preview.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(pdf.printedContent).toHaveBeenCalledTimes(1));
  const pdfMarkup = pdf.printedContent.mock.calls[0][0];
  for (const value of Object.values(notes)) {
    expect(html.split(value)).toHaveLength(2);
    expect(pdfMarkup.split(value)).toHaveLength(2);
  }
  expect(save).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it("renders a legacy Goods Report once under its own label, without reusing it as journal narration", () => {
  const { container } = render(<SalesBookingStep5 form={{ ...base, orderReportRemarks: notes.orderReportRemarks }} planB useTransferReport />);
  const preview = within(openDocument());
  for (const view of [within(container), preview]) {
    expect(view.getAllByText(notes.orderReportRemarks)).toHaveLength(1);
    expect(view.getByText("Goods Report").nextElementSibling?.textContent).toBe(notes.orderReportRemarks);
    expect(view.queryByText("Goods Entry Remarks")).toBeNull();
  }
  expect(preview.getByText("Final Sales Remarks").nextElementSibling?.textContent).toBe("—");
});

it("still uses historic booking remarks as the Step 5 narration when there is no final sales note", () => {
  const originalRemarks = "Historical booking remarks";
  render(<SalesBookingStep5 form={{ ...base, remarks: originalRemarks }} planB useTransferReport />);
  expect(screen.getByText("Journal Report / Narration").nextElementSibling?.textContent).toBe(originalRemarks);
});

it.each([
  ["en", "Goods Entry Remarks", "Goods Report"],
  ["ur", "سامان کے اندراج کے ریمارکس", "سامان کی رپورٹ"],
  ["ar", "ملاحظات إدخال البضائع", "تقرير البضائع"],
  ["fa", "یادداشت ورود کالا", "گزارش کالا"],
  ["ps", "د توکو د ثبت یادښتونه", "د توکو راپور"],
])("renders distinct %s labels in the voucher and canonical document", (lang, entry, report) => {
  const { container } = render(<SalesBookingStep5 form={{ ...base, ...notes }} lang={lang} planB useTransferReport />);
  const preview = within(openDocument(lang));
  for (const view of [within(container), preview]) {
    expect(view.getByText(entry, { selector: "dt" }).nextElementSibling?.textContent).toBe(notes.goodsEntryRemarks);
    expect(view.getByText(report, { selector: "dt" }).nextElementSibling?.textContent).toBe(notes.orderReportRemarks);
  }
});
