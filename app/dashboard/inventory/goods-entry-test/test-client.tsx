"use client";

import React, { useEffect, useMemo, useState } from "react";
import { GoodsEntryCard, type GoodsEntryValue } from "@/features/inventory/components/GoodsEntryCard";
import { listCountries } from "@/features/locations/location-api";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { Coins, Globe2, Package, UserRound } from "lucide-react";
import { DemoBigFigure, DemoCard, DemoCards, DemoTopBar, DEMO_CARD_COLORS } from "@/components/design/demo-kit";

const DEFAULT: GoodsEntryValue = {
  countryId: "",
  goodsId: "",
  goodsName: "",
  productCode: "",
  hsCode: "",
  size: "",
  brand: "",
  originCountryId: "",
  imageUrl: "",
  unitType: "",

  qtyNo: 200,
  perQtyWeightKgs: 50,
  emptyQtyWeightKgs: 2.5,
  divideType: "KG",
  divideValue: 1,
  pricePerDivide: 0,
  currencyCode: "USD",
  exchangeRate: 1
};

export default function GoodsEntryTestClient({ session }: { session: any }) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, ("goodstest." + key) as never, fallback);
  const [countries, setCountries] = useState<Array<{ id: string; name: string; currency_code: string }>>([]);
  const [value, setValue] = useState<GoodsEntryValue>({ ...DEFAULT });

  useEffect(() => {
    listCountries()
      .then((res) => setCountries(res))
      .catch(() => null);
  }, []);

  useEffect(() => {
    // Prefer auto country scope when available.
    const scoped = session?.countryIds?.[0];
    if (scoped && !value.countryId) setValue((v) => ({ ...v, countryId: scoped }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.countryIds?.[0]]);

  const country = useMemo(() => countries.find((c) => c.id === value.countryId) ?? null, [countries, value.countryId]);

  return (
    <div className="space-y-3">
      <DemoTopBar icon={<Package />} title={tt("title", "Goods Entry Test")} />
      <DemoCards>
        <DemoCard color={DEMO_CARD_COLORS[0]} icon={<Globe2 />} title={tt("country", "Country")}>
          <select
            value={value.countryId}
            onChange={(e) => setValue((v) => ({ ...v, countryId: e.target.value, goodsId: "" }))}
            aria-label={tt("country", "Country")}
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none"
          >
            <option value="">{tt("select_country", "Select country")}</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </DemoCard>
        <DemoCard color={DEMO_CARD_COLORS[1]} icon={<Coins />} title={tt("local_currency", "Local Currency")}>
          <DemoBigFigure value={country?.currency_code ?? "—"} />
        </DemoCard>
        <DemoCard color={DEMO_CARD_COLORS[2]} icon={<UserRound />} title={tt("session", "Session")}>
          <b className="block break-all text-sm font-bold text-slate-900 dark:text-slate-100">{session?.email ?? "-"}</b>
        </DemoCard>
      </DemoCards>

      <GoodsEntryCard value={value} onChange={setValue} />
    </div>
  );
}
