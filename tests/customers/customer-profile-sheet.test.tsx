import React from "react";
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CustomerProfileSheet } from "@/features/customers/components/customer-profile-sheet";

vi.stubGlobal("React", React);

it("shows the customer's identity, dated document, address parts and contacts without edit controls", () => {
  render(<CustomerProfileSheet lang="en" profile={{
    firstName: "Sample", lastName: "Person", fatherName: "", publicName: "", dateOfBirth: "1999-04-03",
    customerType: "Customer / Client", country: "United Arab Emirates", state: "Dubai", city: "Deira",
    cityCode: "TEST", address: "Sample office", contacts: [{ type: "Email", value: "sample@example.com" }],
    documents: [{ type: "Passport", number: "TEST-PASSPORT", upload: "", issue: "2024-08-19", expiry: "2034-08-18" }],
  }} />);
  const profile = screen.getByRole("complementary");
  for (const value of [
    "Sample", "Person", "1999-04-03", "Passport", "TEST-PASSPORT", "2024-08-19", "2034-08-18",
    "United Arab Emirates", "Dubai", "Deira", "TEST", "Sample office", "sample@example.com",
  ]) expect(within(profile).getByText(value)).toBeTruthy();
  expect(within(profile).queryByRole("button")).toBeNull();
});
