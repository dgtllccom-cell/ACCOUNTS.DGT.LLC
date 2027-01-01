"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Plus, MapPin, AlertCircle } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { Button } from "@/components/ui/button";
import { SimpleModal } from "@/components/ui/simple-modal";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";
import {
  invalidateLocationCache,
  listAreas,
  listCities,
  listCountries,
  listStates,
  listDistricts,
  type LocationArea,
  type LocationCity,
  type LocationCountry,
  type LocationState,
  type LocationDistrict
} from "@/features/locations/location-api";
import type { SupportedLanguage } from "@/lib/i18n/languages";

export type LocationHierarchyValue = {
  countryId: string;
  stateProvinceId: string;
  districtId: string;
  cityId: string;
  areaId?: string;
};

export type LocationHierarchyMeta = {
  country: LocationCountry | null;
  state: LocationState | null;
  district: LocationDistrict | null;
  city: LocationCity | null;
  area: LocationArea | null;
};

function toOptions<T extends { id: string; name: string }>(rows: T[]): SearchSelectOption[] {
  return rows.map((row) => {
    const anyRow = row as any;
    const codeStr = anyRow.code ? ` (${anyRow.code})` : "";
    const label = `${row.name}${codeStr}`;
    const keywords = [
      anyRow.code,
      anyRow.iso2,
      anyRow.iso3,
      anyRow.currency_code,
      anyRow.zip_code,
      anyRow.postal_code,
      anyRow.phone_code,
      anyRow.phone_area_code
    ]
      .filter(Boolean)
      .join(" ");
    return { value: row.id, label, keywords };
  });
}

// Labels resolve through the central five-language dictionary (lib/i18n/ui.ts → "lochier.*").
// The English strings below are only the t() fallback argument.
const locationLabelFallback: Record<string, string> = {
  country: "Country",
  state: "State / Province",
  district: "District",
  city: "City / Town",
  area: "Area / Locality / Road",
  selectCountry: "Select country",
  selectState: "Select state",
  selectCountryFirst: "Select country first",
  selectStateFirst: "Select state first",
  selectCity: "Select city",
  selectArea: "Select area / locality",
  newCountry: "New Country",
  newState: "New State",
  newCity: "New City",
  newArea: "New Area",
  manageLocations: "Manage Locations",
  selectCityFirst: "Select city first",
  loadingStates: "Loading states...",
  loadingDistricts: "Loading districts...",
  loadingCities: "Loading cities...",
  loadingAreas: "Loading areas..."
};

