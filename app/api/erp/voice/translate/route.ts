import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { supportedLanguages, type SupportedLanguage } from "@/lib/i18n/languages";
import { isMachineTranslationConfigured, translateViaMachineTranslation } from "@/lib/i18n/machine-translation-client";

/**
 * Voice dictation → write in another language (owner 27-Dec-2026): the user speaks in one of the five
 * languages and the remarks / details field gets the text in the language they choose. Text only:
 * nothing is saved here; the caller puts the result into the field for the user to review.
 */
export async function POST(request: NextRequest) {
  await requireErpSession();
  const body = await request.json().catch(() => ({}));
  const text = String(body?.text ?? "").slice(0, 4000);
  const source = String(body?.source ?? "") as SupportedLanguage;
  const target = String(body?.target ?? "") as SupportedLanguage;
  const langs: string[] = supportedLanguages.map((l) => l.code);
  if (!text.trim() || !langs.includes(source) || !langs.includes(target)) {
    return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
  }
  if (source === target) return NextResponse.json({ ok: true, text });
  if (!isMachineTranslationConfigured()) return NextResponse.json({ ok: false, reason: "not_configured" });
  const out = await translateViaMachineTranslation(text, source, target);
  if (!out) return NextResponse.json({ ok: false, reason: "failed" });
  return NextResponse.json({ ok: true, text: out });
}
