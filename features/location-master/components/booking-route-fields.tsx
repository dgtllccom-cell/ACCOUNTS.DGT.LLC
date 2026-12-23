"use client";

/**
 * Booking route fields — ONE shared Country → Port / Border / Airport picker over the
 * Settings "Route & Location Master" (erp_locations), used by:
 *   Purchase Booking, Sales Booking, Purchase Loading entry and Sales Loading entry.
 *
 * - Shipping mode ("By Sea" / "By Road" / "By Air" / "By Rail" …) maps to the LocationPicker
 *   leg mode, so a country shows its seaports (sea), land borders (road) or airports (air).
 * - Changing the country clears the port/border.
 * - Callers keep saving the NAME fields reports/print/transfer read, plus the master ids.
 * - Legacy records that only carry names are preselected by name match (country by name /
 *   ISO code, location by name); when nothing matches the saved name is still displayed.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { SearchSelect } from "@/components/ui/search-select";
import { t, type UiKey } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { normalizeShipType, SHIP_TYPES, type ShipType } from "@/lib/purchases/booking-steps";
import { LocationPicker, LEGACY_LOCATION_PREFIX, type LegTransportMode } from "./location-picker";
import type { LocationMasterStart } from "./location-master-view";

/** The management window is large and rarely needed: loaded only when "New" is pressed. */
const RouteMasterWindow = React.lazy(() => import("./route-master-window"));
const MAIN_PLACE = { by_sea: "seaport", by_road: "land_border", by_air: "airport", by_rail: "railway_terminal" } as const;
const MODE_LABEL: Record<ShipType, [UiKey, string]> = {
  "By Sea": ["pbk.ship_sea", "By Sea"], "By Road": ["pbk.ship_road", "By Road"], "By Train": ["pbk.ship_train", "By Train"], "By Air": ["pbk.ship_air", "By Air"]
};

export type RouteLeg = {
  countryId: string;
  countryName: string;
  locationId: string;
  locationName: string;
};

export type RouteCountry = { id: string; name: string; iso2?: string | null; iso3?: string | null };

export const EMPTY_ROUTE_LEG: RouteLeg = { countryId: "", countryName: "", locationId: "", locationName: "" };

/** "By Sea" / "By Ship" → by_sea, "By Road" / truck / local → by_road, "By Air" → by_air, rail/train → by_rail. */
export function shippingModeToLegMode(mode: string | null | undefined): LegTransportMode {
  const m = String(mode ?? "").trim().toLowerCase();
  if (/air|flight/.test(m)) return "by_air";
  if (/rail|train/.test(m)) return "by_rail";
  if (/road|truck|land|local/.test(m)) return "by_road";
  return "by_sea";
}

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Resolve a country by id first, then by (canonical or localized) name or ISO code. */
export function matchCountry(
  countries: RouteCountry[],
  ref: { id?: string | null; name?: string | null },
  localizedNames: Record<string, string> = {}
): RouteCountry | undefined {
  if (ref.id) {
    const byId = countries.find((c) => c.id === ref.id);
    if (byId) return byId;
  }
  const name = norm(ref.name);
  if (!name) return undefined;
  return countries.find(
    (c) => norm(c.name) === name || norm(localizedNames[c.id]) === name || norm(c.iso2) === name || norm(c.iso3) === name
  );
}

/** Text a route leg carries for the existing NAME readers, plus the new master ids. */
export function routeLegFrom(source: Record<string, unknown> | null | undefined, keys: {
  countryId: string; country: string[]; locationId: string; location: string[];
}): RouteLeg {
  const s = source || {};
  const first = (list: string[]) => list.map((k) => String(s[k] ?? "").trim()).find(Boolean) || "";
  return {
    countryId: String(s[keys.countryId] ?? ""),
    countryName: first(keys.country),
    locationId: String(s[keys.locationId] ?? ""),
    locationName: first(keys.location)
  };
}

type CountryLists = { canonical: RouteCountry[]; localized: Record<string, string> };
const countryCache = new Map<string, Promise<CountryLists>>();

async function fetchCountries(lang: string): Promise<CountryLists> {
  const read = async (l: string) => {
    const res = await fetch(`/api/erp/locations/countries?all=true&limit=500&lang=${l}`);
    const json = await res.json().catch(() => ({}));
    const list = json?.data?.countries || json?.countries;
    return (Array.isArray(list) ? list : []) as RouteCountry[];
  };
  // Canonical (English) names are what the booking saves and what legacy rows hold;
  // the localized list only supplies the display label.
  const [canonical, localizedList] = await Promise.all([read("en"), lang === "en" ? Promise.resolve(null) : read(lang)]);
  const localized: Record<string, string> = {};
  for (const c of localizedList || []) if (c?.id && c?.name) localized[c.id] = c.name;
  return { canonical: canonical.filter((c) => c && c.id), localized };
}

