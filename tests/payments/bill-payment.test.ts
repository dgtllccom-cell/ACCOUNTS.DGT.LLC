// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanEntryDetails, entryNarration, missingEntryFields, paymentEntrySchema } from "@/lib/payments/entry-details";
import { categoryOfSaved, entryProblems, factorOf, localToday, parseAmount, billGoodsLine, statusOf, typedRate, withBalances } from "@/lib/payments/bill-payment-model";
import { findPartyLedger } from "@/lib/payments/bill-party-ledger";

const save = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ userId: "55555555-5555-4555-8555-555555555555" }) }));
vi.mock("@/lib/documents/document-storage", () => ({ saveDocumentBlob: save }));

import { POST } from "@/app/api/erp/payment-entries/files/route";

describe("payment entry details", () => {
  it("asks for what each kind needs", () => {
    expect(missingEntryFields({ category: "bank" })).toEqual(["bankName", "transferType", "number"]);
    expect(missingEntryFields({ category: "cash", receiverName: " " })).toEqual(["receiverName"]);
    expect(missingEntryFields({ category: "exchange", senderName: "A" })).toEqual(["receiverName"]);
    expect(missingEntryFields({ category: "business", customerName: "A" })).toEqual([]);
    // a Transfer Mode from Settings (any name) is accepted; a wrong date is not
    expect(paymentEntrySchema.safeParse({ category: "bank", bankName: "A", transferType: "Wire transfer", number: "1" }).success).toBe(true);
    expect(paymentEntrySchema.safeParse({ category: "bank", bankName: "A", transferType: "bank", number: "1", paymentDate: "24-12-2026" }).success).toBe(false);
  });
  it("drops what was typed for another category and shortens the ID in the narration", () => {
    const entry = paymentEntrySchema.parse({ category: "cash", receiverName: "A | B", idNumber: "784-1990-1234567-1", bankName: "Old bank", files: [] });
    expect(cleanEntryDetails(entry)).toEqual({ category: "cash", receiverName: "A | B", idNumber: "784-1990-1234567-1", files: [] });
    expect(entryNarration(entry)).toBe("Cash | Receiver: A B | ID: •••• 67-1");
  });
  it("accepts only a storage key made by the upload route", () => {
    const file = { slot: "slip", name: "a.pdf", type: "application/pdf", size: 1 };
    const of = (key: string) => paymentEntrySchema.safeParse({ category: "business", customerName: "A", files: [{ ...file, key }] }).success;
    expect(of("payment-entries/55555555-5555-4555-8555-555555555555/66666666-6666-4666-8666-666666666666.pdf")).toBe(true);
    expect(of("kyc/secret.pdf")).toBe(false);
    expect(of("payment-entries/../kyc/secret.pdf")).toBe(false);
  });
});

describe("bill payment figures", () => {
  it("shows the rate as it was typed, for bills that divide and bills that multiply", () => {
    expect(typedRate(1 / 78.3, "div")).toBe(78.3);
    expect(typedRate(0.01275510, "div")).toBe(78.4);
    expect(typedRate(3.6725, "mul")).toBe(3.6725);
    expect(Math.round(1000000 * factorOf(78.3, "div") * 100) / 100).toBe(12771.39);
  });
  it("keeps the running balance in the bill's currency, oldest first", () => {
    const rows = withBalances([{ date: "2026-12-17", amount: 7830000 }, { date: "2026-12-16", amount: 50000 }], 20250000);
    expect(rows.map((row) => row.balance)).toEqual([20200000, 12370000]);
    expect(statusOf({ total: 20250000, paid: 7880000, balance: 12370000 })).toEqual({ percent: 38.9, state: "partly" });
    // half a dirham left is not 100% paid
    expect(statusOf({ total: 367517.5, paid: 367517, balance: 0.5 })).toEqual({ percent: 99.9, state: "partly" });
  });
  it("says what stops a save", () => {
    expect(entryProblems({ amount: "", rate: "78.3", needsRate: true, accountId: "", balance: 10 })).toEqual(["account", "amount"]);
    expect(entryProblems({ amount: "11", rate: "0", needsRate: true, accountId: "a", balance: 10 })).toEqual(["over", "rate"]);
    expect(entryProblems({ amount: "1,000", rate: "", needsRate: false, accountId: "a", balance: 1000 })).toEqual([]);
    expect(parseAmount("12abc")).toBeNaN();
  });
  it("reads the Roznamcha of older entries and today's local date", () => {
    expect(categoryOfSaved(null, "cash")).toBe("cash");
    expect(categoryOfSaved(null, "Emirates Bank AED")).toBe("bank");
    expect(categoryOfSaved(null, "ACC-11")).toBeNull();
    expect(localToday(new Date(2026, 11, 8, 1, 0))).toBe("2026-12-08");
  });
  it("finds the party account without ever guessing one", () => {
    const ledgers = [{ id: "1", code: "ACC-1", name: "Cash" }, { id: "2", code: "ACC-76", name: "Supplier Co" }];
    const read = { id: (l: any) => l.id, code: (l: any) => l.code, name: (l: any) => l.name };
    expect(findPartyLedger(ledgers, { ids: ["2"], codes: ["ACC-1"], names: [] }, read)?.id).toBe("2");
    expect(findPartyLedger(ledgers, { ids: [], codes: ["acc-76"], names: [] }, read)?.id).toBe("2");
    expect(findPartyLedger(ledgers, { ids: ["9"], codes: ["—"], names: ["Nobody"] }, read)).toBeNull();
  });
});

describe("payment file upload", () => {
  const send = async (bytes: number[] | string, name: string, type: string) => {
    const body = new FormData();
    body.append("slot", "id");
    body.append("file", new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name, { type }));
    const res = await POST(new NextRequest("http://localhost/api/erp/payment-entries/files", { method: "POST", body }));
    return { status: res.status, body: await res.json() };
  };
  it("keeps a real picture under the user's own folder and refuses a renamed script", async () => {
    const good = await send([0x89, 0x50, 0x4e, 0x47, 1, 2], "id.png", "image/png");
    expect(good.status).toBe(201);
    expect(good.body.data.file).toMatchObject({ slot: "id", name: "id.png", type: "image/png" });
    expect(good.body.data.file.key).toMatch(/^payment-entries\/55555555-5555-4555-8555-555555555555\/[0-9a-f-]{36}\.png$/);
    expect(save).toHaveBeenCalledTimes(1);
    expect((await send("<script>alert(1)</script>", "id.png", "image/png")).status).toBe(415);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

it("a local sale line says what its price is for, and shows freight charged on top", () => {
  expect(billGoodsLine({ goodsName: "Walnut", qtyNo: 2500, netWeight: 25000, priceBasis: "kg", divideKgs: 1, coursePrice: 18, freight: 18, totalAmount: 450018, unit: "CARTONS" }, 1)).toMatchObject({ divideType: "D/KGs", divideWeight: 1, priceType: "Price / Kg", price: 18, freight: 18, amount: 450018 });
});
