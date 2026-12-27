"use client";

import { useState, type ReactNode } from "react";
import { Building2, CheckCircle2, Save, Users } from "lucide-react";
import { SearchSelect } from "@/components/ui/search-select";
import { t } from "@/lib/i18n/ui";

export type OfficeLists = {
  countries: Array<{ id: string; name: string }>;
  countryBranches: Array<{ id: string; name: string; countryId?: string | null }>;
  cityBranches: Array<{ id: string; name: string; countryBranchId?: string | null }>;
  users: Array<{ id: string; name: string; login?: string | null; countryBranchId?: string | null; cityBranchId?: string | null }>;
  /** the ERP's own account master */
  accounts: Array<{ id: string; name: string; code?: string | null; currency?: string | null; category?: string | null; current_balance?: number | string | null }>;
};
export type Office = { external: boolean; branchId: string; userId: string; accountId: string };
export type OfficeChoice = Office & { branchName: string; userName: string; accountName: string; accountCode: string };

/** Who does the customs work at one place: our own office (country, branch, user) or another office (its ERP account). Fills cells of a two-column grid. */
export function CustomerOrderOfficeFields({ lang, office, routeCountryId, lists, onChange, save, customsForm, children }: { lang: string; office: Office; routeCountryId: string; lists: OfficeLists; onChange: (next: OfficeChoice) => void; /** saves this choice: the bill is made and our user gets the work */ save?: { saved: boolean; busy: boolean; onSave: () => void }; /** the form of the Clearing Agent this work goes to */ customsForm?: ReactNode; /** last cell: the bill question */ children?: ReactNode }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const mainOf = (id: string) => lists.countryBranches.find((b) => b.id === id);
  const branches = [
    ...lists.countryBranches.map((b) => ({ id: b.id, name: b.name, countryId: b.countryId || "" })),
    ...lists.cityBranches.map((b) => ({ id: b.id, name: b.name, countryId: mainOf(b.countryBranchId || "")?.countryId || "" }))
  ];
  const [picked, setPicked] = useState("");
  const branch = branches.find((b) => b.id === office.branchId);
  const withBranch = lists.countries.filter((c) => branches.some((b) => b.countryId === c.id));
  // our office may do the work from another country, when we have none where the goods pass
  const countryId = picked || branch?.countryId || (withBranch.some((c) => c.id === routeCountryId) ? routeCountryId : "");
  const shown = branches.filter((b) => b.countryId === countryId);
  const usersOf = (id: string) => lists.users.filter((u) => u.cityBranchId === id || (!u.cityBranchId && u.countryBranchId === id));
  const users = usersOf(office.branchId);

  const give = (patch: Partial<Office>) => {
    const next = { ...office, ...patch };
    const acc = lists.accounts.find((a) => a.id === next.accountId);
    onChange({ ...next, branchName: branches.find((b) => b.id === next.branchId)?.name || "", userName: lists.users.find((u) => u.id === next.userId)?.name || "", accountName: acc?.name || "", accountCode: acc?.code || "" });
  };
  const chooseBranch = (branchId: string) => { const only = usersOf(branchId); give({ branchId, userId: only.length === 1 ? only[0].id : "" }); };
  const seg = (on: boolean) => `flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold ${on ? "bg-blue-600 text-white" : "text-slate-600 dark:text-slate-300"}`;
  return (
    <>
      <div>
        <span className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">{tt("work_done_by", "Work Done By")} *</span>
        <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button type="button" aria-pressed={!office.external} onClick={() => give({ external: false })} className={seg(!office.external)}><Building2 className="h-3.5 w-3.5" />{tt("our_office", "Our Office")}</button>
          <button type="button" aria-pressed={office.external} onClick={() => give({ external: true })} className={seg(office.external)}><Users className="h-3.5 w-3.5" />{tt("other_office", "Other Office")}</button>
        </div>
      </div>
      {office.external ? (
        <>
          <SearchSelect label={`${tt("other_office_account", "Other Office Account")} *`} value={office.accountId} placeholder={tt("select_erp_account", "Account no. or name...")}
            options={lists.accounts.map((a) => ({ value: a.id, label: a.name, code: a.code || undefined }))} onValueChange={(accountId) => give({ accountId })} />
        </>
      ) : (
        <>
          <SearchSelect label={`${tt("branch_country", "Branch Country")} *`} value={countryId} placeholder={tt("choose_country", "Choose country...")}
            options={withBranch.map((c) => ({ value: c.id, label: c.name }))} onValueChange={(id) => { setPicked(id); if (branch?.countryId !== id) give({ branchId: "", userId: "" }); }} />
          <SearchSelect label={`${tt("select_our_branch", "Select Our Branch")} *`} value={office.branchId} placeholder={countryId ? tt("choose_branch", "Choose branch...") : tt("choose_country_first", "Choose the country first")}
            options={shown.map((b) => ({ value: b.id, label: b.name }))} onValueChange={chooseBranch} />
          <SearchSelect label={`${tt("branch_user_label", "Branch User")} *`} value={office.userId} placeholder={!office.branchId ? tt("choose_branch_first", "Choose the branch first") : users.length ? tt("choose_user", "Choose user...") : tt("no_user_in_branch", "No user in this branch")}
            options={users.map((u) => ({ value: u.id, label: u.name, description: u.login || undefined }))} onValueChange={(userId) => give({ userId })} />
        </>
      )}
      {customsForm}
      {children}
      {save && (() => { const ready = office.external ? Boolean(office.accountId) : Boolean(office.branchId && office.userId); return (
        <button type="button" disabled={!ready || save.busy || save.saved} onClick={save.onSave} data-testid="save-office" className={`inline-flex h-10 items-center justify-center gap-1.5 self-end rounded-xl px-4 text-xs font-bold ${save.saved ? "border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300" : "bg-blue-700 text-white hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800"}`}>
          {save.saved ? <><CheckCircle2 className="h-4 w-4" />{tt("saved_word", "Saved")}</> : <><Save className="h-4 w-4" />{office.external ? tt("save_make_bill", "Save") : tt("save_send_work", "Save and send work")}</>}
        </button>); })()}
    </>
  );
}
