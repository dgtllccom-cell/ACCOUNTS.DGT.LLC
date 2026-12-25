"use client";

import { useMemo, type ReactNode } from "react";
import { countryLabel } from "@/lib/purchase-ui/country-name";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { fmtInt, fmtPct } from "@/lib/purchase-ui/money-unit";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoRows, DemoTile, DemoTileRow, DemoTopBar } from "@/components/design/demo-kit";
import { Globe2, Layers, ShoppingCart, Truck } from "lucide-react";

/**
 * Approved header for "Purchase Loading Records". Quantities and record counts are the page's OWN already-computed numbers
 * (loadingSummaryRows = booked / loaded quantity per country from the contracts; records = the loading records in scope).
 * Quantities are plain sums in the unit the page already uses (bags); nothing is converted, posted or invented.
 */
type SummaryRow = { country: string; totalQuantity: number; loadedQuantity: number; totalPOs: Set<string> };
type LoadingRec = { loading_status?: string | null; [k: string]: any };

const stageOf = (status: unknown): "loaded" | "transit" | "delivered" | "pending" | null => {
  const s = String(status ?? "").toLowerCase();
  if (s === "loaded") return "loaded";
  if (s === "dispatched" || s === "in_transit") return "transit";
  if (s === "received" || s === "partially_received") return "delivered";
  if (s === "pending" || s === "draft") return "pending";
  return null; // cancelled / unknown: not part of the four loading stages
};

export function LoadingApprovedHeader({
  summaryRows, records, toolbar, unitLabel, scopeCountry, onCountryOpen,
}: {
  summaryRows: readonly SummaryRow[]; records: readonly LoadingRec[]; toolbar: ReactNode; unitLabel: string; scopeCountry?: string; onCountryOpen?: (country: string) => void;
}) {
  const s = useErpScreen("pap");
  const m = useMemo(() => {
    const booked = summaryRows.reduce((a, r) => a + r.totalQuantity, 0);
    const loaded = summaryRows.reduce((a, r) => a + r.loadedQuantity, 0);
    const left = Math.max(0, booked - loaded);
    const pos = new Set<string>();
    summaryRows.forEach((r) => r.totalPOs.forEach((p) => pos.add(p)));
    const count = { loaded: 0, transit: 0, delivered: 0, pending: 0 };
    records.forEach((r) => { const st = stageOf(r.loading_status); if (st) count[st] += 1; });
    return { booked, loaded, left, bookings: pos.size, count, hasData: summaryRows.length > 0 };
  }, [summaryRows, records]);

  const only = summaryRows.length === 1 && summaryRows[0].country ? summaryRows[0].country : "";
  // a scoped user (one country) sees that country in the card titles, not "All Countries"
  const scope = (scopeCountry ? countryLabel(scopeCountry, s.t) : "") || (only ? countryLabel(only, s.t) : "") || s.t("allCountries", "All Countries");
  const q = (n: number) => (m.hasData ? `${fmtInt(n)} ${unitLabel}` : "—");
  const rec = s.t("records", "Records");
  const stageRows = [
    { key: "l", label: s.t("loaded", "Loaded"), value: m.count.loaded, dot: "#7c3aed" },
    { key: "t", label: s.t("inTransit", "In Transit"), value: m.count.transit, dot: "#2563eb" },
    { key: "d", label: s.t("delivered", "Delivered"), value: m.count.delivered, dot: "#e11d48" },
    { key: "p", label: s.t("pendingLoad", "Pending Load"), value: m.count.pending, dot: "#059669" },
  ];
  const countryRows = [...summaryRows].sort((a, b) => b.totalQuantity - a.totalQuantity);
  const loadedPct = fmtPct(m.loaded, m.booked);
  const leftPct = fmtPct(m.left, m.booked);

  return (
    <>
    {/* One thin top bar (owner-approved demo): the page title and its scope dropdown. */}
    <DemoTopBar testId="plr-top" title={s.t("loadingBooking", "Purchase Loading Booking")} icon={<Truck />}>
      <div className="dgt-pa-toolbar flex flex-wrap items-center gap-1.5">{toolbar}</div>
    </DemoTopBar>
    {/* Three page cards (same figures as before): loading summary · loading status · countries (role card) */}
    <DemoCards className="mb-3">
      <DemoCard title={`${s.t("loadingSummary", "Loading Summary")} (${scope})`} sub={unitLabel} icon={<ShoppingCart />} color={DEMO_CARD_COLORS[0]} testId="plr-card-summary">
        <DemoTileRow cols={3}>
          <DemoTile color="#334155" label={s.t("bookedQuantity", "Booked Quantity")} value={q(m.booked)} note={m.hasData ? `${fmtInt(m.bookings)} ${rec}` : undefined} />
          <DemoTile color="#059669" label={s.t("loadedQuantity", "Loaded Quantity")} value={<span className="text-emerald-700">{q(m.loaded)}</span>} note={loadedPct ? `${loadedPct} ${s.t("loaded", "Loaded")}` : undefined} />
          <DemoTile color="#e11d48" label={s.t("leftToLoad", "Left to Load")} value={<span className="text-rose-600">{q(m.left)}</span>} note={leftPct ? `${leftPct} ${s.t("pendingLoad", "Pending Load")}` : undefined} />
        </DemoTileRow>
      </DemoCard>
      <DemoCard title={`${s.t("loadingStatus", "Loading Status")} (${scope})`} sub={s.t("currentPeriod", "Current period")} icon={<Layers />} color={DEMO_CARD_COLORS[1]} testId="plr-card-status">
        <DemoRows rows={stageRows.map((r) => [
          <span key={r.key} className="inline-flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: r.dot }} />{r.label}</span>,
          <span key={`${r.key}-v`} className="font-mono">{fmtInt(r.value)} <small className="font-sans text-[11px] font-semibold text-slate-500">{rec}</small></span>,
        ])} />
      </DemoCard>
      <DemoCard title={`${s.t("countries", "Countries")} (${countryRows.length})`} sub={scope} icon={<Globe2 />} color={DEMO_CARD_COLORS[2]} testId="plr-card-countries">
        <DemoRows rows={countryRows.length ? countryRows.map((r) => [
          onCountryOpen ? <button key={r.country} type="button" onClick={() => onCountryOpen(r.country)} className="text-start font-semibold text-slate-700 hover:text-blue-700 hover:underline">{countryLabel(r.country, s.t)}</button> : countryLabel(r.country, s.t),
          <span key={`${r.country}-v`} className="font-mono">{fmtInt(r.totalQuantity)} {unitLabel} <small className="ms-1 rounded-full bg-emerald-50 px-1.5 py-0.5 font-sans text-[11px] font-bold text-emerald-700">{fmtInt(r.totalPOs.size)}</small></span>,
        ]) : [["—", "—"]]} />
      </DemoCard>
    </DemoCards>
    </>
  );
}
