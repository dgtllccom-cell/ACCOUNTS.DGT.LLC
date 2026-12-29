import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError } from "@/lib/api/response";
import { getCurrentErpSession } from "@/lib/auth/session";
import { translateErp } from "@/lib/i18n/erp-translator";

export const dynamic = "force-dynamic";

const TARGETS = ["ur", "ar", "fa", "ps"] as const;
const schema = z.object({ texts: z.array(z.string().min(1).max(2000)).min(1).max(400) });

/**
 * Print / invoice data translation. For every English data text (goods, units, packing, ports, addresses…)
 * returns its ur/ar/fa/ps rendering from the ERP's OWN dictionary (erp_translation_memory + glossary).
 * No external translator is used. A rendering that is not trusted (identity / low confidence) is left out,
 * so the document keeps the original word instead of a made-up one.
 */
export async function POST(request: NextRequest) {
  const session = await getCurrentErpSession();
  if (!session) return apiError("UNAUTHORIZED", "Authentication is required", 401);
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return apiError("VALIDATION", "Invalid request", 400, parsed.error.flatten());
    const unique = Array.from(new Set(parsed.data.texts.map((s) => s.trim()).filter(Boolean)));
    const map: Record<string, Partial<Record<(typeof TARGETS)[number], string>>> = {};
    await Promise.all(
      unique.map(async (text) => {
        const row: Partial<Record<(typeof TARGETS)[number], string>> = {};
        for (const lng of TARGETS) {
          const r = await translateErp(text, "en", { targetLang: lng, allowExternal: false, allowAI: false, learn: true });
          if (r.engine !== "identity" && r.confidence >= 0.6 && r.text.trim()) row[lng] = r.text;
        }
        if (Object.keys(row).length) map[text] = row;
      }),
    );
    return apiOk({ map });
  } catch (error) {
    console.error("[i18n/translate-batch]", error instanceof Error ? error.message : error);
    return apiError("TRANSLATE_ERROR", "Translation is temporarily unavailable.", 503);
  }
}
