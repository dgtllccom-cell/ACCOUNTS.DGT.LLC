"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { PrintCompany } from "@/lib/print-templates/types";
import type { StudioWordKey } from "@/lib/i18n/office-studio";
import { useStudioWords, type useCompany } from "../use-studio";
import s from "../office-studio.module.css";

const FIELDS: ReadonlyArray<["name" | "address" | "phone" | "email" | "website" | "taxNumber", StudioWordKey, string]> = [
  ["name", "co_name", "organization"], ["address", "co_address", "street-address"], ["phone", "co_phone", "tel"], ["email", "co_email", "email"], ["website", "co_website", "url"], ["taxNumber", "co_tax", "off"],
];

/** The picture made small enough to keep on the device, with its see-through parts. */
async function smallPicture(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    await new Promise((done, fail) => { picture.onload = done; picture.onerror = fail; picture.src = url; });
    const scale = Math.min(1, 500 / Math.max(picture.naturalWidth, picture.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

export function CompanyForm({ value, isOwn, stored, onChange }: { value: PrintCompany; isOwn: boolean; stored: boolean; onChange: ReturnType<typeof useCompany>["save"] }) {
  const { w } = useStudioWords();
  const [bad, setBad] = useState(false);
  const choose = async (field: "logoUrl" | "stampUrl", file: File | undefined) => {
    if (!file) return;
    setBad(false);
    try { onChange({ ...value, [field]: await smallPicture(file) }); } catch { setBad(true); }
  };
  return (
    <>
      <p className={s.note}>{w("company_note")}</p>
      {FIELDS.map(([field, word, auto]) => <label key={field} className={s.f}>{w(word)}<input autoComplete={auto} value={value[field] ?? ""} onChange={(e) => onChange({ ...value, [field]: e.target.value })} /></label>)}
      {([["logoUrl", "co_logo", "co_no_logo"], ["stampUrl", "co_stamp", "co_no_stamp"]] as const).map(([field, add, drop]) => (
        <div key={field} className={s.seg} style={{ alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value[field] && <img src={value[field]!} alt="" style={{ height: 48, maxWidth: 110, objectFit: "contain" }} />}
          <label className={s.b}>{w(add)}<input className={s.file} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void choose(field, e.target.files?.[0]); e.target.value = ""; }} /></label>
          {value[field] && <button type="button" className={s.ib} aria-label={w(drop)} title={w(drop)} onClick={() => onChange({ ...value, [field]: "" })}><Trash2 aria-hidden="true" /></button>}
        </div>
      ))}
      {bad && <p className={s.warn} role="alert">{w("co_bad_picture")}</p>}
      {!stored && <p className={s.warn} role="alert">{w("save_failed")}</p>}
      {isOwn && <button type="button" className={s.b} onClick={() => onChange(null)}>{w("co_clear")}</button>}
    </>
  );
}
