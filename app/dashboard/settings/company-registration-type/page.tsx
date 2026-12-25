export const metadata = { title: "Settings — Company Registration Type" };

﻿import { CompanyRegistrationTypeRegistry } from "@/features/company-registration-types/components/company-registration-type-registry";

export default function CompanyRegistrationTypePage() {
  return (
    <div className="p-2 sm:p-4 lg:p-6">
      <CompanyRegistrationTypeRegistry />
    </div>
  );
}
