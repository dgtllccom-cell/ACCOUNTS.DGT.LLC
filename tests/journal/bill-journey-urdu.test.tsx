import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { JourneyLoadingCell, JourneyReceivingCell } from "@/components/design/journey-cells";
import { purchaseJourney } from "@/lib/journal/bill-journey";

it("says in Urdu that nothing is loaded yet and that the arrival is expected", async () => {
  window.localStorage.setItem("erp_lang", "ur");
  const j = purchaseJourney({ id: "p1", form_data: { form: { loadingCountry: "Iran", loadingPort: "Bandar Abbas", receivedCountry: "United Arab Emirates", receivedDate: "2027-01-10" } } });
  render(<><JourneyLoadingCell journey={j} lang="ur" /><JourneyReceivingCell journey={j} lang="ur" /></>);
  expect((await screen.findByTestId("journey-loading")).textContent).toContain("ابھی لوڈ نہیں ہوا");
  expect(screen.getByTestId("journey-loading").textContent).toContain("بکنگ کے منصوبے کے مطابق");
  expect(screen.getByTestId("journey-receiving").textContent).toContain("متوقع");
});
