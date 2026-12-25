/**
 * Loading / receiving route of a Purchase Booking for the loading tables (display only).
 * Reads what is already stored: the latest real loading entry first (report_payload / loading_location / loaded_at),
 * then the booking form. Nothing is computed or invented — a missing value stays "".
 */
type Rec = Record<string, any>;

export type LoadingRoute = {
  loadingCountry: string;
  loadingPort: string;
  loadingDate: string;
  receivedCountry: string;
  receivedPort: string;
  receivedDate: string;
};

const text = (...vals: unknown[]) => {
  for (const v of vals) {
    const s = String(v ?? "").trim();
    if (s && s !== "-" && s !== "—") return s;
  }
  return "";
};

/** `records` = the booking's real loading entries (any order); the latest one wins. */
export function loadingRouteOf(form: Rec | null | undefined, records: Rec[] = []): LoadingRoute {
  const f: Rec = form || {};
  const sorted = [...records].sort((a, b) =>
    String(a?.report_payload?.loadingDate || a?.loaded_at || a?.created_at || "").localeCompare(String(b?.report_payload?.loadingDate || b?.loaded_at || b?.created_at || "")),
  );
  const last: Rec = sorted[sorted.length - 1] || {};
  const p: Rec = last.report_payload || {};
  return {
    loadingCountry: text(p.loadingCountry, f.loadingCountry, f.originCountry),
    loadingPort: text(p.loadingPort, last.loading_location, f.loadingPort, f.exitPort),
    loadingDate: text(p.loadingDate, String(last.loaded_at || "").slice(0, 10), f.loadingDate),
    receivedCountry: text(p.receivingCountry, f.receivedCountry, f.destinationCountry),
    receivedPort: text(p.receivingPort, last.receiving_location, f.receivedPort, f.destinationPort),
    receivedDate: text(f.receivedDate, f.arrivalDate),
  };
}

/** "2026-12-24" / ISO timestamp → "24/12/2026"; anything else is shown as stored; empty → "". */
export function dmy(value: unknown): string {
  const s = String(value ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}