export function loadRouteCountries(lang: string): Promise<CountryLists> {
  let pending = countryCache.get(lang);
  if (!pending) {
    pending = fetchCountries(lang).catch(() => {
      countryCache.delete(lang);
      return { canonical: [], localized: {} };
    });
    countryCache.set(lang, pending);
  }
  return pending;
}

/** Test hook: drop the module-level country cache. */
export function resetRouteCountryCache() {
  countryCache.clear();
}

const LOCATION_LABELS: Record<"loading" | "receiving", Record<LegTransportMode, [UiKey, string]>> = {
  loading: {
    by_sea: ["locmaster.route_loading_port", "Loading Port"],
    by_road: ["locmaster.route_loading_border", "Loading Border"],
    by_air: ["locmaster.route_loading_airport", "Loading Airport"],
    by_rail: ["locmaster.route_loading_rail", "Loading Rail Terminal"]
  },
  receiving: {
    by_sea: ["locmaster.route_receiving_port", "Receiving Port"],
    by_road: ["locmaster.route_receiving_border", "Receiving Border"],
    by_air: ["locmaster.route_receiving_airport", "Receiving Airport"],
    by_rail: ["locmaster.route_receiving_rail", "Receiving Rail Terminal"]
  }
};
const COUNTRY_LABELS: Record<"loading" | "receiving", [UiKey, string]> = {
  loading: ["locmaster.route_loading_country", "Loading Country"],
  receiving: ["locmaster.route_receiving_country", "Receiving Country"]
};

export type BookingRouteFieldsProps = {
  side: "loading" | "receiving";
  shippingMode: string | null | undefined;
  value: RouteLeg;
  onChange: (next: RouteLeg) => void;
  /** Ask how the goods travel on this part of the way (sea / road / train / air). The port or border list follows the answer. */
  onModeChange?: (mode: ShipType) => void;
  /** the "How will it go?" field takes the whole row (default) or one column of a two-column form */
  modeSpan?: boolean;
  /** Only the port / border: the country was already asked by another field of the same stop. */
  hideCountry?: boolean;
  countryLabel?: string;
  locationLabel?: string;
  disabled?: boolean;
  /** Prefix for data-testid hooks ("<prefix>-country", "<prefix>-location"). */
  testId?: string;
  className?: string;
  /** Optional pre-loaded countries (tests / callers that already hold the list). */
  countries?: RouteCountry[];
  /** Pick the chosen country's first port / border automatically (still editable). */
  autoPickLocation?: boolean;
};

