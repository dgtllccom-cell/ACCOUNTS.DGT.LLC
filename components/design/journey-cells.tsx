"use client";

import React from "react";
import { RgSub } from "@/components/design/register-cells";
import { localizeCountryName } from "@/lib/i18n/country-names";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { dmy } from "@/lib/purchases/loading-route";
import { journeyLine, localLoaded, type BillJourney, type JourneyPlace, type LocalLoaded } from "@/lib/journal/bill-journey";
import { localPaymentRow } from "@/lib/journal/local-payment-row";

const CHIP = "mb-0.5 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold";
const TONE = { no: "bg-[#e2e8f0] text-[#1e293b]", way: "bg-[#dbeafe] text-[#1d4ed8]", part: "bg-[#fef3c7] text-[#92400e]", yes: "bg-[#d1fae5] text-[#047857]" };

/** Not loaded yet, on the way, arrived: the same words on every payment list and on the payment page. */
export function useJourneyText(lang: string) {
  const s = useErpScreen("pjy", lang);
  const line = (p: JourneyPlace) => journeyLine({ ...p, country: p.country ? localizeCountryName(p.country, lang) : "" });
  return {
    s,
    /** one line for the payment page and its prints: "Iran · Bandar Abbas, 05/12/2026", with planned or expected said in words */
    loadingLine: (j: BillJourney) => { const x = line(j.loading); return x && j.loading.planned ? `${x} (${s.t("planned", "As planned on the booking")})` : x; },
    receivingLine: (j: BillJourney) => { const x = line({ ...j.receiving, date: "" }), d = j.receiving.date; return [x, d ? `${j.receiving.expected ? s.t("expected", "Expected") : s.t("received_on", "Received")} ${dmy(d)}` : ""].filter(Boolean).join(", "); },
    state: (j: BillJourney) => j.state === "not_loaded" ? s.t("not_loaded", "Not loaded yet") : j.state === "arrived" ? s.t("arrived", "Arrived") : s.t("on_the_way", "On the way"),
    count: (j: BillJourney) => j.loadings > 1 ? s.t("arrived_of", "{a} of {n} loadings arrived").replace("{a}", String(j.arrived)).replace("{n}", String(j.loadings)) : "",
    loaded: (l: LocalLoaded) => l.state === "no" ? s.t("loaded_no", "Loaded: not yet") : l.state === "part" ? s.t("loaded_part", "Partly loaded") : s.t("loaded_yes", "Loaded: yes"),
  };
}

function Place({ lang, country, port, date, label }: { lang: string; country: string; port: string; date: string; label?: string }) {
  return (
    <>
      <b className="block"><bdi>{country ? localizeCountryName(country, lang) : "—"}</bdi></b>
      <RgSub><bdi>{port || "—"}</bdi></RgSub>
      <RgSub>{label && date ? `${label} ` : ""}<bdi dir="ltr" className="whitespace-nowrap">{date ? dmy(date) : "—"}</bdi></RgSub>
    </>
  );
}

/** One Loading cell: the state, then country, port and date; a plan of the booking says that it is one. */
export function JourneyLoadingCell({ journey, lang, children }: { journey: BillJourney; lang: string; children?: React.ReactNode }) {
  const { s, state, count } = useJourneyText(lang), { loading } = journey;
  return (
    <div className="min-w-[104px]" data-testid="journey-loading" data-state={journey.state}>
      <span className={`${CHIP} ${journey.state === "arrived" ? TONE.yes : journey.state === "on_the_way" ? TONE.way : TONE.no}`}>{state(journey)}</span>
      {count(journey) && <RgSub>{count(journey)}</RgSub>}
      <Place lang={lang} {...loading} />
      {loading.planned && (loading.country || loading.port || loading.date) && <RgSub className="italic">{s.t("planned", "As planned on the booking")}</RgSub>}
      {children}
    </div>
  );
}

/** One Receiving cell: country, port and the day of arrival, called expected until the goods are really received. */
export function JourneyReceivingCell({ journey, lang }: { journey: BillJourney; lang: string }) {
  const { s } = useJourneyText(lang), { receiving } = journey;
  return <div className="min-w-[104px]" data-testid="journey-receiving" data-expected={receiving.expected || undefined}><Place lang={lang} {...receiving} label={receiving.expected ? s.t("expected", "Expected") : s.t("received_on", "Received")} /></div>;
}

/** Local bills: loaded yes or not yet, and how much of it is loaded. */
export function LocalLoadedChip({ value, lang }: { value: LocalLoaded; lang: string }) {
  const { loaded } = useJourneyText(lang), q = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 3 });
  return <span data-testid="local-loaded" data-state={value.state} className={`${CHIP} ${value.state === "yes" ? TONE.yes : value.state === "part" ? TONE.part : TONE.no}`}>{loaded(value)}{value.state === "part" && <> <bdi dir="ltr">{q(value.loaded)} / {q(value.booked)}</bdi></>}</span>;
}

/** A local bill inside a mixed list: the loading (with loaded yes or not yet) or the receiving, place and date. */
export function LocalPlaceCell({ row, part, lang }: { row: Record<string, any>; part: "loading" | "receiving"; lang: string }) {
  const { s } = useJourneyText(lang), p = localPaymentRow(row, "purchase")[part];
  return (
    <div className="min-w-[104px]">
      {part === "loading" && <LocalLoadedChip value={localLoaded(row, "purchase")} lang={lang} />}
      <b className="block"><bdi>{(p.place === "Purchase location" ? s.tGlobal("gtj.purchase_location", "Purchase location") : p.place) || "—"}</bdi></b>
      <RgSub><bdi dir="ltr">{p.date ? dmy(p.date) : "—"}</bdi></RgSub>
    </div>
  );
}

/** On a phone the wide registers scroll sideways: the state and the route stand under the bill number, so they are read without scrolling. */
export function JourneyPhoneNote({ journey, lang }: { journey: BillJourney; lang: string }) {
  const text = useJourneyText(lang), from = text.loadingLine(journey), to = text.receivingLine(journey);
  return (
    <div className="mt-1 max-w-[170px] whitespace-normal md:hidden" data-testid="journey-phone">
      <span className={`${CHIP} ${journey.state === "arrived" ? TONE.yes : journey.state === "on_the_way" ? TONE.way : TONE.no}`}>{text.state(journey)}</span>
      {from && <RgSub>{text.s.t("col_loading", "Loading")}: <bdi>{from}</bdi></RgSub>}
      {to && <RgSub>{text.s.t("col_receiving", "Receiving")}: <bdi>{to}</bdi></RgSub>}
    </div>
  );
}
