import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocationPicker } from "@/features/location-master/components/location-picker";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const ports = String(url).includes("countryId=AE")
      ? [{ id: "p-jebel", name: "Jebel Ali Port", location_type: "seaport" }, { id: "p-khalifa", name: "Khalifa Port", location_type: "seaport" }]
      : [];
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { locations: String(url).includes("type=seaport") ? ports : [] } }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("picks the country's first port automatically once its list loads, and never overrides a chosen port", async () => {
  const onChange = vi.fn();
  const { rerender } = render(<LocationPicker countryId="AE" transportMode="by_sea" value="" onChange={onChange} autoPickFirst />);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith("p-jebel", "Jebel Ali Port"));
  expect(onChange).toHaveBeenCalledTimes(1);

  const chosen = vi.fn();
  rerender(<LocationPicker countryId="AE" transportMode="by_sea" value="p-khalifa" onChange={chosen} autoPickFirst />);
  await new Promise((r) => setTimeout(r, 50));
  expect(chosen).not.toHaveBeenCalled();
});

it("does not auto-pick without the flag", async () => {
  const onChange = vi.fn();
  render(<LocationPicker countryId="AE" transportMode="by_sea" value="" onChange={onChange} />);
  await new Promise((r) => setTimeout(r, 80));
  expect(onChange).not.toHaveBeenCalled();
});
