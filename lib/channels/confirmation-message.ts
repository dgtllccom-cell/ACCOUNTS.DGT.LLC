import { getRequestLanguage } from "@/lib/i18n/server";

/** The refusal text, in the reader's language. The dictionary is large, so it is only loaded when it is needed. */
export async function typeToConfirmMessage(): Promise<string> {
  const { t } = await import("@/lib/i18n/ui");
  return t(await getRequestLanguage(), "guard.type_to_confirm", "To remove it, type this exactly:");
}
