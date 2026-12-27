"use client";

import type { ReactNode } from "react";
import { ArrowRightLeft, Plus, Trash2 } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { SearchSelect } from "@/components/ui/search-select";
import { CustomerOrderOfficeFields, type OfficeLists } from "@/features/clearing-agent/components/customer-order-office-fields";
import { LocationPicker } from "@/features/location-master/components/location-picker";

export type TransitStage = {
  id: string;
  countryId: string;
  countryName: string;
  branchId: string;
  branchName: string;
  operation: "import" | "transit" | "re_export";
  entryPoint: string;
  exitPoint: string;
  entryPointId?: string;
  exitPointId?: string;
  entryPointType?: "border" | "port";
  exitPointType?: "border" | "port";
  arrivalDate?: string;
  /** How the goods leave this country for the next one. */
  onwardMode?: "by_road" | "by_sea" | "by_air" | "by_rail";
  handledBy?: "our_branch" | "external_agent";
  agentAccountId?: string;
  agentAccountName?: string;
  agentAccountCode?: string;
  /** the user of our branch who does the work here */
  userId?: string;
  userName?: string;
};

type Named = { id: string; name: string; code?: string | null };

const FIELD = "w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20";
const LABEL = "block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1";

/** Transit countries between loading and receiving, in travel order: where the goods pass, and whose office does the work there. */
export function CustomerOrderTransitCard({ lang, stages, firstMode, countries, lists, billChoice, customsForm, saveOf, locked, onToggle, onAdd, onRemove, onChange, masterVersion, onOpenMaster, reExport = false }: {
  lang: string;
  stages: TransitStage[];
  firstMode: string;
  countries: Named[];
  lists: OfficeLists;
  billChoice?: (stage: TransitStage) => ReactNode;
  customsForm?: (stage: TransitStage) => ReactNode;
  saveOf?: (stage: TransitStage) => { saved: boolean; busy: boolean; onSave: () => void };
  /** The chosen operation cannot go direct (transit). */
  locked: boolean;
  onToggle: (on: boolean) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onChange: (index: number, patch: Partial<TransitStage>) => void;
  /** Grows when the Loading & Receiving master was changed, so the lists read it again. */
  masterVersion?: number;
  /** The goods are imported here and sent out again: ask where they come in and where they go out. */
  reExport?: boolean;
  onOpenMaster?: (index: number, tab: "countries" | "locations", field?: "entry" | "exit") => void;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const on = stages.length > 0;
  const seg = (active: boolean) => `flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${active ? "bg-amber-500 text-white shadow-xs" : "text-slate-600 hover:text-slate-900 dark:text-slate-300"}`;
  return (
    <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3.5" data-testid="transit-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-xl bg-amber-100 dark:bg-amber-950/70 flex items-center justify-center text-amber-600 shrink-0">
            <ArrowRightLeft className="h-4 w-4" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{reExport ? tt("reexport_card_title", "Import & Re-export Country") : tt("transit_card_title", "Transit")}</span>
            <p className="text-[11px] text-slate-400">{reExport ? tt("reexport_card_sub", "Where the goods come in, and where they go out again") : tt("transit_card_sub", "Countries the goods pass through on the way")}</p>
          </div>
        </div>
        {!locked && <div className="inline-flex w-36 rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
          <button type="button" className={seg(on)} aria-pressed={on} onClick={() => onToggle(true)}>{tt("yes", "Yes")}</button>
          <button type="button" className={`${seg(!on)}`} aria-pressed={!on} onClick={() => onToggle(false)}>{tt("no", "No")}</button>
        </div>}
      </div>

      {stages.map((s, i) => {
        const arrive = i === 0 ? firstMode : stages[i - 1].onwardMode || "by_road";
        const leave = s.onwardMode || "by_road";
        return (
          <div key={s.id} className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/30 dark:bg-amber-950/10 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-amber-500 text-white text-[11px] font-black">{i + 1}</span>
                {s.countryName || tt("transit_country_n", "Transit country")}
              </span>
              {!(locked && stages.length === 1) && (
                <button type="button" onClick={() => onRemove(i)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40">
                  <Trash2 className="h-3 w-3" />{tt("remove", "Remove")}
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SearchSelect label={`${tt("country_lbl", "Country")} *`} value={s.countryId} placeholder={tt("select_country", "Select country...")}
                options={countries.map((x) => ({ value: x.id, label: x.name }))}
                onValueChange={(id) => onChange(i, { countryId: id, entryPoint: "", entryPointId: "", exitPoint: "", exitPointId: "" })}
                createButtonPlacement="inside" createLabel={tt("add_country_master", "+ New Country")}
                onCreateNew={onOpenMaster ? () => onOpenMaster(i, "countries") : undefined} />
              <div>
                <label className={LABEL}>{tt("operation_lbl", "Operation")} *</label>
                <select aria-label="Work in this country" value={s.operation} onChange={(e) => onChange(i, { operation: e.target.value as TransitStage["operation"] })} className={FIELD}>
                  <option value="transit">{tt("opt_transit", "Transit")}</option>
                  <option value="import">{tt("opt_import", "Import")}</option>
                  <option value="re_export">{tt("opt_re_export", "Re-export")}</option>
                </select>
              </div>
              <LocationPicker countryId={s.countryId} transportMode={arrive as never} value={s.entryPointId} valueName={s.entryPoint}
                refreshKey={masterVersion} onAddNew={onOpenMaster ? () => onOpenMaster(i, "locations", "entry") : undefined}
                label={`${reExport ? `${tt("import_at", "Import at")}: ` : ""}${arrive === "by_sea" ? tt("entry_port", "Entry Port") : tt("entry_border_port_lbl", "Entry Border / Point")} *`}
                onChange={(id, name) => onChange(i, { entryPointId: id, entryPoint: name, entryPointType: arrive === "by_sea" ? "port" : "border" })} />
              <div>
                <label className={LABEL}>{tt("arrival_date", "Arrival Date")}</label>
                <input aria-label="Arrival date" type="date" value={s.arrivalDate || ""} onChange={(e) => onChange(i, { arrivalDate: e.target.value })} className={FIELD} />
              </div>
              <div>
                <label className={LABEL}>{tt("onward_mode", "Onward Transport Mode")} *</label>
                <select aria-label="Onward mode" value={leave} onChange={(e) => onChange(i, { onwardMode: e.target.value as TransitStage["onwardMode"], exitPoint: "", exitPointId: "" })} className={FIELD}>
                  <option value="by_road">{tt("opt_road_full", "By Road")}</option>
                  <option value="by_sea">{tt("opt_sea_full", "By Sea")}</option>
                  <option value="by_air">{tt("opt_air_full", "By Air")}</option>
                  <option value="by_rail">{tt("opt_rail_full", "By Rail")}</option>
                </select>
              </div>
              <LocationPicker countryId={s.countryId} transportMode={leave as never} value={s.exitPointId} valueName={s.exitPoint}
                refreshKey={masterVersion} onAddNew={onOpenMaster ? () => onOpenMaster(i, "locations", "exit") : undefined}
                label={`${reExport ? `${tt("reexport_from", "Re-export from")}: ` : ""}${leave === "by_sea" ? tt("exit_port", "Exit Port") : tt("exit_border_port_lbl", "Exit Border / Point")} *`}
                onChange={(id, name) => onChange(i, { exitPointId: id, exitPoint: name, exitPointType: leave === "by_sea" ? "port" : "border" })} />
              <CustomerOrderOfficeFields lang={lang} routeCountryId={s.countryId} lists={lists} save={saveOf?.(s)} customsForm={customsForm?.(s)}
                office={{ external: s.handledBy === "external_agent", branchId: s.branchId, userId: s.userId || "", accountId: s.agentAccountId || "" }}
                onChange={(o) => onChange(i, { handledBy: o.external ? "external_agent" : "our_branch", branchId: o.branchId, branchName: o.branchName, userId: o.userId, userName: o.userName, agentAccountId: o.accountId, agentAccountName: o.accountName, agentAccountCode: o.accountCode })}>{billChoice?.(s)}</CustomerOrderOfficeFields>
            </div>
          </div>
        );
      })}

      {on && (
        <button type="button" onClick={onAdd} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-300 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300">
          <Plus className="h-4 w-4" />{tt("add_transit_country", "Add another country")}
        </button>
      )}
    </div>
  );
}
