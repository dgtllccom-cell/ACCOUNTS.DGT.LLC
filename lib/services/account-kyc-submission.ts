/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Saves what a customer types into the public KYC link (/ext/kyc/<token>).
 *
 * The visitor is not logged in, so the rules are narrow:
 *  - a record the account already has is only completed (blank fields), never overwritten;
 *  - sending a section again updates the record this link created, so nothing is duplicated;
 *  - everything sent is also kept on the link itself (submission_data).
 */

export const KYC_SECTIONS = ["company", "bank", "customer", "warehouse", "contract"] as const;
export type KycSection = (typeof KYC_SECTIONS)[number];

export class KycInputError extends Error {}

const text = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

export function cleanKycData(section: KycSection, raw: any): Record<string, string> {
  const fields: Record<KycSection, Array<[string, number, boolean]>> = {
    company: [["name", 200, true], ["legalName", 200, false], ["businessType", 120, false], ["address", 500, false]],
    bank: [["bankName", 200, true], ["branchName", 200, true], ["accountTitle", 200, true], ["accountNumber", 120, true], ["iban", 34, false], ["swiftCode", 20, false]],
    customer: [["fullName", 200, true], ["fatherName", 200, false], ["mobile", 50, false], ["email", 255, false], ["address", 500, false]],
    warehouse: [["name", 200, true], ["city", 120, false], ["address", 500, false], ["capacity", 120, false]],
    contract: [["notes", 2000, false]]
  };
  const out: Record<string, string> = {};
  for (const [key, max, required] of fields[section]) {
    out[key] = text(raw?.[key], max);
    if (required && out[key].length < 2) throw new KycInputError(key);
  }
  return out;
}

const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

/** `tx` is a postgres.js transaction; the link row is locked so a double click cannot create two records. */
export async function saveKycSection(tx: any, token: string, section: KycSection, data: Record<string, string>) {
  const [link] = await tx`select * from public.external_form_links where token = ${token} and form_type = 'account_kyc' for update`;
  if (!link?.account_id) throw new Error("KYC link not found");
  const [account] = await tx`
    select id, country_id, country_branch_id, city_branch_id, address_country_id, currency,
           company_id, bank_id, customer_id, linked_companies, linked_banks
    from public.enterprise_accounts where id = ${link.account_id} and deleted_at is null for update`;
  if (!account) throw new Error("Account not found");

  const submissions = (link.submission_data ?? {}) as Record<string, any>;
  const own: string | null = submissions[section]?.recordId ?? null;
  const countryId = account.country_id ?? account.address_country_id ?? null;
  let recordId: string | null = own;
  const blank = (value: string) => value || null;

  if (section === "company") {
    const existing = own ?? account.company_id;
    if (existing) {
      if (own) {
        await tx`update public.companies set name = ${data.name}, legal_name = ${blank(data.legalName)},
          business_type = ${blank(data.businessType)}, address = ${blank(data.address)}, updated_at = now() where id = ${own}`;
      } else {
        await tx`update public.companies set
          legal_name = coalesce(nullif(legal_name, ''), ${blank(data.legalName)}),
          business_type = coalesce(nullif(business_type, ''), ${blank(data.businessType)}),
          address = coalesce(nullif(address, ''), ${blank(data.address)}), updated_at = now() where id = ${existing}`;
      }
    } else {
      const [row] = await tx`insert into public.companies (name, legal_name, business_type, address, country_id, country_branch_id, city_branch_id)
        values (${data.name}, ${blank(data.legalName)}, ${blank(data.businessType)}, ${blank(data.address)}, ${countryId}, ${account.country_branch_id}, ${account.city_branch_id}) returning id`;
      recordId = row.id;
      const linked = [...list(account.linked_companies), { id: row.id, isPrimary: true }];
      await tx`update public.enterprise_accounts set company_id = ${row.id}, linked_companies = ${tx.json(linked)}, updated_at = now() where id = ${account.id}`;
      await tx`insert into public.account_companies (account_id, company_id) values (${account.id}, ${row.id})`;
    }
  }

  if (section === "bank") {
    const linked = list(account.linked_banks);
    const ids = [...linked.map((b) => b?.id ?? b?.bankId), account.bank_id].filter(Boolean);
    const [same] = own || !ids.length ? [] : await tx`select id from public.banks where id in ${tx(ids)} and account_number = ${data.accountNumber} limit 1`;
    const values = {
      bank_name: data.bankName,
      branch_name: data.branchName,
      account_title: data.accountTitle,
      account_number: data.accountNumber,
      iban_number: blank(data.iban),
      swift_bic: blank(data.swiftCode)
    };
    if (own) {
      await tx`update public.banks set ${tx(values)}, updated_at = now() where id = ${own}`;
    } else if (same) {
      await tx`update public.banks set iban_number = coalesce(nullif(iban_number, ''), ${values.iban_number}),
        swift_bic = coalesce(nullif(swift_bic, ''), ${values.swift_bic}), updated_at = now() where id = ${same.id}`;
    } else {
      const [row] = await tx`insert into public.banks ${tx({
        ...values,
        bank_type: "Business Account",
        account_type: "Business Account",
        branch_code_type: "SWIFT Code",
        short_name: data.bankName.slice(0, 20),
        currency: String(account.currency || "USD").slice(0, 3),
        country_id: countryId
      })} returning id`;
      recordId = row.id;
      const next = [...linked, { id: row.id, isPrimary: !account.bank_id }];
      await tx`update public.enterprise_accounts set bank_id = coalesce(bank_id, ${row.id}), linked_banks = ${tx.json(next)}, updated_at = now() where id = ${account.id}`;
      await tx`insert into public.account_banks (account_id, bank_id) values (${account.id}, ${row.id})`;
    }
  }

  if (section === "customer") {
    const existing = own ?? account.customer_id;
    if (own) {
      await tx`update public.customers set customer_name = ${data.fullName}, father_name = ${blank(data.fatherName)},
        mobile = ${blank(data.mobile)}, email = ${blank(data.email)}, address = ${blank(data.address)}, updated_at = now() where id = ${own}`;
    } else if (existing) {
      await tx`update public.customers set
        father_name = coalesce(nullif(father_name, ''), ${blank(data.fatherName)}),
        mobile = coalesce(nullif(mobile, ''), ${blank(data.mobile)}),
        email = coalesce(nullif(email, ''), ${blank(data.email)}),
        address = coalesce(nullif(address, ''), ${blank(data.address)}), updated_at = now() where id = ${existing}`;
    } else if (countryId) {
      const [row] = await tx`insert into public.customers (country_id, customer_name, father_name, mobile, email, address)
        values (${countryId}, ${data.fullName}, ${blank(data.fatherName)}, ${blank(data.mobile)}, ${blank(data.email)}, ${blank(data.address)}) returning id`;
      recordId = row.id;
      await tx`update public.enterprise_accounts set customer_id = ${row.id}, updated_at = now() where id = ${account.id}`;
      await tx`insert into public.account_customer_owners (account_id, customer_id) values (${account.id}, ${row.id})`;
    }
  }

  if (section === "warehouse") {
    const address = [data.address, data.city].filter(Boolean).join(", ");
    if (own) {
      await tx`update public.warehouses set warehouse_name = ${data.name}, full_address = ${blank(address)},
        description = ${blank(data.capacity)}, updated_at = now() where id = ${own}`;
    } else {
      const [row] = await tx`insert into public.warehouses (warehouse_name, full_address, description, country_id, account_id)
        values (${data.name}, ${blank(address)}, ${blank(data.capacity)}, ${countryId}, ${account.id}) returning id`;
      recordId = row.id;
      await tx`insert into public.account_warehouses (account_id, warehouse_id) values (${account.id}, ${row.id})`;
    }
  }

  const at = new Date().toISOString();
  const nextSubmissions = { ...submissions, [section]: { ...data, recordId, submittedAt: at } };
  const submitted = { ...(link.submitted_sections ?? {}), [section]: at };
  await tx`update public.external_form_links set submission_data = ${tx.json(nextSubmissions)},
    submitted_sections = ${tx.json(submitted)}, updated_at = now() where token = ${token}`;
  return { recordId };
}

