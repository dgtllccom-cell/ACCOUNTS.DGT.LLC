import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ sql: vi.fn(), tx: null as unknown, calls: [] as Array<{ text: string; values: unknown[] }> }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: vi.fn(async () => ({ userId: "user-1", fullName: "Loader", countryIds: [], cityBranchIds: [] })) }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/api/idempotency", () => ({
  acquireIdempotencyLock: vi.fn(async () => ({ acquired: true, isReplayed: false, idempotencyKey: "", tenantHash: "" })),
  buildReplayedResponse: vi.fn(), commitIdempotencySuccess: vi.fn(), releaseIdempotencyLock: vi.fn(),
}));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (fn: (sql: unknown) => unknown) => fn({ begin: (cb: (tx: unknown) => unknown) => cb(mocks.tx) }) }));
vi.mock("@/lib/api/response", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/response")>("@/lib/api/response");
  return { ...actual, handleApiError: (error: unknown) => ({ error }) };
});

import { POST } from "@/app/api/erp/purchases/local-purchase/destination-stage/route";
import { ApiClientError } from "@/lib/api/response";
import { localLoadingLines, localPurchaseLoadingStats } from "@/lib/purchases/local-purchase-loading-entry";

const PURCHASE_ID = "5af5944f-3f9f-4308-b632-770c6238920e";
// A fresh row per test: the route appends to the parsed loading_details object, like it would on a freshly read row.
const makePurchase = (over: Record<string, unknown> = {}) => ({
  id: PURCHASE_ID, status: "posted", shipping_mode: "Loading", payment_mode: "Credit", roznamcha_entry_id: "r-1",
  journal_serial_no: "LP-JRN-00000009", goods_name: "WALNUT KERNELS", quantity_name: "Boxes", numbers: 1000, quantity_kgs: 25000,
  total_gross_weight: 25625, net_weight: 25000, origin_country_name: "UAE", warehouse_name: "Bill Warehouse",
  loading_details: {}, country_id: "c1", country_branch_id: "b1", city_branch_id: null, ...over,
});
const warehouse = { kind: "warehouse", warehouse: { name: "Al Ras Warehouse", mobile: "+971501234567" } };

function install(purchase: Record<string, unknown>, opts: { verifiedPayments?: number } = {}) {
  mocks.calls.length = 0;
  const tx: any = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    mocks.calls.push({ text, values });
    if (/for update/i.test(text)) return Promise.resolve([purchase]);
    if (/purchase_order_payments/i.test(text)) return Promise.resolve([{ verified_advance: 0, verified_other: 0, verified_count: opts.verifiedPayments ?? 0 }]);
    if (/roznamcha_entries/i.test(text)) return Promise.resolve([{ status: "posted" }]);
    if (/update public\.local_purchases/i.test(text)) return Promise.resolve([{ ...purchase }]);
    if (/purchase_lots|goods_transfers/i.test(text)) return Promise.resolve([{ qty: 0 }]);
    throw new Error(`unexpected SQL: ${text.slice(0, 80)}`);
  };
  tx.json = (v: unknown) => v;
  mocks.tx = tx;
}

const send = (loadingEntry: Record<string, unknown>) =>
  POST({ json: async () => ({ purchaseId: PURCHASE_ID, stage: "loading", loadingEntry }) } as unknown as NextRequest) as Promise<any>;

/** The loading_details object the UPDATE wrote (null when nothing was written). */
const savedDetails = (): any => {
  const update = mocks.calls.find((c) => /update public\.local_purchases/i.test(c.text));
  return update?.values.find((v: any) => v && typeof v === "object" && Array.isArray((v as any).entries)) ?? null;
};
const entry = { loadingDate: "2026-12-05", truckNo: "TRK-A", truckName: "Truck A", driverName: "Hamid", driverMobile: "0501112233", loadedQuantity: 300, grossWeight: 7500, netWeight: 7300 };

