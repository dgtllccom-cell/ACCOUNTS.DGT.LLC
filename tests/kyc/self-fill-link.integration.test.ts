// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { KycInputError, attachSubmittedCustomer, cleanKycData, customerFormToken, saveKycSection } from "@/lib/services/account-kyc-submission";

/** Just enough of postgres.js for the queries this service writes. */
function postgresLike(db: PGlite) {
  const tx: any = (first: any, ...values: any[]) => {
    if (!first?.raw) return { helper: first };
    let sql = "";
    const params: unknown[] = [];
    const bind = (v: unknown) => `$${params.push(v)}`;
    first.forEach((part: string, i: number) => {
      sql += part;
      if (i >= values.length) return;
      const v = values[i];
      if (v?.json !== undefined) sql += `${bind(JSON.stringify(v.json))}::jsonb`;
      else if (v?.helper && Array.isArray(v.helper)) sql += `(${v.helper.map(bind).join(",")})`;
      else if (v?.helper) {
        const keys = Object.keys(v.helper);
        sql += /insert into \S+\s*$/i.test(sql)
          ? `(${keys.join(",")}) values (${keys.map((k) => bind(v.helper[k])).join(",")})`
          : keys.map((k) => `${k} = ${bind(v.helper[k])}`).join(", ");
      } else sql += bind(v);
    });
    return db.query(sql, params).then((r) => r.rows);
  };
  tx.json = (json: unknown) => ({ json });
  return tx;
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db: PGlite;
let tx: any;
const count = async (table: string) => Number(((await db.query(`select count(*) n from ${table}`)).rows[0] as any).n);
const account = async (n: number) => (await db.query("select * from enterprise_accounts where id = $1", [id(n)])).rows[0] as any;

beforeAll(async () => {
  db = new PGlite();
  const uuid = "uuid primary key default gen_random_uuid()";
  await db.exec(`
    create table external_form_links (id ${uuid}, token text unique not null default replace(gen_random_uuid()::text, '-', ''), form_type text,
      status text default 'active', created_by uuid, created_by_name text, country_id uuid, country_branch_id uuid, city_branch_id uuid,
      expires_at timestamptz, submitted_record_id uuid, notes text, central_address boolean not null default false, updated_at timestamptz);
    create table enterprise_accounts (id ${uuid}, country_id uuid, country_branch_id uuid, city_branch_id uuid, address_country_id uuid,
      currency text, company_id uuid, bank_id uuid, customer_id uuid, linked_companies jsonb default '[]', linked_banks jsonb default '[]',
      deleted_at timestamptz, updated_at timestamptz);
    create table companies (id ${uuid}, name text not null, legal_name text, business_type text, address text, country_id uuid,
      country_branch_id uuid, city_branch_id uuid, updated_at timestamptz);
    create table banks (id ${uuid}, bank_name text not null, branch_name text not null, account_title text not null, account_number text not null,
      iban_number text, swift_bic text, bank_type text not null, account_type text not null, branch_code_type text not null,
      short_name text not null check (char_length(short_name) <= 20), currency char(3), country_id uuid, updated_at timestamptz);
    create table customers (id ${uuid}, country_id uuid not null, customer_name text not null, father_name text, mobile text, email text,
      address text, updated_at timestamptz);
    create table warehouses (id ${uuid}, warehouse_name text not null, full_address text, description text, country_id uuid,
      account_id uuid, updated_at timestamptz);
    create table account_companies (account_id uuid, company_id uuid);
    create table account_banks (account_id uuid, bank_id uuid);
    create table account_customer_owners (account_id uuid, customer_id uuid);
    create table account_warehouses (account_id uuid, warehouse_id uuid);
  `);
  await db.exec(readFileSync("supabase/migrations/20261275_account_kyc_link_columns.sql", "utf8"));
  await db.exec(`
    insert into enterprise_accounts (id, country_id, currency) values ('${id(1)}', '${id(9)}', 'AED');
    insert into companies (id, name, address) values ('${id(50)}', 'Existing Co', 'Old address');
    insert into customers (id, country_id, customer_name, mobile) values ('${id(60)}', '${id(9)}', 'Existing Person', '111');
    insert into enterprise_accounts (id, country_id, currency, company_id, customer_id) values ('${id(2)}', '${id(9)}', 'AED', '${id(50)}', '${id(60)}');
    insert into external_form_links (token, form_type, account_id) values ('new', 'account_kyc', '${id(1)}'), ('old', 'account_kyc', '${id(2)}');
  `);
  tx = postgresLike(db);
}, 120000);

const send = (token: string, section: any, data: Record<string, string>) => saveKycSection(tx, token, section, cleanKycData(section, data));

describe("account KYC self-fill link", () => {
  it("creates each record once and ties it to the account", async () => {
    const bank = { bankName: "A very long bank name indeed", branchName: "Deira", accountTitle: "Sample Trading", accountNumber: "0012345" };
    for (const round of [1, 2]) {
      await send("new", "company", { name: `Sample Trading ${round}` });
      await send("new", "bank", bank);
      await send("new", "customer", { fullName: "Sample Person", mobile: `05${round}` });
      await send("new", "warehouse", { name: "Main store", city: "Dubai", address: "Plot 5" });
    }
    await send("new", "contract", { notes: "Signed copy to follow" });
    const acc = await account(1);
    expect([await count("companies"), await count("banks"), await count("customers"), await count("warehouses")]).toEqual([2, 1, 2, 1]);
    expect(acc.company_id && acc.bank_id && acc.customer_id).toBeTruthy();
    expect(acc.linked_banks).toEqual([{ id: acc.bank_id, isPrimary: true }]);
    expect(((await db.query("select name from companies where id = $1", [acc.company_id])).rows[0] as any).name).toBe("Sample Trading 2");
    const link = (await db.query("select submitted_sections, submission_data from external_form_links where token = 'new'")).rows[0] as any;
    expect(Object.keys(link.submitted_sections).sort()).toEqual(["bank", "company", "contract", "customer", "warehouse"]);
  });

  it("only fills blank fields of records the account already had", async () => {
    const before = [await count("companies"), await count("customers")];
    await send("old", "company", { name: "Someone else", address: "New address", businessType: "Trading" });
    await send("old", "customer", { fullName: "Someone else", mobile: "999", email: "a@b.co" });
    expect([await count("companies"), await count("customers")]).toEqual(before);
    expect((await db.query("select name, address, business_type from companies where id = $1", [id(50)])).rows[0])
      .toEqual({ name: "Existing Co", address: "Old address", business_type: "Trading" });
    expect((await db.query("select customer_name, mobile, email from customers where id = $1", [id(60)])).rows[0])
      .toEqual({ customer_name: "Existing Person", mobile: "111", email: "a@b.co" });
  });

  it("opens one customer form per link and ties the submitted customer to the account", async () => {
    await db.exec(`insert into enterprise_accounts (id, country_id, country_branch_id, currency) values ('${id(3)}', '${id(9)}', '${id(8)}', 'AED');
      insert into external_form_links (token, form_type, account_id) values ('form', 'account_kyc', '${id(3)}')`);
    const child = await customerFormToken(tx, "form");
    expect(await customerFormToken(tx, "form")).toBe(child);
    expect((await db.query("select form_type, status, country_id, country_branch_id, central_address from external_form_links where token = $1", [child])).rows[0])
      .toEqual({ form_type: "customer", status: "active", country_id: id(9), country_branch_id: id(8), central_address: true });
    expect(await attachSubmittedCustomer(tx, "form")).toBeNull();

    await db.query("update external_form_links set status = 'used', submitted_record_id = $1 where token = $2", [id(70), child]);
    await attachSubmittedCustomer(tx, "form");
    await attachSubmittedCustomer(tx, "form");
    expect((await account(3)).customer_id).toBe(id(70));
    expect(Number(((await db.query("select count(*) n from account_customer_owners where account_id = $1", [id(3)])).rows[0] as any).n)).toBe(1);
    const link = (await db.query("select submitted_sections from external_form_links where token = 'form'")).rows[0] as any;
    expect(Object.keys(link.submitted_sections)).toEqual(["customer"]);
  });

  it("refuses a bank without the fields a bank record needs", () => {
    expect(() => cleanKycData("bank", { bankName: "Only a name" })).toThrow(KycInputError);
  });
});
