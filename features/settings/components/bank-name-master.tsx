"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { listTransferModes, type TransferMode } from "@/features/settings/transfer-mode-api";
import { cn } from "@/lib/utils";

type BankName = { id: string; countryId: string; name: string; isActive: boolean };
type Country = { id: string; name: string };

const FIELD = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900";
const unwrap = (body: any) => body?.data ?? body;

/** Country-wise Bank Name master (Settings) with a live preview of the payment-entry bank fields. */
export function BankNameMaster() {
  const lang = useActiveLanguage();
  const s = useErpScreen("bn", lang);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countryId, setCountryId] = useState("");
  const [banks, setBanks] = useState<BankName[]>([]);
  const [modes, setModes] = useState<TransferMode[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // preview of the payment entry fields
  const [pickBank, setPickBank] = useState("");
  const [pickMode, setPickMode] = useState("");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slip, setSlip] = useState("");

  useEffect(() => {
    fetch("/api/erp/locations/countries?all=true&limit=500", { credentials: "include" }).then((r) => r.json()).then((body) => {
      const raw = unwrap(body);
      const list: any[] = Array.isArray(raw) ? raw : raw?.countries ?? raw?.items ?? [];
      const mapped = list.map((c) => ({ id: String(c.id), name: String(c.name ?? c.country_name ?? c.countryName ?? c.id) })).filter((c) => c.id);
      setCountries(mapped);
      setCountryId((now) => now || mapped[0]?.id || "");
    }).catch(() => {});
    listTransferModes().then((list) => setModes(list.filter((m) => m?.name))).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    if (!countryId) return;
    const res = await fetch(`/api/erp/master-data/bank-names?countryId=${countryId}&all=1`, { credentials: "include" });
    const body = unwrap(await res.json().catch(() => null));
    setBanks(Array.isArray(body?.banks) ? body.banks : []);
  }, [countryId]);
  useEffect(() => { void load(); setPickBank(""); }, [load]);

  async function add(raw: string) {
    const value = raw.trim();
    if (!value || !countryId) { setMessage(s.t("name_needed", "Write the bank name first.")); return null; }
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/erp/master-data/bank-names", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ countryId, name: value }) });
      const body = unwrap(await res.json().catch(() => null));
      if (!res.ok || !body?.bank) { setMessage(s.t("failed", "Could not save the bank name.")); return null; }
      await load();
      setMessage(s.t("saved", "Saved."));
      return body.bank as BankName;
    } finally { setBusy(false); }
  }

  async function toggle(bank: BankName) {
    await fetch("/api/erp/master-data/bank-names", { method: "PATCH", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: bank.id, isActive: !bank.isActive }) });
    await load();
  }

  const active = useMemo(() => banks.filter((b) => b.isActive), [banks]);
  const mode = modes.find((m) => m.name === pickMode);

  return (
    <div dir={s.dir} className="space-y-4">
      <h1 className="text-xl font-semibold">{s.t("title", "Country-wise Bank Name Master")}</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">{s.t("hint", "Bank names only (no account numbers). Payment forms list the banks of their own country and can add a new name from the dropdown.")}</p>

      <section className="space-y-3 rounded-xl border bg-white p-4 dark:bg-slate-900">
        <label className="block text-sm font-medium">{s.t("country", "Country")}
          <select className={cn(FIELD, "mt-1")} value={countryId} onChange={(e) => setCountryId(e.target.value)}>
            {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <input className={FIELD} value={name} placeholder={s.t("bank_name", "Bank name")} onChange={(e) => setName(e.target.value)} dir="auto" />
          <button type="button" disabled={busy} onClick={async () => { if (await add(name)) setName(""); }} className="inline-flex h-10 items-center gap-1 rounded-lg bg-slate-900 px-4 text-sm text-white dark:bg-slate-100 dark:text-slate-900">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{s.t("add", "Add")}
          </button>
        </div>
        {message && <p className="text-sm" aria-live="polite">{message}</p>}
        <ul className="divide-y rounded-lg border">
          {banks.length === 0 && <li className="p-3 text-sm text-slate-500">{s.t("empty", "No bank names for this country yet.")}</li>}
          {banks.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 p-3 text-sm">
              <span className={cn(!b.isActive && "text-slate-400 line-through")} dir="auto">{b.name}</span>
              <button type="button" onClick={() => toggle(b)} className="rounded border px-2 py-1 text-xs">{b.isActive ? s.t("switch_off", "Switch off") : s.t("switch_on", "Switch on")}</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border border-dashed bg-white p-4 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">{s.t("demo", "Preview: payment entry (Bank)")}</h2>
        <label className="block text-sm">{s.t("bank_name", "Bank name")}
          <select className={cn(FIELD, "mt-1")} value={pickBank} onChange={async (e) => {
            if (e.target.value !== "__new") { setPickBank(e.target.value); return; }
            const typed = window.prompt(s.t("new_bank_prompt", "New bank name")) ?? "";
            const made = typed.trim() ? await add(typed) : null;
            setPickBank(made?.id ?? "");
          }}>
            <option value="">{s.t("choose", "Choose")}</option>
            {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="__new">＋ {s.t("new_bank", "New bank name")}</option>
          </select>
        </label>
        <label className="block text-sm">{s.t("transfer_type", "Transfer type")}
          <select className={cn(FIELD, "mt-1")} value={pickMode} onChange={(e) => setPickMode(e.target.value)}>
            <option value="">{s.t("choose", "Choose")}</option>
            {modes.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
        </label>
        {mode && (
          <>
            <label className="block text-sm">{mode.reference_label || s.t("number", "Number")} *
              <input className={cn(FIELD, "mt-1")} value={number} placeholder={mode.reference_placeholder} onChange={(e) => setNumber(e.target.value)} dir="auto" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">{s.t("date", "Payment date")} *
                <input type="date" className={cn(FIELD, "mt-1")} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="block text-sm">{s.t("slip", "Slip")}
                <input type="file" className={cn(FIELD, "mt-1 pt-2")} onChange={(e) => setSlip(e.target.files?.[0]?.name ?? "")} aria-label={slip || s.t("slip", "Slip")} />
              </label>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
