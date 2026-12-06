// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColumnCustomizerButton } from "@/features/reports/components/column-customizer-button";
import { useReportColumnPrefs } from "@/features/reports/hooks/use-report-column-prefs";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));

const columns = [
  { key: "reference", label: "Reference" },
  { key: "amount", label: "Amount" },
  { key: "party", label: "Party" },
];

function Table({ report = "payments" }: { report?: string }) {
  const prefs = useReportColumnPrefs({ storageKey: report, viewerId: "viewer", allColumns: columns });
  return (
    <>
      <ColumnCustomizerButton prefs={prefs} />
      <table><thead><tr>{prefs.visibleColumns.map((column) =>
        <th key={column.key}>{column.label}</th>
      )}</tr></thead></table>
    </>
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Payment Report column menu", () => {
  it("searches, hides, restores, reorders and resets columns", () => {
    render(<Table />);
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "party" } });
    expect(screen.queryByRole("checkbox", { name: "Amount" })).toBeNull();
    const party = screen.getByRole("checkbox", { name: "Party" });
    fireEvent.click(party);
    expect(screen.queryByRole("columnheader", { name: "Party" })).toBeNull();
    fireEvent.click(party);
    fireEvent.click(screen.getByRole("button", { name: /Move up.*Party/ }));
    expect(screen.getAllByRole("columnheader").map((column) => column.textContent))
      .toEqual(["Reference", "Party", "Amount"]);
    fireEvent.click(screen.getByRole("button", { name: /Reset to Default/i }));
    expect(screen.getAllByRole("columnheader").map((column) => column.textContent))
      .toEqual(["Reference", "Amount", "Party"]);
  });

  it("remembers this report's layout without changing other reports", async () => {
    const view = render(<Table />);
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Amount" }));
    view.rerender(<Table report="another-report" />);
    await waitFor(() => expect(screen.getByRole("columnheader", { name: "Amount" })).toBeTruthy());
    view.rerender(<Table />);
    await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Amount" })).toBeNull());
  });
});
