import { describe, expect, it } from "vitest";
import {
  SHARE_LANGS,
  completedBillShareMessage,
  documentShareMessage,
  profileCertificateShareMessage,
  profileShareMessage,
  reportShareMessage,
  simpleReportShareMessage,
  userJournalShareMessage,
} from "@/lib/whatsapp/share-messages";

const when = "2026-12-15T10:00:00Z";
const bill = { billNo: "PB-1", manualBillNo: "M-9", supplier: "ABC", blNumbers: "BL1", contractQty: "10", loadedQty: "10", unit: "MT", purchaseAmount: "$5.00", totalPaid: "5.00", currency: "AED", completedAt: "2026-12-14", completedBy: "Ali" };
const cert = { accountCode: "AC1", accountName: "Name", owner: "Own", branchName: "Br", branchCode: "B1", countryName: "UAE", status: "ACTIVE", balance: "1", currency: "USD", link: "https://x" };

const builders: Record<string, (lang: string) => string> = {
  report: (l) => reportShareMessage(l, { title: "T", scope: "S", generatedAt: when, records: 3 }),
  simple: (l) => simpleReportShareMessage(l, { title: "T", transactions: 3, generatedAt: when }),
  document: (l) => documentShareMessage(l, { title: "T" }),
  account: (l) => profileShareMessage(l, { kind: "account", name: "N", code: "C" }),
  user: (l) => profileShareMessage(l, { kind: "user", name: "N", code: "C" }),
  journal: (l) => userJournalShareMessage(l, { rows: 4 }),
  bill: (l) => completedBillShareMessage(l, bill),
  cert: (l) => profileCertificateShareMessage(l, cert),
};

describe("WhatsApp share messages follow the chosen language", () => {
  for (const [name, build] of Object.entries(builders)) {
    it(`${name}: all five languages differ and none is empty`, () => {
      const texts = SHARE_LANGS.map((l) => build(l));
      expect(new Set(texts).size).toBe(5);
      for (const t of texts) expect(t.trim().length).toBeGreaterThan(0);
    });
  }

  it("non-English messages carry no leftover English labels", () => {
    for (const l of ["ur", "ar", "fa", "ps"]) {
      for (const text of [builders.report(l), builders.bill(l), builders.cert(l), builders.document(l)]) {
        expect(text).not.toMatch(/Scope|Records|Generated|Supplier|Balance|Remaining|Official|Account Code/);
      }
    }
  });

  it("unknown language falls back to English", () => {
    expect(builders.report("xx")).toBe(builders.report("en"));
  });
});
