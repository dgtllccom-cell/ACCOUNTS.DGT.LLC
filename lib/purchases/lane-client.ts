/**
 * Browser-side helpers shared by every screen that shows a loading row's Purchase Lane action
 * (the Loading Records report and the per-booking Load Details form).
 */

export type LaneState = {
  id: string;
  lane_status: string;
  leg_no: number;
  owner_type: string;
  ownerChanged: boolean;
  current_location: string | null;
  assigned_to: string | null;
  disposition: string | null;
};

/** Lane state of the given loading rows, keyed by loading record id (rows not yet in the lane are simply absent). */
export async function fetchLaneStates(ids: string[]): Promise<Record<string, LaneState>> {
  return (await readLaneStates(ids)) ?? {};
}

/** Same read, but `null` when it failed: "not read" must never look like "not transferred" (a transferred load would offer Transfer again). */
export async function readLaneStates(ids: string[]): Promise<Record<string, LaneState> | null> {
  const clean = ids.filter(Boolean);
  if (!clean.length) return {};
  try {
    const r = await fetch(`/api/erp/purchases/lane?loadingRecordIds=${clean.join(",")}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    return r.ok && j?.data?.states ? (j.data.states as Record<string, LaneState>) : null;
  } catch {
    return null;
  }
}

/** Puts a loading row into the Purchase Lane (idempotent — one lane row per loading record) and returns the lane id. */
export async function ensureLaneForLoading(loadingRecordId: string): Promise<string> {
  const r = await fetch("/api/erp/purchases/lane", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "ensure", loadingRecordId }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.ok || !j?.data?.lane?.id) throw new Error(j?.error?.message || "Could not send this load to the Purchase Lane.");
  return j.data.lane.id as string;
}

/**
 * "Send to P/S Journal" from the Local Purchase / Local Sales loading screens: the server checks the bill is loaded and in scope,
 * creates its journal row(s) (idempotent — never a second row for the same load) and returns the lane ids. No payment, no posting.
 */
export async function sendLoadedToJournal(body: { localPurchaseId?: string; salesLoadingRecordIds?: string[] }): Promise<string[]> {
  const r = await fetch("/api/erp/purchases/lane", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "send_loaded", ...body }),
  });
  const j = await r.json().catch(() => ({}));
  const ids = (j?.data?.lanes ?? []).map((l: { id: string }) => l.id).filter(Boolean) as string[];
  if (!r.ok || !j?.ok || !ids.length) throw new Error(j?.error?.message || "Could not send this bill to the P/S General Transfer Journal.");
  return ids;
}

/** Deep link into the Purchase Transit & Lane report: filter to one booking, open the transfer form, or open one load. */
export function laneReportHref(p: { purchaseOrderId?: string | null; laneIds?: string[]; action?: "transfer"; focus?: string; source?: "purchase_booking" | "local_purchase" | "sales_booking" | "local_sales"; returnTo?: string | null }): string {
  const qs = new URLSearchParams();
  if (p.purchaseOrderId) qs.set("po", String(p.purchaseOrderId));
  if (p.laneIds?.length) qs.set("laneIds", p.laneIds.join(","));
  if (p.action) qs.set("action", p.action);
  if (p.focus) qs.set("focus", p.focus);
  qs.set("source", p.source ?? "purchase_booking");
  // Back from the journal returns to the screen the Transfer was pressed on (owner 14-Dec-2026): the callers open the journal
  // with a FULL navigation, so browser history alone cannot be trusted — the origin screen travels in ?returnTo=.
  const returnTo = p.returnTo ?? (typeof window !== "undefined" ? window.location.pathname + window.location.search : null);
  if (returnTo && returnTo.startsWith("/dashboard") && !returnTo.startsWith("/dashboard/purchase/purchase-transit-lane")) qs.set("returnTo", returnTo);
  return `/dashboard/purchase/purchase-transit-lane?${qs.toString()}`;
}