/**
 * The customer fills the system's full Customer form. It opens through a one-time
 * customer link of its own, made on demand with the account's country and branch.
 * Returns that link's token.
 */
export async function customerFormToken(tx: any, token: string): Promise<string> {
  const [link] = await tx`select * from public.external_form_links where token = ${token} and form_type = 'account_kyc' for update`;
  if (!link?.account_id) throw new Error("KYC link not found");
  const submissions = (link.submission_data ?? {}) as Record<string, any>;
  const previous: string | undefined = submissions.customerFormToken;
  if (previous) {
    const [child] = await tx`select token, status from public.external_form_links where token = ${previous}`;
    if (child && (child.status === "active" || child.status === "used")) return child.token;
  }
  const [account] = await tx`select country_id, country_branch_id, city_branch_id, address_country_id
    from public.enterprise_accounts where id = ${link.account_id} and deleted_at is null`;
  if (!account) throw new Error("Account not found");
  const [child] = await tx`insert into public.external_form_links
    (form_type, status, created_by, created_by_name, country_id, country_branch_id, city_branch_id, expires_at, notes, central_address)
    values ('customer', 'active', ${link.created_by}, ${link.created_by_name}, ${account.country_id ?? account.address_country_id},
      ${account.country_branch_id}, ${account.city_branch_id}, ${link.expires_at}, ${"Account customer form"},
      ${Boolean(account.country_id ?? account.address_country_id)})
    returning token`;
  await tx`update public.external_form_links set submission_data = ${tx.json({ ...submissions, customerFormToken: child.token })}, updated_at = now() where token = ${token}`;
  return child.token;
}

/** Ties the customer made by that form to the account and marks the section done. Safe to run again. */
export async function attachSubmittedCustomer(tx: any, token: string): Promise<string | null> {
  const [link] = await tx`select * from public.external_form_links where token = ${token} and form_type = 'account_kyc' for update`;
  const childToken: string | undefined = link?.submission_data?.customerFormToken;
  if (!link?.account_id || !childToken) return null;
  const [child] = await tx`select status, submitted_record_id from public.external_form_links where token = ${childToken}`;
  if (child?.status !== "used" || !child.submitted_record_id) return null;
  const customerId: string = child.submitted_record_id;
  await tx`update public.enterprise_accounts set customer_id = coalesce(customer_id, ${customerId}), updated_at = now() where id = ${link.account_id}`;
  const [owner] = await tx`select 1 as x from public.account_customer_owners where account_id = ${link.account_id} and customer_id = ${customerId}`;
  if (!owner) await tx`insert into public.account_customer_owners (account_id, customer_id) values (${link.account_id}, ${customerId})`;
  if (!link.submitted_sections?.customer) {
    const submitted = { ...(link.submitted_sections ?? {}), customer: new Date().toISOString() };
    await tx`update public.external_form_links set submitted_sections = ${tx.json(submitted)}, updated_at = now() where token = ${token}`;
  }
  return customerId;
}
