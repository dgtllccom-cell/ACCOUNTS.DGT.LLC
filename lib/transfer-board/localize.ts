import type { SupportedLanguage } from "@/lib/i18n/languages";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { BoardRow } from "./model";

/** Country / branch / user names in the viewer's language (business codes and amounts stay as stored). */
export async function localizeNames(rows: BoardRow[], lang: SupportedLanguage) {
  if (lang === "en" || !rows.length) return rows;
  const uniq = (pick: (r: BoardRow) => [string, string]) => [...new Map(rows.map(pick).filter(([id]) => id).map(([id, name]) => [id, { id, name }])).values()];
  const [countries, branches, users] = await Promise.all([
    localizeRecordNames(uniq((r) => [r.countryId, r.countryName]), "countries", "name", lang),
    localizeRecordNames(uniq((r) => [r.branchId, r.branchName]), "city_branches", "name", lang),
    localizeRecordNames(uniq((r) => [r.userId, r.userName]).map((x) => ({ id: x.id, full_name: x.name })), "profiles", "full_name", lang),
  ]);
  const map = (list: { id: string; name: string }[]) => new Map(list.map((x) => [x.id, x.name]));
  const [c, b, u] = [map(countries), map(branches), new Map(users.map((x) => [x.id, x.full_name]))];
  return rows.map((r) => ({ ...r, countryName: c.get(r.countryId) || r.countryName, branchName: b.get(r.branchId) || r.branchName, userName: u.get(r.userId) || r.userName }));
}
