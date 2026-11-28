import type { ReactNode } from "react";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { getLabel } from "./translations";

import type { CustomerDocument } from "@/lib/utils/customer-document-files";

type Field = { label: string; value?: string; direction?: "ltr" };

function Fields({ fields, columns = "grid-cols-2" }: { fields: Field[]; columns?: string }) {
  return (
    <dl className={`grid ${columns} border-t border-slate-300 dark:border-slate-700`}>
      {fields.map(({ label, value, direction }) => (
        <div key={label} className="min-w-0 border-b border-slate-300 px-3 py-2 dark:border-slate-700">
          <dt className="text-[11px] text-slate-600 dark:text-slate-400">{label}</dt>
          <dd dir={direction || "auto"} className="mt-0.5 break-words text-xs font-semibold">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-slate-300 dark:border-slate-700">
      <h3 className="bg-slate-100 px-3 py-1.5 text-xs font-bold dark:bg-slate-800">{title}</h3>
      {children}
    </section>
  );
}

type Profile = {
  photo?: string;
  firstName: string;
  lastName: string;
  fatherName: string;
  publicName: string;
  dateOfBirth: string;
  customerType: string;
  businessName?: string;
  country: string;
  state: string;
  city: string;
  cityCode: string;
  address: string;
  contacts: { type: string; value: string }[];
  documents: CustomerDocument[];
};

export function CustomerProfileSheet({ lang, profile }: { lang: SupportedLanguage; profile: Profile }) {
  const label = (key: string) => getLabel(key, lang);
  const contacts = profile.contacts.filter(({ value }) => value.trim());
  const mobile = contacts.find(({ type }) => ["Mobile", "Mobile Number", "Landline", "Office"].includes(type));
  const whatsapp = contacts.find(({ type }) => type === "WhatsApp");
  const email = contacts.find(({ type }) => ["Email", "Email Address"].includes(type));
  const documents = profile.documents.filter(({ number, upload, issue, expiry }) => number || upload || issue || expiry);

  return (
    <aside className="h-fit border border-slate-300 bg-white p-4 text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 lg:col-span-5 xl:sticky xl:top-24">
      <h2 className="mb-4 border-b border-slate-400 pb-2 text-base font-bold">{label("customerProfile")}</h2>
      <div className="space-y-3">
        <section className="flex items-start gap-3">
          {profile.photo ? (
            <img src={profile.photo} alt={label("passportSizePicture")} className="aspect-[3/4] w-20 shrink-0 border border-slate-300 object-cover" />
          ) : (
            <div className="grid aspect-[3/4] w-20 shrink-0 place-items-center border border-slate-300 bg-slate-50 p-1 text-center text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800">
              {label("passportSizePicture")}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <Fields fields={[
              { label: label("firstName"), value: profile.firstName },
              { label: label("lastName"), value: profile.lastName },
              { label: label("fatherName"), value: profile.fatherName },
              { label: label("dateOfBirth"), value: profile.dateOfBirth, direction: "ltr" },
              { label: label("publicName"), value: profile.publicName },
              { label: label("customerType"), value: profile.customerType },
              ...(profile.businessName ? [{ label: label("companyName"), value: profile.businessName }] : []),
            ]} />
          </div>
        </section>
        <Section title={label("identificationDocument")}>
          {(documents.length ? documents : [{ type: "", number: "", upload: "" }]).map((document, index) => (
            <Fields key={index} fields={[
              { label: label("documentType"), value: document.type.replace(/^Custom: /, "") },
              { label: label("documentNumber"), value: document.number, direction: "ltr" },
              { label: label("idIssueDate"), value: document.issue, direction: "ltr" },
              { label: label("idExpiryDate"), value: document.expiry, direction: "ltr" },
            ]} />
          ))}
        </Section>
        <Section title={label("contactInfo")}>
          <Fields columns="grid-cols-1 sm:grid-cols-3" fields={[
            { label: label("contactNumber"), value: mobile?.value, direction: "ltr" },
            { label: label("whatsappNumber"), value: whatsapp?.value, direction: "ltr" },
            { label: label("emailAddress"), value: email?.value, direction: "ltr" },
          ]} />
          {contacts.filter((contact) => contact !== mobile && contact !== whatsapp && contact !== email).map((contact, index) => (
            <Fields key={index} columns="grid-cols-1" fields={[
              { label: contact.type.replace(/^Custom: /, ""), value: contact.value, direction: "ltr" },
            ]} />
          ))}
        </Section>
        <Section title={label("locationInfo")}>
          <Fields fields={[
            { label: label("country"), value: profile.country },
            { label: label("stateProvince"), value: profile.state },
            { label: label("city"), value: profile.city },
            { label: label("cityCode"), value: profile.cityCode, direction: "ltr" },
          ]} />
          <Fields columns="grid-cols-1" fields={[{ label: label("fullAddress"), value: profile.address }]} />
        </Section>
      </div>
    </aside>
  );
}
