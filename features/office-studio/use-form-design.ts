"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, apiPut } from "@/lib/api/client";
import { ALL_FORMS, DEFAULT_FORM_DESIGN, cleanFormDesigns, findFormDesign, type FormDesign, type FormDesigns } from "@/lib/print-templates/form-design";

const DEVICE_KEY = "erp-form-designs";
const readDevice = (): FormDesigns => { try { return cleanFormDesigns(JSON.parse(localStorage.getItem(DEVICE_KEY) ?? "null")); } catch { return {}; } };

/** Keeps a design for one form on this device (Print Templates → Save as default for an ERP document). */
export function keepFormDesignOnDevice(key: string, design: FormDesign): void {
  localStorage.setItem(DEVICE_KEY, JSON.stringify({ ...readDevice(), [key]: design }));
}

/** The design a form has now: this device, then everyone's, then the one for all forms. */
const pick = (device: FormDesigns, shared: FormDesigns, key: string) => findFormDesign(device, key) ?? findFormDesign(shared, key) ?? shared[ALL_FORMS] ?? DEFAULT_FORM_DESIGN;

export async function currentFormDesign(key: string): Promise<FormDesign> {
  const shared = await apiFetch<{ designs: unknown }>("/api/erp/settings/print-designs").then((r) => cleanFormDesigns(r?.designs)).catch(() => ({}));
  return pick(readDevice(), shared, key);
}

/**
 * The print design of one form. Order: kept on this device, set for everyone, set for all forms, the form's own look.
 * `design` is what is on screen now; it is only kept after `keep` or `share`.
 */
export function useFormDesign(formKey: string, isOpen: boolean) {
  const [device, setDevice] = useState<FormDesigns>({});
  const [shared, setShared] = useState<FormDesigns>({});
  const [canShare, setCanShare] = useState(false);
  const [draft, setDraft] = useState<FormDesign | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(null);
    setDevice(readDevice());
    let live = true;
    apiFetch<{ designs: unknown; canShare: boolean }>("/api/erp/settings/print-designs")
      .then((r) => { if (live) { setShared(cleanFormDesigns(r?.designs)); setCanShare(r?.canShare === true); } })
      .catch(() => { /* printing goes on with what this device knows */ });
    return () => { live = false; };
  }, [isOpen, formKey]);

  const kept = useMemo(() => pick(device, shared, formKey), [device, shared, formKey]);
  const design = draft ?? kept;
  const change = useCallback((patch: Partial<FormDesign>) => setDraft((d) => ({ ...(d ?? kept), ...patch })), [kept]);

  const writeDevice = (next: FormDesigns) => { localStorage.setItem(DEVICE_KEY, JSON.stringify(next)); setDevice(next); };
  const keep = () => { writeDevice({ ...readDevice(), [formKey]: design }); setDraft(null); };
  const forget = () => { const next = readDevice(); delete next[formKey]; writeDevice(next); setDraft(null); };
  const share = async (key: string, value: FormDesign | null = design) => {
    const r = await apiPut<{ designs: unknown }>("/api/erp/settings/print-designs", { key, design: value });
    setShared(cleanFormDesigns(r.designs));
    const next = readDevice(); delete next[formKey];
    try { writeDevice(next); } catch { /* the design for everyone is already kept */ }
    setDraft(null);
  };
  return { design, change, keep, forget, share, canShare, isChanged: draft !== null, isKept: Object.hasOwn(device, formKey) };
}
