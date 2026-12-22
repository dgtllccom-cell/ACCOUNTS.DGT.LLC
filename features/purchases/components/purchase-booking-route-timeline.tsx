"use client";

import React from "react";
import { ArrowRight, Flag, MapPin, Truck } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import type { BookingReportData } from "@/lib/purchases/booking-report";
import { STEP_DASH } from "@/features/purchases/components/purchase-booking-step-shared";

const TONES = {
  loading: { box: "border-amber-400 bg-amber-50/60 dark:bg-amber-950/20", head: "bg-amber-500" },
  transit: { box: "border-violet-400 bg-violet-50/60 dark:bg-violet-950/20", head: "bg-violet-600" },
  receiving: { box: "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20", head: "bg-emerald-600" },
};

const MODE_KEY: Record<string, string> = { "By Sea": "ship_sea", "By Road": "ship_road", "By Train": "ship_train", "By Air": "ship_air" };

/** The route of the bill in the order it travels: loading, then transit (when the bill has one), then receiving. */
export function BookingRouteTimeline({ data, lang }: { data: BookingReportData; lang: string }) {
  const tr = (key: string, fallback: string) => t(lang as never, `pbk.${key}` as never, fallback);
  const by = (mode?: string): string[][] => (mode ? [[tr("goes_by", "Goes by"), tr(MODE_KEY[mode] ?? "ship_sea", mode)]] : []);
  const stages = [
    { key: "loading" as const, icon: Truck, title: tr("loading_details", "Loading Details"),
      rows: [...by(data.loading.by), [tr("loading_country", "Loading Country"), data.loading.fromCountry], [tr("loading_port", "Loading Port / Border"), data.loading.fromPort], [tr("loading_date", "Loading Date"), data.loading.date]] },
    ...(data.transit ? [{ key: "transit" as const, icon: MapPin, title: tr("transit_details", "Transit (via another country)"),
      rows: [...by(data.transit.by), [tr("transit_country", "Transit Country"), data.transit.country], [tr("transit_entry_port", "Transit Entry Port / Border"), data.transit.port], [tr("transit_exit_port", "Transit Exit Port / Border"), data.transit.exitPort ?? ""], [tr("transit_date", "Transit Date"), data.transit.date]] }] : []),
    { key: "receiving" as const, icon: Flag, title: tr("receiving_details", "Receiving Details"),
      rows: [...by(data.receiving.by), [tr("receiving_country", "Receiving Country"), data.receiving.toCountry], [tr("receiving_port", "Receiving Port / Border"), data.receiving.toPort], [tr("receiving_date", "Receiving Date"), data.receiving.date]] },
  ];
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-stretch" data-testid="booking-route-timeline">
      {stages.map((stage, index) => {
        const Icon = stage.icon;
        return (
          <React.Fragment key={stage.key}>
            {index > 0 ? <ArrowRight aria-hidden className="h-5 w-5 shrink-0 self-center text-slate-400 max-md:rotate-90 md:rtl:rotate-180" /> : null}
            <section data-testid={`route-${stage.key}`} className={cn("min-w-0 flex-1 overflow-hidden rounded-xl border-2", TONES[stage.key].box)}>
              <h4 className={cn("flex items-center gap-2 px-3 py-2 text-sm font-black text-white", TONES[stage.key].head)}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/25 text-xs" dir="ltr">{index + 1}</span>
                <Icon className="h-4 w-4 shrink-0" />
                <span>{stage.title}</span>
              </h4>
              <dl className="space-y-2 p-3">
                {stage.rows.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{label}</dt>
                    <dd className="break-words text-sm font-black text-slate-900 dark:text-slate-100">{value || STEP_DASH}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </React.Fragment>
        );
      })}
    </div>
  );
}
