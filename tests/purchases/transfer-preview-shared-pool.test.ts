import { beforeEach, expect, it, vi } from "vitest";

// Owner 1-Jan-2027: the transfer page took ~15 s to open because the read-only preview opened its own database connection.
const calls: string[] = [];
const fake = (tag: string) => ({ begin: async () => { calls.push(tag); throw new Error(`stop:${tag}`); } });
vi.mock("@/lib/db/local-postgres", () => ({
  getSharedPg: () => fake("shared"),
  retryLostPath: (work: () => Promise<unknown>) => work(),
  withLocalPg: async (fn: (sql: unknown) => Promise<unknown>) => fn(fake("own")),
}));
beforeEach(() => { calls.length = 0; });
const session = { userId: "11111111-2222-4333-8444-555555555555", fullName: "T", email: "t@x" };

it("the preview (dry run) borrows the shared pool; the real transfer keeps its own connection", async () => {
  const { transferPurchaseBookingViaLocalPg } = await import("@/lib/services/purchase-booking-transfer-local-pg");
  await expect(transferPurchaseBookingViaLocalPg({ session, orderId: session.userId, body: {}, dryRun: true })).rejects.toThrow("stop:shared");
  await expect(transferPurchaseBookingViaLocalPg({ session, orderId: session.userId, body: {} })).rejects.toThrow("stop:own");
  expect(calls).toEqual(["shared", "own"]);
}, 60000);
