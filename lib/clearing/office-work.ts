/** Customs work of a customer order done by one of our own offices: which place, which branch and which user has it. */
import type { OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { t } from "@/lib/i18n/ui";

type Rec = Record<string, any>;
export type OfficeTask = { id?: string; userId: string; userName: string; branchName: string; status: "sent" | "completed" };
export type OfficeWork = { key: string; work: OrderExpenseBill["work"]; place: string; branchId: string; branchName: string; userId: string; userName: string };

/** Every customs place of the order with the office chosen for it, in travel order. */
export function officePlaces(o: Rec) {
  const side = (s: "loading" | "receiving", work: OrderExpenseBill["work"]) => ({
    key: s as string, work, place: o[`${s}_country_name`] || "", needed: o[`${s}_customs_required`] !== false, external: o[`${s}_customs_handled_by`] === "external_agent",
    accountId: o[`${s}_customs_agent_account_id`] || "", accountName: o[`${s}_customs_agent_account_name`] || "", branchId: o[`${s}_customs_branch_id`] || "", branchName: o[`${s}_customs_branch_name`] || "", userId: o[`${s}_customs_user_id`] || "", userName: o[`${s}_customs_user_name`] || ""
  });
  return [
    side("loading", "loading"),
    ...((Array.isArray(o.intermediate_stages) ? o.intermediate_stages : []) as Rec[]).map((st) => ({
      key: `stage-${st.id}`, work: (st.operation === "re_export" ? "re_export" : st.operation === "import" ? "import" : "transit") as OrderExpenseBill["work"], place: st.countryName || "", needed: true, external: st.handledBy === "external_agent",
      accountId: st.agentAccountId || "", accountName: st.agentAccountName || "", branchId: st.branchId || "", branchName: st.branchName || "", userId: st.userId || "", userName: st.userName || ""
    })),
    side("receiving", "receiving")
  ];
}

/** Changes when another office, branch or user is chosen: a saved choice is one whose mark is still the same. */
export const officeChoiceMark = (p: { external: boolean; accountId: string; branchId: string; userId: string }) => (p.external ? `a:${p.accountId}` : `b:${p.branchId}:${p.userId}`);
export const officeChosen = (p: { external: boolean; accountId: string; branchId: string; userId: string }) => (p.external ? Boolean(p.accountId) : Boolean(p.branchId && p.userId));

export const ownOfficeWork = (o: Rec): OfficeWork[] => officePlaces(o).filter((p) => p.needed && !p.external && p.branchId && p.userId);

/** What is still to be chosen: the other office's account, or our branch and its user. Nothing crosses a border inside one country. */
export function missingOffices(lang: string, o: Rec): string[] {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  if (!(o.intermediate_stages || []).length && o.loading_country_id && o.loading_country_id === o.receiving_country_id) return [];
  return officePlaces(o).filter((p) => p.needed && p.place).flatMap((p) => {
    const what = p.external ? (p.accountId ? "" : tt("other_office_account", "Other Office Account")) : !p.branchId ? tt("our_branch_word", "our branch") : !p.userId ? tt("branch_user", "branch user") : "";
    return what ? [`${tt("customs_work_in", "Customs work in {place}").replace("{place}", p.place)}: ${what}`] : [];
  });
}
