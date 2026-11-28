import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { range, selectRow, upsert } = vi.hoisted(() => ({
  range: vi.fn(),
  selectRow: vi.fn(),
  upsert: vi.fn()
}));

vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ isSuperAdmin: true }) }));
vi.mock("@/lib/db/local-postgres", () => ({
  withReadPg: async () => null,
  withLocalPg: async (read: (sql: typeof selectRow) => unknown) => read(selectRow)
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select() { return this; },
      is() { return this; },
      order() { return this; },
      range
    })
  })
}));
vi.mock("@/lib/services/enterprise-multilingual-service", () => ({
  upsertRecordTranslationRpc: upsert,
  saveVerifiedEnterpriseRecordTranslations: vi.fn()
}));
vi.mock("@/lib/i18n/localize-records", () => ({ invalidateSystemDictionaryCache: vi.fn() }));
vi.mock("@/lib/api/audit", () => ({ auditApiAction: vi.fn() }));

import { GET, POST } from "@/app/api/erp/translations/management/route";

const url = "http://localhost/api/erp/translations/management";
const entry = {
  id: "44937d52-6090-4eb1-ab2d-eeb3b9c34089",
  record_table: "system_dictionary",
  record_id: "a4e886e9-cd39-5e4c-82e3-9ff2ac0ba160",
  field_name: "term",
  original_text: "Invoice Payment Hua",
  original_language_code: "en",
  english_text: "Invoice Payment Hua",
  urdu_text: "انوائس ادا ہو گئی",
  pashto_text: "د بل پیسې ورکړل شوې",
  persian_text: "فاکتور پرداخت شد",
  arabic_text: "تم دفع الفاتورة"
};

beforeEach(() => vi.resetAllMocks());

it("applies the offset to matching rows even if they appear beyond the first database batch", async () => {
  const firstBatch = Array.from({ length: 500 }, () => entry);
  firstBatch[0] = { ...entry, english_text: "" };
  range.mockResolvedValueOnce({ data: firstBatch }).mockResolvedValueOnce({
    data: [{ ...entry, english_text: "Second match", urdu_text: "" }, { ...entry, english_text: "Third match", arabic_text: "" }]
  });

  const response = await GET(new NextRequest(`${url}?missingOnly=true&limit=1&offset=1`));
  const result = await response.json();

  expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
  expect(result.data.translations).toEqual([expect.objectContaining({ englishText: "Second match" })]);
  expect(result.data.hasMore).toBe(true);
});

it("corrects English on the existing entry and preserves the recorded original", async () => {
  selectRow.mockResolvedValue([entry]);
  const response = await POST(new NextRequest(url, {
    method: "POST",
    body: JSON.stringify({
      id: entry.id,
      recordTable: entry.record_table,
      recordId: entry.record_id,
      fieldName: entry.field_name,
      originalText: "Invoice Paid",
      englishText: "Invoice Paid"
    })
  }));

  expect(response.status).toBe(201);
  expect(upsert).toHaveBeenCalledOnce();
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
    recordId: entry.record_id,
    originalText: entry.original_text,
    english: "Invoice Paid"
  }));
});
