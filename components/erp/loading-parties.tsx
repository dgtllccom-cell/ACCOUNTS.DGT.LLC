"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoadingParties } from "@/lib/sales/loading-workflow";
import { CompanyPicker } from "@/features/companies/components/company-picker";

const fields = [
  ["notifyParty", "plrf.notify_party", "Notify Party"],
  ["consignee", "plrf.importer", "Importer / Consignee"],
  ["shipper", "plrf.exporter", "Exporter / Shipper"],
] as const;

export function LoadingPartiesFields({ value, tt, onChange, defaultOpen = false, stacked = false }: {
  value: Partial<LoadingParties>;
  tt: (key: string, fallback: string) => string;
  onChange?: (value: LoadingParties) => void;
  defaultOpen?: boolean;
  /** One field per row, for narrow side panels. */
  stacked?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  return <section className="space-y-2">
    {onChange && <Button type="button" variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Plus aria-hidden="true" className="me-1 h-4 w-4"/>{tt("plrf.tab_parties", "Parties")}
    </Button>}
    {expanded && onChange ? <div className={stacked ? "grid gap-2" : "grid gap-2 sm:grid-cols-3"}>
      <div className={stacked ? undefined : "sm:col-span-3"}>
        <CompanyPicker label={tt("plrf.notify_party", "Notify Party")} createButtonPlacement="inside" allowEdit={false}
          value={value.notifyPartyCompanyId ?? ""} onValueChange={(notifyPartyCompanyId, company) => {
            const name = company?.legal_name || company?.name || "";
            onChange({ consignee: "", shipper: "", ...value, notifyPartyCompanyId, notifyParty: name.slice(0, 240) });
          }}/>
      </div>
      {fields.map(([key, token, label]) => <label className="grid gap-1 text-xs" key={key}>
        {tt(token, label)}
        <Input value={value[key] ?? ""} maxLength={240}
          onChange={e => onChange({ notifyParty: "", consignee: "", shipper: "", ...value, [key]: e.target.value, ...(key === "notifyParty" ? { notifyPartyCompanyId: "" } : {}) })}/>
      </label>)}
    </div> : fields.some(([key]) => Boolean(value[key])) && <dl className="grid gap-2 text-xs sm:grid-cols-3">
      {fields.map(([key, token, label]) => <div key={key}><dt>{tt(token, label)}</dt><dd className="font-semibold">{value[key] || "–"}</dd></div>)}
    </dl>}
  </section>;
}
