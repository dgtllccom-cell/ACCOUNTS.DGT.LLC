import { expect, it } from "vitest";
import { translateHeader } from "@/lib/i18n/table-headers";

it.each(["ur", "ar", "fa", "ps"] as const)("the menu entry is translated in %s", (lang) => {
  expect(translateHeader(lang, "Investment Accounts")).not.toMatch(/[A-Za-z]/);
});