describe("POST local-purchase destination-stage (loading) with the New Loading Entry panel", () => {
  beforeEach(() => { vi.clearAllMocks(); install(makePurchase()); });

  it("stores a warehouse entry with the new keys, status loaded, quantity counted once, and writes no stock / driver_phone", async () => {
    const res = await send({ ...entry, destination: warehouse });
    expect(res.error).toBeUndefined();
    const saved = savedDetails();
    expect(saved.entries).toHaveLength(1);
    expect(saved.cumulativeLoadedQuantity).toBe(300);
    expect(saved.remainingQuantity).toBe(700);
    expect(saved.entries[0]).toMatchObject({
      truckNo: "TRK-A", truckName: "Truck A", driverName: "Hamid", driverMobile: "0501112233", driverPhone: "0501112233",
      loadedQuantity: 300, status: "loaded", warehouseName: "Al Ras Warehouse", blOrContainerNo: "—",
      destination: { kind: "warehouse", warehouse: { name: "Al Ras Warehouse", mobile: "+971501234567" } },
    });
    expect(saved.entries[0].transportDetails).toBe("To warehouse · Al Ras Warehouse · +971501234567");
    const sqlText = mocks.calls.map((c) => c.text).join("\n");
    expect(sqlText).not.toMatch(/lot_stock|stock_movements|product_inventory_balances|(insert into|update) public\.goods_transfers|driver_phone|receiving_warehouse_id/i);
  });

  it("a shift is an attribute of ONE entry: it adds the quantity once, never a second row", async () => {
    await send({ ...entry, loadedQuantity: 100, destination: { kind: "shift", shift: { toTruckNo: "TRK-C", toDriverMobile: "0509998888" } } });
    const saved = savedDetails();
    expect(saved.entries).toHaveLength(1);
    expect(saved.cumulativeLoadedQuantity).toBe(100);
    expect(saved.entries[0].destination).toEqual({ kind: "shift", shift: { toTruckNo: "TRK-C", toDriverMobile: "0509998888" } });
  });

  it("export by sea feeds the Warehouse Register keys (blOrContainerNo / containerNo / blNo)", async () => {
    await send({ ...entry, destination: { kind: "export", export: { mode: "sea", fields: { containerNo: "MSKU1234567", blNo: "BL-9", portOfUnloading: "Jebel Ali" } } } });
    expect(savedDetails().entries[0]).toMatchObject({ blOrContainerNo: "MSKU1234567", containerNo: "MSKU1234567", blNo: "BL-9", route: "UAE → Jebel Ali", status: "loaded" });
  });

  it("refuses an incomplete destination with a readable 422 and writes nothing", async () => {
    // purchase loading: a warehouse needs only its name (account) — the mobile is optional now
    const res = await send({ ...entry, destination: { kind: "warehouse", warehouse: {} } });
    expect(res.error).toBeInstanceOf(ApiClientError);
    expect(res.error).toMatchObject({ status: 422, code: "INVALID_DESTINATION", message: "Loading destination is incomplete or invalid: warehouse name is required." });
    expect(res.error.details).toHaveProperty(["warehouse.name"]);
    expect(savedDetails()).toBeNull();
  });

  it("refuses a shift onto the same truck and an export without a mode (export details themselves are optional)", async () => {
    const same = await send({ ...entry, destination: { kind: "shift", shift: { toTruckNo: "trk-a", toDriverMobile: "0509998888" } } });
    expect(same.error).toMatchObject({ status: 422, code: "INVALID_DESTINATION" });
    const exp = await send({ ...entry, destination: { kind: "export", export: { fields: { flightNo: "EK1" } } } });
    expect(exp.error.details).toMatchObject({ "export.mode": "lent.err_required" });
    expect(savedDetails()).toBeNull();
  });

  it("still enforces the remaining quantity (counting string-encoded earlier entries) with a valid destination", async () => {
    install(makePurchase({ loading_details: JSON.stringify({ entries: [{ loadedQuantity: 800, truckNo: "OLD" }] }) }));
    const res = await send({ ...entry, loadedQuantity: 300, destination: warehouse });
    expect(res.error).toMatchObject({ status: 422, code: "OVERLOADING" });
    expect(savedDetails()).toBeNull();

    install(makePurchase({ loading_details: JSON.stringify({ entries: [{ loadedQuantity: 800, truckNo: "OLD" }] }) }));
    await send({ ...entry, loadedQuantity: 200, destination: warehouse });
    const saved = savedDetails();
    expect(saved.entries).toHaveLength(2);
    expect(saved.cumulativeLoadedQuantity).toBe(1000);
    expect(saved.remainingQuantity).toBe(0);
  });

  it("leaves the payment gate exactly as it was: a Cash bill with no posted payment is refused, destination or not", async () => {
    install(makePurchase({ payment_mode: "Cash" }), { verifiedPayments: 0 });
    const res = await send({ ...entry, destination: warehouse });
    expect(res.error).toMatchObject({ status: 422, code: "PAYMENT_NOT_ELIGIBLE" });
    expect(savedDetails()).toBeNull();

    install(makePurchase({ payment_mode: "Cash" }), { verifiedPayments: 1 });
    expect((await send({ ...entry, destination: warehouse })).error).toBeUndefined();
  });

  it("save, finish later: kept beside the entries, counted for nothing, and taken away when it is completed", async () => {
    await send({ loadedQuantity: 300, draft: true, loadingKind: "export", truckNo: "TRK-A" });
    const update = mocks.calls.find((c) => /update public\.local_purchases/i.test(c.text))!;
    expect(update.text).not.toMatch(/loading_status|loading_completed_at|truck_no/);
    const kept = update.values.find((v: any) => v?.drafts) as any;
    expect(kept.entries).toBeUndefined();
    expect(kept.drafts).toHaveLength(1);
    expect(kept.drafts[0]).toMatchObject({ status: "draft", loadedQuantity: 300, loadingKind: "export", truckNo: "TRK-A" });
    expect(localPurchaseLoadingStats({ numbers: 1000, loading_details: kept })).toMatchObject({ loaded: 0, remaining: 1000 });
    expect(localLoadingLines({ numbers: 1000, loading_details: kept }).map((l) => [l.draft, l.quantity])).toEqual([[true, 300]]);

    install(makePurchase({ loading_details: { drafts: [...kept.drafts, { id: "other", loadedQuantity: 5 }] } }));
    await send({ ...entry, draftId: kept.drafts[0].id, loadingKind: "truck", transportCompany: "Carrier", destination: warehouse });
    const saved = savedDetails();
    expect(saved.drafts.map((d: any) => d.id)).toEqual(["other"]);
    expect(saved.entries[0]).toMatchObject({ loadingKind: "truck", transportCompany: "Carrier", loadedQuantity: 300, status: "loaded" });
  });

  it("an unfinished loading is held to the same quantity and payment rules", async () => {
    expect((await send({ loadedQuantity: 1001, draft: true })).error).toMatchObject({ code: "OVERLOADING" });
    install(makePurchase({ payment_mode: "Cash" }), { verifiedPayments: 0 });
    expect((await send({ loadedQuantity: 10, draft: true })).error).toMatchObject({ code: "PAYMENT_NOT_ELIGIBLE" });
  });

  it("from one warehouse to another needs no truck and never writes the bill's truck on the entry", async () => {
    install(makePurchase({ truck_no: "OLD-1", driver_name: "Old" }));
    await send({ loadedQuantity: 100, loadingKind: "warehouse", fromWarehouse: "Deira Store", destination: warehouse });
    expect(savedDetails().entries[0]).toMatchObject({ truckNo: "—", driverName: "—", fromWarehouse: "Deira Store" });
    expect(mocks.calls.find((c) => /update public\.local_purchases/i.test(c.text))!.values).toContain("OLD-1");
  });

  it("a legacy caller with no destination keeps the old entry shape (nothing new stored)", async () => {
    const res = await send({ loadingDate: "2026-12-05", truckNo: "E2E-0001", driverName: "E2E Driver", blOrContainerNo: "CONT-E2E", route: "Local → Warehouse", loadedQuantity: 50 });
    expect(res.error).toBeUndefined();
    const e = savedDetails().entries[0];
    expect(e).toMatchObject({ truckNo: "E2E-0001", blOrContainerNo: "CONT-E2E", route: "Local → Warehouse", transportDetails: "Loading", status: "loaded" });
    expect(e).not.toHaveProperty("destination");
    expect(e).not.toHaveProperty("driverMobile");
  });

  it("edits an existing entry in-place via entryId even on a fully loaded bill without doubling quantity", async () => {
    install(makePurchase({
      loading_status: "completed",
      loading_details: {
        entries: [{
          id: "entry-1",
          entryNo: 1,
          loadingNumber: "LD-01",
          truckNo: "TRK-1",
          loadedQuantity: 1000,
          createdAt: "2026-12-05T10:00:00Z",
          createdBy: "user-1",
        }],
      },
    }));
    const res = await send({
      entryId: "entry-1",
      loadingDate: "2026-12-06",
      truckNo: "TRK-2",
      driverName: "Ali",
      driverMobile: "0501112233",
      loadedQuantity: 1000,
      destination: { kind: "warehouse", warehouse: { name: "DAMAAN Warehouse", mobile: "+971500000001" } },
    });
    expect(res.error).toBeUndefined();
    const saved = savedDetails();
    expect(saved.entries).toHaveLength(1);
    expect(saved.cumulativeLoadedQuantity).toBe(1000);
    expect(saved.remainingQuantity).toBe(0);
    expect(saved.entries[0]).toMatchObject({
      id: "entry-1",
      entryNo: 1,
      loadingNumber: "LD-01",
      truckNo: "TRK-2",
      warehouseName: "DAMAAN Warehouse",
    });

    // Rejects overloading when edited quantity exceeds booked total
    install(makePurchase({ loading_details: { entries: [{ id: "entry-1", loadedQuantity: 700 }, { id: "entry-2", loadedQuantity: 300 }] } }));
    const over = await send({ entryId: "entry-1", loadedQuantity: 800, truckNo: "TRK-2", destination: warehouse });
    expect(over.error).toMatchObject({ status: 422, code: "OVERLOADING" });
  });
});


describe("POST local-purchase destination-stage (warehouse)", () => {
  it.each([null, "in_progress", "completed"])("never marks a warehouse selection as received (%s)", async (prior) => {
    install(makePurchase({ shipping_mode: "Transfer Layout", warehouse_transfer_status: prior }));
    const response = await POST({
      json: async () => ({ purchaseId: PURCHASE_ID, stage: "warehouse_transfer" }),
    } as unknown as NextRequest) as any;
    expect(response.error).toMatchObject({ status: 409, code: "USE_GOODS_TRANSFER_JOURNAL" });
    expect(mocks.calls.map((call) => call.text).join(" ")).not.toMatch(/update\s+public\.local_purchases|insert into/i);
  });
});
