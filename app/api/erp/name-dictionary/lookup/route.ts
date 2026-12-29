import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { lookupNameInDictionary } from "@/lib/services/name-dictionary-service";
import { NAME_LANGS, type NameLang } from "@/lib/name-dictionary/normalize";

/** GET /api/erp/name-dictionary/lookup?q=<typed name>&lang=<field language, optional>&screen=<ERP language>
 *  Read-only: searches the central name dictionary and returns matches / composed five-language forms. */
export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const sp = request.nextUrl.searchParams;
    const q = (sp.get("q") || "").slice(0, 200);
    const langParam = sp.get("lang");
    const lang = (NAME_LANGS as readonly string[]).includes(langParam || "") ? (langParam as NameLang) : null;
    const result = await lookupNameInDictionary(q, lang, sp.get("screen"));
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