export function BookingRouteFields({
  side,
  shippingMode,
  value,
  onChange,
  onModeChange,
  modeSpan = true,
  hideCountry = false,
  countryLabel,
  locationLabel,
  disabled,
  testId,
  className,
  countries: countriesProp,
  autoPickLocation = false
}: BookingRouteFieldsProps) {
  const lang = useActiveLanguage();
  const [lists, setLists] = useState<CountryLists>({ canonical: countriesProp || [], localized: {} });
  const [loading, setLoading] = useState(!countriesProp);
  const mode = shippingModeToLegMode(shippingMode);
  const [managing, setManaging] = useState<"countries" | "locations" | null>(null);
  const [added, setAdded] = useState(0);

  useEffect(() => {
    if (countriesProp) {
      setLists({ canonical: countriesProp, localized: {} });
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadRouteCountries(lang).then((next) => {
      if (!cancelled) {
        setLists(next);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [lang, countriesProp, added]);

  const current = value || EMPTY_ROUTE_LEG;
  const matched = useMemo(
    () => matchCountry(lists.canonical, { id: current.countryId, name: current.countryName }, lists.localized),
    [lists, current.countryId, current.countryName]
  );
  const legacyCountry = !matched && current.countryName ? current.countryName : "";
  const countryValue = matched?.id || (legacyCountry ? `${LEGACY_LOCATION_PREFIX}${legacyCountry}` : "");

  // Latest value/onChange for the async legacy-resolution callbacks below.
  const latest = useRef({ current, onChange });
  latest.current = { current, onChange };
  /** The user's own choice: remembered at once, so a lookup that finishes in the same moment can never put the old place back. */
  const choose = (leg: RouteLeg) => {
    latest.current = { ...latest.current, current: leg };
    onChange(leg);
  };

  // Legacy name-only bookings: once the master list resolves the saved name, store its id
  // (the saved NAME is kept exactly as it was).
  useEffect(() => {
    if (disabled || !matched || current.countryId === matched.id) return;
    if (current.countryId && lists.canonical.some((c) => c.id === current.countryId)) return;
    if (latest.current.current.countryName !== current.countryName) return;
    latest.current.onChange({ ...latest.current.current, countryId: matched.id });
  }, [disabled, matched, current.countryId, current.countryName, lists.canonical]);

  // Switching the shipping mode (sea → road / air …) invalidates a port picked for the old mode.
  const previousMode = useRef(mode);
  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    const { current: leg, onChange: emit } = latest.current;
    if (!disabled && (leg.locationId || leg.locationName)) emit({ ...leg, locationId: "", locationName: "" });
  }, [mode, disabled]);

  const countryOptions = useMemo(() => {
    const opts = lists.canonical
      .map((c) => {
        const display = lists.localized[c.id] || c.name;
        return { value: c.id, label: `${display}${c.iso2 ? ` (${c.iso2})` : ""}`, keywords: [c.name, c.iso2, c.iso3].filter(Boolean).join(" ") };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
    if (legacyCountry) {
      opts.unshift({ value: `${LEGACY_LOCATION_PREFIX}${legacyCountry}`, label: legacyCountry, keywords: legacyCountry });
    }
    return opts;
  }, [lists, legacyCountry]);

  const [locKey, locFallback] = LOCATION_LABELS[side][mode];
  const sideCountry = COUNTRY_LABELS[side];

  return (
    <div className={className ?? "grid grid-cols-1 gap-2 sm:grid-cols-2"} data-testid={testId} data-route-mode={mode}>
      {onModeChange && (
        <label className={`${modeSpan ? "col-span-full " : ""}block min-w-0 text-xs font-semibold text-slate-700 dark:text-slate-300`}>
          {t(lang, "locmaster.leg_mode", "How will it go?")}
          <select data-testid={testId ? `${testId}-mode` : undefined} disabled={disabled} value={normalizeShipType(shippingMode)} onChange={(e) => onModeChange(e.target.value as ShipType)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] font-semibold text-slate-900 outline-none focus:border-blue-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            {SHIP_TYPES.map((item) => <option key={item} value={item}>{t(lang, MODE_LABEL[item][0], MODE_LABEL[item][1])}</option>)}
          </select>
        </label>
      )}
      {!hideCountry && <div data-testid={testId ? `${testId}-country` : undefined} className="min-w-0">
        <SearchSelect
          label={countryLabel ?? t(lang, sideCountry[0], sideCountry[1])}
          value={countryValue}
          options={countryOptions}
          loading={loading}
          disabled={disabled}
          placeholder={t(lang, "locmaster.route_select_country", "Select Country")}
          createButtonPlacement="inside"
          createLabel={t(lang, "locmaster.add_new_country", "+ Add New Country")}
          onCreateNew={() => setManaging("countries")}
          onValueChange={(val) => {
            if (val.startsWith(LEGACY_LOCATION_PREFIX)) return;
            const picked = lists.canonical.find((c) => c.id === val);
            if ((picked?.id || "") === (matched?.id || "") && val) return;
            // A new country always clears the port / border chosen for the old one.
            choose({ countryId: picked?.id || "", countryName: picked?.name || "", locationId: "", locationName: "" });
          }}
        />
      </div>}
      <div className="min-w-0">
        <LocationPicker
          testId={testId ? `${testId}-location` : undefined}
          countryId={matched?.id || ""}
          transportMode={mode}
          value={current.locationId}
          valueName={current.locationName || undefined}
          canonicalNames
          refreshKey={added}
          onAddNew={() => setManaging("locations")}
          autoPickFirst={autoPickLocation}
          disabled={disabled}
          label={locationLabel ?? t(lang, locKey, locFallback)}
          onResolveName={
            disabled
              ? undefined
              : (locationId, name) => {
                  const leg = latest.current.current;
                  // the user may have chosen another country or port since this name was looked up
                  if (leg.locationId || leg.locationName.trim() !== name || leg.countryName !== current.countryName) return;
                  latest.current.onChange({ ...leg, countryId: matched?.id || leg.countryId, locationId });
                }
          }
          onChange={(locationId, name) => {
            choose({
              ...current,
              countryId: matched?.id || current.countryId,
              locationId: locationId.startsWith("city:") ? "" : locationId,
              locationName: name
            });
          }}
        />
      </div>
      {managing && (
        <React.Suspense fallback={null}>
          <RouteMasterWindow lang={lang} onClose={() => setManaging(null)} start={{
            tab: managing, countryId: matched?.id, locationType: MAIN_PLACE[mode],
            onCountry: (country) => {
              resetRouteCountryCache();
              setAdded((n) => n + 1);
              setManaging(null);
              choose({ countryId: country.id, countryName: country.name, locationId: "", locationName: "" });
            },
            onLocation: (place) => {
              setAdded((n) => n + 1);
              setManaging(null);
              // a port of another country brings its country along, so the two can never disagree
              const owner = lists.canonical.find((c) => c.id === place.countryId);
              choose({ countryId: place.countryId, countryName: place.countryId === matched?.id ? current.countryName : owner?.name || current.countryName, locationId: place.id, locationName: place.name });
            }
          } satisfies LocationMasterStart} />
        </React.Suspense>
      )}
    </div>
  );
}
