"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LoadingParties } from "@/lib/sales/loading-workflow";
import type { LoadingText } from "./sales-loading-entry";

const fields = [
  ["notifyParty", "plrf.notify_party", "Notify Party"],
  ["consignee", "plrf.importer", "Importer / Consignee"],
  ["shipper", "plrf.exporter", "Exporter / Shipper"],
] as const;

export function SalesLoadingParties({ value, tt, onChange }: {
  value: Partial<LoadingParties>;
  tt: LoadingText;
  onChange?: (value: LoadingParties) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return <section className="space-y-2">
    {onChange && <Button type="button" variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Plus aria-hidden="true" className="me-1 h-4 w-4"/>{tt("plrf.tab_parties", "Parties")}
    </Button>}
    {expanded && onChange ? <div className="grid gap-2 sm:grid-cols-3">
      {fields.map(([key, token, label]) => <label className="grid gap-1 text-xs" key={key}>
        {tt(token, label)}
        <Input value={value[key] ?? ""} maxLength={240}
          onChange={e => onChange({ notifyParty: "", consignee: "", shipper: "", ...value, [key]: e.target.value })}/>
      </label>)}
    </div> : fields.some(([key]) => Boolean(value[key])) && <dl className="grid gap-2 text-xs sm:grid-cols-3">
      {fields.map(([key, token, label]) => <div key={key}><dt>{tt(token, label)}</dt><dd className="font-semibold">{value[key] || "–"}</dd></div>)}
    </dl>}
  </section>;
}