export function LocationHierarchySelect({
  value,
  onChange,
  lang,
  showArea = false,
  showCountry = true,
  showState = true,
  showDistrict = true,
  showCity = true,
  allowManageLink = true,
  refreshFromMaster = false,
  besideCity,
  disabled = false
}: {
  value: LocationHierarchyValue;
  onChange: (next: LocationHierarchyValue, meta: LocationHierarchyMeta) => void;
  lang?: SupportedLanguage;
  showArea?: boolean;
  showCountry?: boolean;
  showState?: boolean;
  showDistrict?: boolean;
  showCity?: boolean;
  allowManageLink?: boolean;
  /** Bypass cached geography and let a form reload changes made in Location Management. */
  refreshFromMaster?: boolean;
  /** Shown next to the city, in the same row (for example the city's code). */
  besideCity?: React.ReactNode;
  disabled?: boolean;
}) {
  // useActiveLanguage() is "en" during SSR and on the first client render, then switches — reading document.documentElement.lang here
  // made the first client render differ from the server HTML for ar/fa/ps (React hydration error #418).
  const storeLang = useActiveLanguage();
  const activeLang: SupportedLanguage = lang ?? storeLang;

  const loc = (key: string) => t(activeLang, ("lochier." + key) as never, locationLabelFallback[key] ?? key);

  const [countries, setCountries] = useState<LocationCountry[]>([]);
  const [states, setStates] = useState<LocationState[]>([]);
  const [districts, setDistricts] = useState<LocationDistrict[]>([]);
  const [cities, setCities] = useState<LocationCity[]>([]);
  const [areas, setAreas] = useState<LocationArea[]>([]);

  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingAreas, setLoadingAreas] = useState(false);

  const [refreshIndex, setRefreshIndex] = useState(0);
  const [failedLevels, setFailedLevels] = useState<Record<string, boolean>>({});
  function markLookup(level: string, failed: boolean) {
    setFailedLevels((previous) => previous[level] === failed ? previous : { ...previous, [level]: failed });
  }

  const [openCreateType, setOpenCreateType] = useState<"country" | "state" | "district" | "city" | "area" | null>(null);

  const selectedCountry = useMemo(
    () =>
      countries.find(
        (c) =>
          c.id === value.countryId ||
          (Boolean(value.countryId) &&
            (c.name.toLowerCase() === value.countryId.toLowerCase() ||
              c.iso2?.toLowerCase() === value.countryId.toLowerCase()))
      ) ?? null,
    [countries, value.countryId]
  );
  const selectedState = useMemo(
    () =>
      states.find(
        (s) =>
          s.id === value.stateProvinceId ||
          (Boolean(value.stateProvinceId) && s.name.toLowerCase() === value.stateProvinceId.toLowerCase())
      ) ?? null,
    [states, value.stateProvinceId]
  );
  const selectedDistrict = useMemo(
    () =>
      districts.find(
        (d) =>
          d.id === value.districtId ||
          (Boolean(value.districtId) && d.name.toLowerCase() === value.districtId.toLowerCase())
      ) ?? null,
    [districts, value.districtId]
  );
  const selectedCity = useMemo(
    () =>
      cities.find(
        (c) =>
          c.id === value.cityId ||
          (Boolean(value.cityId) && c.name.toLowerCase() === value.cityId.toLowerCase())
      ) ?? null,
    [cities, value.cityId]
  );
  const selectedArea = useMemo(
    () =>
      value.areaId
        ? areas.find(
            (a) =>
              a.id === value.areaId ||
              (Boolean(value.areaId) && a.name.toLowerCase() === (value.areaId || "").toLowerCase())
          ) ?? null
        : null,
    [areas, value.areaId]
  );

  // 1. Fetch countries on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingCountries(true);
      try {
        const rows = await listCountries({ all: true, lang: activeLang, fresh: refreshFromMaster });
        if (!cancelled) { setCountries(rows); markLookup("country", false); }
      } catch {
        if (!cancelled) { setCountries([]); markLookup("country", true); }
      } finally {
        if (!cancelled) setLoadingCountries(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeLang, refreshFromMaster, refreshIndex]);

  // 2. States are scoped to the selected master country.
  useEffect(() => {
    let cancelled = false;
    if (!showState || !value.countryId) {
      setStates([]);
      setLoadingStates(false);
      return;
    }

    setLoadingStates(true);
    listStates({ countryId: value.countryId, lang: activeLang, fresh: refreshFromMaster })
      .then((rows) => {
        if (!cancelled) { setStates(rows); markLookup("state", false); }
      })
      .catch(() => {
        if (!cancelled) { setStates([]); markLookup("state", true); }
      })
      .finally(() => {
        if (!cancelled) setLoadingStates(false);
      });

    return () => { cancelled = true; };
  }, [value.countryId, showState, activeLang, refreshFromMaster, refreshIndex]);

  // 3. A district is optional; narrow the catalog to the state when selected.
  useEffect(() => {
    let cancelled = false;
    if (!showDistrict || (!value.countryId && !value.stateProvinceId)) {
      setDistricts([]);
      setLoadingDistricts(false);
      return;
    }

    setLoadingDistricts(true);
    listDistricts({
      countryId: value.countryId || undefined,
      stateProvinceId: value.stateProvinceId || undefined,
      lang: activeLang, fresh: refreshFromMaster
    })
      .then((rows) => {
        if (!cancelled) { setDistricts(rows); markLookup("district", false); }
      })
      .catch(() => {
        if (!cancelled) { setDistricts([]); markLookup("district", true); }
      })
      .finally(() => {
        if (!cancelled) setLoadingDistricts(false);
      });

    return () => { cancelled = true; };
  }, [value.stateProvinceId, value.countryId, showDistrict, activeLang, refreshFromMaster, refreshIndex]);

  // 4. Fast fetch cities when country, state, or district changes
  useEffect(() => {
    let cancelled = false;
    if (!showCity || !value.countryId) {
      setCities([]);
      setLoadingCities(false);
      return;
    }

    setLoadingCities(true);
    listCities({
      countryId: value.countryId,
      stateProvinceId: value.stateProvinceId || null,
      districtId: value.districtId || null,
      lang: activeLang, fresh: refreshFromMaster
    })
      .then((rows) => {
        if (!cancelled) { setCities(rows); markLookup("city", false); }
      })
      .catch(() => {
        if (!cancelled) { setCities([]); markLookup("city", true); }
      })
      .finally(() => {
        if (!cancelled) setLoadingCities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [value.countryId, value.stateProvinceId, value.districtId, showCity, activeLang, refreshFromMaster, refreshIndex]);

  // 5. Fetch areas when city changes
  useEffect(() => {
    let cancelled = false;
    if (!showArea || !value.cityId) {
      setAreas([]);
      setLoadingAreas(false);
      return;
    }

    setLoadingAreas(true);
    listAreas({ cityId: value.cityId, fresh: refreshFromMaster })
      .then((rows) => {
        if (!cancelled) { setAreas(rows); markLookup("area", false); }
      })
      .catch(() => {
        if (!cancelled) { setAreas([]); markLookup("area", true); }
      })
      .finally(() => {
        if (!cancelled) setLoadingAreas(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showArea, value.cityId, refreshFromMaster, refreshIndex]);

  const meta: LocationHierarchyMeta = {
    country: selectedCountry,
    state: selectedState,
    district: selectedDistrict,
    city: selectedCity,
    area: selectedArea
  };

  // Construct layouts based on shown columns
  const firstRowItems = [];
  if (showCountry) firstRowItems.push("country");
  if (showState) firstRowItems.push("state");
  if (showDistrict) firstRowItems.push("district");

  const secondRowItems = [];
  if (showCity) secondRowItems.push("city");
  if (showArea) secondRowItems.push("area");

  const firstRowGridClass =
    firstRowItems.length === 1
      ? "grid gap-3 grid-cols-1"
      : firstRowItems.length === 2
      ? "grid gap-3 grid-cols-1 md:grid-cols-2"
      : "grid gap-3 grid-cols-1 md:grid-cols-3";

  const secondRowGridClass =
    secondRowItems.length === 1 && !besideCity
      ? "grid gap-3 grid-cols-1"
      : "grid gap-3 grid-cols-1 md:grid-cols-2";

  return (
    <div className="space-y-3">
      {refreshFromMaster && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {(failedLevels.country || (value.countryId && ((showState && failedLevels.state) || (showDistrict && failedLevels.district) || (showCity && failedLevels.city))) || (showArea && value.cityId && failedLevels.area)) && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t(activeLang, "locmaster.err_load", "Unable to load locations")}</p>
          )}
          <Button type="button" variant="outline" size="sm" disabled={disabled || loadingCountries || loadingStates || loadingDistricts || loadingCities || loadingAreas}
            onClick={() => setRefreshIndex((index) => index + 1)}>
            {t(activeLang, "common.refresh", "Refresh")}
          </Button>
        </div>
      )}
      {firstRowItems.length > 0 ? (
        <div className={firstRowGridClass}>
          {showCountry && (
            <div className="space-y-2">
              <SearchSelect
                label={loc("country")}
                value={value.countryId}
                placeholder={loc("selectCountry")}
                disabled={disabled || loadingCountries}
                loading={loadingCountries}
                options={toOptions(countries)}
                onValueChange={(countryId) => {
                  const next: LocationHierarchyValue = { countryId, stateProvinceId: "", districtId: "", cityId: "", areaId: "" };
                  onChange(next, {
                    country: countries.find((c) => c.id === countryId) ?? null,
                    state: null,
                    district: null,
                    city: null,
                    area: null
                  });
                }}
                createLabel={loc("newCountry")}
                createButtonPlacement="footer"
                onCreateNew={async () => setOpenCreateType("country")}
              />

              {allowManageLink ? (
                <div className="flex justify-end">
                  <a
                    href="/dashboard/settings/locations"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400 py-1 px-2 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                  >
                    {loc("manageLocations")} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </div>
              ) : null}
            </div>
          )}

          {showState && (
            <SearchSelect
              label={loc("state")}
              value={value.stateProvinceId}
              placeholder={value.countryId ? loc("selectState") : loc("selectCountryFirst")}
              disabled={disabled || !value.countryId || loadingStates}
              loading={loadingStates}
              options={toOptions(states)}
              onValueChange={(stateProvinceId) => {
                const next: LocationHierarchyValue = { ...value, stateProvinceId, districtId: "", cityId: "", areaId: "" };
                onChange(next, {
                  ...meta,
                  state: states.find((s) => s.id === stateProvinceId) ?? null,
                  district: null,
                  city: null,
                  area: null
                });
              }}
              createLabel={loc("newState")}
              createButtonPlacement="footer"
              onCreateNew={async () => setOpenCreateType("state")}
            />
          )}

          {showDistrict && (
            <SearchSelect
              label={loc("district")}
              value={value.districtId}
              placeholder={value.stateProvinceId || value.countryId ? loc("district") : loc("selectCountryFirst")}
              disabled={disabled || (!value.countryId && !value.stateProvinceId) || loadingDistricts}
              loading={loadingDistricts}
              options={toOptions(districts)}
              onValueChange={(districtId) => {
                const foundDistrict = districts.find((d) => d.id === districtId);
                const nextStateId = foundDistrict?.state_province_id || value.stateProvinceId;
                const next: LocationHierarchyValue = {
                  ...value,
                  stateProvinceId: nextStateId,
                  districtId,
                  cityId: "",
                  areaId: ""
                };
                onChange(next, {
                  ...meta,
                  state: states.find((s) => s.id === nextStateId) ?? meta.state,
                  district: foundDistrict ?? null,
                  city: null,
                  area: null
                });
              }}
              createLabel={loc("district")}
              createButtonPlacement="both"
              onCreateNew={async () => setOpenCreateType("district")}
            />
          )}
        </div>
      ) : null}

      {secondRowItems.length > 0 ? (
        <div className={secondRowGridClass}>
          {showCity && (
            <SearchSelect
              label={loc("city")}
              value={value.cityId}
              placeholder={(showState && states.length > 0 && !value.stateProvinceId) ? loc("selectStateFirst") : value.countryId ? loc("selectCity") : loc("selectCountryFirst")}
              disabled={disabled || !value.countryId || (showState && states.length > 0 && !value.stateProvinceId) || loadingCities}
              loading={loadingCities}
              options={toOptions(cities)}
              onValueChange={(cityId) => {
                const foundCity = cities.find((c) => c.id === cityId);
                const nextStateId = foundCity?.state_province_id || value.stateProvinceId;
                const nextDistrictId = foundCity?.district_id || value.districtId;
                const next: LocationHierarchyValue = {
                  ...value,
                  stateProvinceId: nextStateId,
                  districtId: nextDistrictId,
                  cityId,
                  areaId: ""
                };
                onChange(next, {
                  ...meta,
                  state: states.find((s) => s.id === nextStateId) ?? meta.state,
                  district: districts.find((d) => d.id === nextDistrictId) ?? meta.district,
                  city: foundCity ?? null,
                  area: null
                });
              }}
              createLabel={loc("newCity")}
              createButtonPlacement="footer"
              onCreateNew={async () => setOpenCreateType("city")}
            />
          )}
          {besideCity}

          {showArea && (
            <div className="space-y-1.5">
              <SearchSelect
                label={loc("area")}
                value={value.areaId ?? ""}
                placeholder={value.cityId ? loc("selectArea") : loc("selectCityFirst")}
                disabled={disabled || !value.cityId || loadingAreas}
                loading={loadingAreas}
                options={toOptions(areas)}
                onValueChange={(areaId) => {
                  const next: LocationHierarchyValue = { ...value, areaId };
                  onChange(next, { ...meta, area: areas.find((a) => a.id === areaId) ?? null });
                }}
                createLabel={loc("newArea")}
                createButtonPlacement="both"
                onCreateNew={async () => setOpenCreateType("area")}
              />
            </div>
          )}
        </div>
      ) : null}

      {openCreateType ? (
        <LocationQuickCreateModal
          type={openCreateType}
          countryId={selectedCountry?.id || value.countryId}
          stateProvinceId={selectedState?.id || value.stateProvinceId}
          districtId={selectedDistrict?.id || value.districtId}
          cityId={selectedCity?.id || value.cityId}
          countryName={selectedCountry?.name}
          stateName={selectedState?.name}
          districtName={selectedDistrict?.name}
          cityName={selectedCity?.name}
          onClose={() => setOpenCreateType(null)}
          onCreated={(newId, item) => {
            if (openCreateType === "country") {
              setCountries((cur) => {
                if (cur.some((c) => c.id === item.id)) return cur;
                return [item, ...cur];
              });
              const next: LocationHierarchyValue = { countryId: newId, stateProvinceId: "", districtId: "", cityId: "", areaId: "" };
              onChange(next, {
                country: item,
                state: null,
                district: null,
                city: null,
                area: null
              });
            } else if (openCreateType === "state") {
              setStates((cur) => {
                if (cur.some((s) => s.id === item.id)) return cur;
                return [item, ...cur];
              });
              const next: LocationHierarchyValue = { ...value, stateProvinceId: newId, districtId: "", cityId: "", areaId: "" };
              onChange(next, {
                ...meta,
                state: item,
                district: null,
                city: null,
                area: null
              });
            } else if (openCreateType === "district") {
              setDistricts((cur) => {
                if (cur.some((d) => d.id === item.id)) return cur;
                return [item, ...cur];
              });
              const next: LocationHierarchyValue = { ...value, districtId: newId, cityId: "", areaId: "" };
              onChange(next, {
                ...meta,
                district: item,
                city: null,
                area: null
              });
            } else if (openCreateType === "city") {
              setCities((cur) => {
                if (cur.some((c) => c.id === item.id)) return cur;
                return [item, ...cur];
              });
              const next: LocationHierarchyValue = { ...value, cityId: newId, areaId: "" };
              onChange(next, {
                ...meta,
                city: item,
                area: null
              });
            } else if (openCreateType === "area") {
              setAreas((cur) => {
                if (cur.some((a) => a.id === item.id)) return cur;
                return [item, ...cur];
              });
              const next: LocationHierarchyValue = { ...value, areaId: newId };
              onChange(next, { ...meta, area: item });
            }
            setOpenCreateType(null);
          }}
        />
      ) : null}
    </div>
  );
}

export function LocationQuickCreateModal({
  type,
  countryId,
  stateProvinceId,
  districtId,
  cityId,
  countryName,
  stateName,
  districtName,
  cityName,
  onClose,
  onCreated,
  resolveExisting,
  confirmSaved,
  requireCountryMetadata = false,
  requireChildCode = false
}: {
  type: "country" | "state" | "district" | "city" | "area" | null;
  countryId?: string;
  stateProvinceId?: string;
  districtId?: string;
  cityId?: string;
  countryName?: string;
  stateName?: string;
  districtName?: string;
  cityName?: string;
  onClose: () => void;
  onCreated: (newId: string, item: any) => void;
  resolveExisting?: (input: { name: string; code: string }) => Promise<LocationCountry | LocationState | LocationCity | null>;
  confirmSaved?: (item: LocationCountry | LocationState | LocationCity, input: { name: string; code: string }) => Promise<LocationCountry | LocationState | LocationCity>;
  requireCountryMetadata?: boolean;
  requireChildCode?: boolean;
}) {
  const lang = useActiveLanguage();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set on the first Save click so the required-field message appears next to the button.
  const [attempted, setAttempted] = useState(false);

  // Country-specific fields
  const [iso2, setIso2] = useState("");
  const [iso3, setIso3] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");

  // State/District/City/Area-specific fields
  const [code, setCode] = useState("");
  const [zipCode, setZipCode] = useState("");

  const typeLabel =
    type === "district" ? t(lang, "lqm.type_district") :
    type === "area" ? t(lang, "lqm.type_area") :
    type === "state" ? t(lang, "lqm.type_state") :
    type === "city" ? t(lang, "lqm.type_city") :
    type === "country" ? t(lang, "lqm.type_country") : "";

  const missingParentMessage = useMemo(() => {
    if (type === "state" && !countryId) return t(lang, "lqm.missing_state");
    if (type === "district" && (!countryId || !stateProvinceId)) return t(lang, "lqm.missing_district");
    if (type === "city" && !countryId) return t(lang, "lqm.missing_city");
    if (type === "area" && (!countryId || !cityId)) return t(lang, "lqm.missing_area");
    return null;
  }, [type, countryId, stateProvinceId, cityId, lang]);

  // Required-field message shown next to the Save button (not disabled silently).
  const needsCode = type === "city" || (requireChildCode && type === "state");
  const requiredMessage = useMemo(() => {
    if (!name.trim()) {
      if (type === "area") return t(lang, "lfix.err_area_name_required", "Area name is required.");
      return t(lang, "lfix.err_name_required", "{0} name is required.").split("{0}").join(typeLabel);
    }
    if (type === "country" && !iso2.trim()) return t(lang, "lfix.err_iso2_required", "ISO2 country code is required.");
    if (needsCode && !code.trim()) return `${typeLabel} · ${t(lang, "lfix.label_code", "Code")} *`;
    return null;
  }, [type, name, iso2, code, needsCode, typeLabel, lang]);

  async function handleSave() {
    if (!type) return;
    setAttempted(true);
    setError(null);
    if (requiredMessage || missingParentMessage) return;
    setSaving(true);
    try {
      const input = { name: name.trim(), code: (type === "country" ? iso2 : code).trim() };
      if (type === "country" && requireCountryMetadata && !/^[A-Z]{2}$/.test(input.code)) {
        throw new Error(t(lang, "lfix.err_iso2_required"));
      }
      if (resolveExisting) {
        const existing = await resolveExisting(input);
        if (existing) {
          onCreated(existing.id, existing);
          return;
        }
      }
      const finish = async (item: LocationCountry | LocationState | LocationCity) => {
        invalidateLocationCache();
        const saved = confirmSaved ? await confirmSaved(item, input) : item;
        onCreated(saved.id, saved);
      };
      if (type === "country") {
        if (requireCountryMetadata && (!/^[A-Z]{3}$/.test(iso3.trim()) || !/^[A-Z]{3}$/.test(currencyCode.trim()))) {
          throw new Error(`${t(lang, "locsetup.country_iso3")} · ${t(lang, "common.currency")}`);
        }
        const res = await apiPost<{ country: LocationCountry }>("/api/erp/locations/countries", {
          name: name.trim(),
          iso2: iso2.trim(),
          ...(requireCountryMetadata ? { iso3: iso3.trim(), currencyCode: currencyCode.trim() } : {})
        });
        await finish(res.country);
      } else if (type === "state") {
        if (!countryId) {
          throw new Error("Unable to create state. The selected country could not be verified. Please re-select the country and try again.");
        }
        const res = await apiPost<{ state: LocationState }>("/api/erp/locations/states", {
          countryId,
          name: name.trim(),
          code: code.trim() || null
        });
        await finish(res.state);
      } else if (type === "district") {
        const res = await apiPost<{ district: LocationDistrict }>("/api/erp/locations/districts", {
          countryId,
          stateProvinceId,
          name: name.trim(),
          code: code.trim() || null
        });
        onCreated(res.district.id, res.district);
      } else if (type === "city") {
        const res = await apiPost<{ city: LocationCity }>("/api/erp/locations/cities", {
          countryId,
          stateProvinceId: stateProvinceId || null,
          districtId: districtId || null,
          name: name.trim(),
          code: code.trim() || null,
          zipCode: zipCode.trim() || null
        });
        await finish(res.city);
      } else if (type === "area") {
        const res = await apiPost<{ area: LocationArea }>("/api/erp/locations/areas", {
          countryId,
          stateProvinceId: stateProvinceId || null,
          districtId: districtId || null,
          cityId,
          name: name.trim(),
          code: code.trim() || null,
          postalCode: zipCode.trim() || null
        });
        onCreated(res.area.id, res.area);
      }
    } catch (err: any) {
      setError(err?.message || t(lang, "lfix.err_save_generic", "An error occurred while saving."));
    } finally {
      setSaving(false);
    }
  }

  const saveButtonLabel = useMemo(() => {
    if (saving) return t(lang, "common.saving");
    if (type === "district") return t(lang, "lqm.save_district");
    if (type === "area") return t(lang, "lqm.save_area");
    if (type === "city") return t(lang, "lqm.save_city");
    if (type === "state") return t(lang, "lqm.save_state");
    if (type === "country") return t(lang, "lqm.save_country");
    return `${t(lang, "common.save")} ${typeLabel}`;
  }, [saving, type, typeLabel, lang]);

  const title = `${t(lang, "lqm.new_word")} ${typeLabel}`;

  return (
    <SimpleModal title={title} onClose={() => { if (!saving) onClose(); }} className="max-w-md">
      {missingParentMessage ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 flex items-center gap-2 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{missingParentMessage}</span>
        </div>
      ) : null}

      {type !== "country" && !missingParentMessage && (
        <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs dark:border-blue-900/50 dark:bg-blue-950/40">
          <div className="font-bold text-blue-900 dark:text-blue-200 mb-1.5 flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            {t(lang, "lqm.parent_hierarchy")}
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-slate-700 dark:text-slate-300">
            <div><span className="font-semibold text-slate-500 dark:text-slate-400">{t(lang, "lqm.country_word")}</span> {countryName || t(lang, "lqm.selected_word")}</div>
            {type !== "state" && <div><span className="font-semibold text-slate-500 dark:text-slate-400">{t(lang, "lqm.state_province_word")}</span> {stateName || t(lang, "lqm.selected_word")}</div>}
            {type === "area" && districtName && <div><span className="font-semibold text-slate-500 dark:text-slate-400">{t(lang, "lqm.district_word")}</span> {districtName}</div>}
            {type === "area" && <div><span className="font-semibold text-slate-500 dark:text-slate-400">{t(lang, "lqm.city_town_word")}</span> {cityName || t(lang, "lqm.selected_word")}</div>}
          </div>
          <div className="mt-2 pt-1.5 border-t border-blue-200/60 dark:border-blue-900/40 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
            {t(lang, "lqm.adding_word")} <span className="underline">{typeLabel}</span> {t(lang, "lqm.under_word")} {type === "area" ? (cityName || t(lang, "lqm.selected_city")) : type === "city" ? (stateName || t(lang, "lqm.selected_state")) : type === "district" ? (stateName || t(lang, "lqm.selected_state")) : (countryName || t(lang, "lqm.selected_country"))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="location-create-name">{typeLabel} {t(lang, "lqm.name_field")}</Label>
          <Input
            id="location-create-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`${t(lang, "lqm.enter_name_ph")}`}
            aria-invalid={attempted && !name.trim() ? true : undefined}
            className={attempted && !name.trim() ? "border-rose-400 focus-visible:ring-rose-300" : undefined}
          />
        </div>

        {type === "country" && (
          <div className="space-y-2">
            <Label htmlFor="location-create-iso2">{t(lang, "lqm.iso2_label")}</Label>
            <Input
              id="location-create-iso2"
              maxLength={2}
              value={iso2}
              onChange={(e) => setIso2(e.target.value.toUpperCase())}
              placeholder={t(lang, "lqm.iso2_ph")}
            />
          </div>
        )}

        {type === "country" && requireCountryMetadata && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="location-create-iso3">{t(lang, "locsetup.country_iso3")}</Label>
              <Input id="location-create-iso3" maxLength={3} value={iso3} dir="ltr"
                onChange={(event) => setIso3(event.target.value.toUpperCase())} placeholder="IND" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="location-create-currency">{t(lang, "common.currency")}</Label>
              <Input id="location-create-currency" maxLength={3} value={currencyCode} dir="ltr"
                onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())} placeholder="INR" />
            </div>
          </div>
        )}

        {(type === "state" || type === "district" || type === "city" || type === "area") && (
          <div className="space-y-2">
            <Label htmlFor="location-create-code">{type === "area" ? t(lang, "lqm.area_code_label") : `${typeLabel} ${t(lang, "lfix.label_code", "Code")}${needsCode ? " *" : ""}`}</Label>
            <Input
              id="location-create-code"
              required={needsCode}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={type === "area" ? t(lang, "lqm.road_code_ph") : needsCode ? t(lang, type === "city" ? "loc.city_code_ph" : "loc.state_code_ph") : t(lang, "lqm.code_ph")}
            />
          </div>
        )}

        {(type === "city" || type === "area") && (
          <div className="space-y-2">
            <Label htmlFor="location-create-postal">{t(lang, "lqm.zip_label")}</Label>
            <Input
              id="location-create-postal"
              value={zipCode}
              onChange={(e) => setZipCode(e.target.value)}
              placeholder={t(lang, "lqm.zip_ph")}
            />
            {type === "area" && (
              <p className="text-[11px] text-slate-500 leading-tight">
                {t(lang, "lfix.zip_area_note", "This postal code will be linked to the new area and available for future use with this City + State.")}
              </p>
            )}
          </div>
        )}

        <div className="modal-footer flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          {/* Save errors and required-field messages sit beside the button that caused them. */}
          <div role="alert" className="min-w-0 flex-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {(attempted && requiredMessage) || error || ""}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              {t(lang, "common.cancel")}
            </Button>
            <Button
              type="button"
              className="btn-primary bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-semibold shadow-md border-0 px-5 py-2 disabled:bg-[#2563eb]/60 disabled:text-white"
              onClick={handleSave}
              disabled={saving || Boolean(missingParentMessage)}
            >
              <Plus className="h-4 w-4 mr-1 text-white" />
              {saveButtonLabel}
            </Button>
          </div>
        </div>
      </div>
    </SimpleModal>
  );
}
