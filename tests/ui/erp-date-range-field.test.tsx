// @vitest-environment jsdom
import React from "react";
(globalThis as any).React = React;
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";

afterEach(cleanup);

it("shows From → To in the shared range picker and hands back both dates when applied", async () => {
  const onChange = vi.fn();
  render(<ErpDateRangeField from="2026-12-01" to="2026-12-19" lang="en" onChange={onChange} />);
  const trigger = screen.getAllByRole("button")[0];
  expect(trigger.textContent).toMatch(/01 Dec 2026/);
  expect(trigger.textContent).toMatch(/19 Dec 2026/);
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: /apply/i }));
  expect(onChange).toHaveBeenCalledWith("2026-12-01", "2026-12-19");
});
