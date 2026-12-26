"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronRight, Send, UserCheck } from "lucide-react";
import { SearchSelect } from "@/components/ui/search-select";
import { t } from "@/lib/i18n/ui";

export type SendStage = "truck" | "goods" | "review";
export type SendTarget = { userId: string; userName: string; branchName: string; countryId: string; countryBranchId: string; cityBranchId: string; dueDate: string; note: string };
export type SentRecord = { userName: string; branchName: string; at: string };
type Branch = { id: string; name: string; code?: string | null };
type User = { id: string; name: string; login?: string | null; countryBranchId?: string | null; cityBranchId?: string | null };

/** End of a step: do the next work yourself, or send it to a user of any branch. The route and the offices are already set in the first step. */
export function CustomerOrderSendPanel({ lang, stage, countries, countryBranches, cityBranches, users, currentUserName, busy, sent, onMyself, onSend }: {
  lang: string;
  stage: SendStage;
  countries: Array<{ id: string; name: string }>;
  countryBranches: Array<Branch & { countryId?: string | null }>;
  cityBranches: Array<Branch & { countryBranchId?: string | null }>;
  users: User[];
  currentUserName?: string | null;
  busy?: boolean;
  sent?: SentRecord | null;
  onMyself: () => void;
  onSend: (target: SendTarget) => Promise<void> | void;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [who, setWho] = useState<"me" | "other">("me");
  const [branchId, setBranchId] = useState("");
  const [userId, setUserId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [again, setAgain] = useState(false);
  const [tried, setTried] = useState(false);

  const words = {
    truck: { title: tt("send_truck_title", "Who will do the truck and loading?"), me: tt("send_truck_me", "Save and continue to truck") },
    goods: { title: tt("send_goods_title", "Who will enter the goods?"), me: tt("send_goods_me", "Confirm truck and continue to goods") },
    review: { title: tt("send_review_title", "Goods entry is done. Who will check and submit?"), me: tt("send_review_me", "Complete goods and continue to review") }
  }[stage];

  const mainOf = (id: string) => countryBranches.find((b) => b.id === id);
  const cityOf = (id: string) => cityBranches.find((b) => b.id === id);
  const branches = useMemo(() => [
    ...countryBranches.map((b) => ({ value: b.id, label: b.name, description: countries.find((c) => c.id === b.countryId)?.name })),
    ...cityBranches.map((b) => ({ value: b.id, label: b.name, description: countryBranches.find((m) => m.id === b.countryBranchId)?.name }))
  ], [countryBranches, cityBranches, countries]);
  const branchOfUser = (u?: User) => u?.cityBranchId || u?.countryBranchId || "";
  // a main branch shows its city branches' users too
  const inBranch = (u: User) => !branchId || u.cityBranchId === branchId || u.countryBranchId === branchId;
  const nameOfBranch = (id: string) => branches.find((b) => b.value === id)?.label || "";
  const shown = users.filter(inBranch);
  const user = users.find((u) => u.id === userId);

  const send = () => {
    setTried(true);
    if (!user) return;
    const at = branchId || branchOfUser(user);
    const city = cityOf(at);
    const main = city ? mainOf(city.countryBranchId || "") : mainOf(at);
    void onSend({ userId: user.id, userName: user.name, branchName: nameOfBranch(at), countryId: main?.countryId || "", countryBranchId: main?.id || "", cityBranchId: city?.id || "", dueDate, note: note.trim() });
    setAgain(false);
  };

  const field = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
  const label = "mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300";

  if (sent && !again) {
    return (
      <section data-testid="send-panel" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="min-w-0 flex-1 text-xs">
            <p className="m-0 text-sm font-bold text-emerald-900 dark:text-emerald-200">{tt("sent_to", "Sent to {user}").replace("{user}", sent.userName)}</p>
            <p className="m-0 mt-0.5 font-medium text-slate-700 dark:text-slate-300">{[sent.branchName, sent.at].filter(Boolean).join(" · ")}</p>
            <p className="m-0 mt-1 text-slate-600 dark:text-slate-400">{tt("sent_done", "Your part of this step is finished. The next work is in that user's tasks.")}</p>
          </div>
          <button type="button" onClick={() => { setAgain(true); setWho("other"); }} className="shrink-0 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200">{tt("send_change", "Change user")}</button>
        </div>
      </section>
    );
  }

  const choice = (on: boolean) => `flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 text-start text-xs font-bold ${on ? "border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100" : "border-slate-200 text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:text-slate-200"}`;
  return (
    <section data-testid="send-panel" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <h3 className="m-0 text-sm font-bold text-slate-900 dark:text-white">{words.title}</h3>
      <div role="radiogroup" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button type="button" role="radio" aria-checked={who === "me"} onClick={() => setWho("me")} className={choice(who === "me")}>
          <UserCheck className="h-5 w-5 shrink-0 text-blue-600" />
          <span>{tt("do_myself", "I will do it myself")}{currentUserName && <span className="block text-[11px] font-medium text-slate-500">{currentUserName}</span>}</span>
        </button>
        <button type="button" role="radio" aria-checked={who === "other"} onClick={() => setWho("other")} className={choice(who === "other")}>
          <Send className="h-5 w-5 shrink-0 text-blue-600" />
          <span>{tt("send_to_user", "Send to another user")}<span className="block text-[11px] font-medium text-slate-500">{tt("send_to_user_sub", "Our branch or another branch")}</span></span>
        </button>
      </div>

      {who === "me" ? (
        <button type="button" disabled={busy} onClick={onMyself} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
          {words.me}<ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SearchSelect label={`${tt("branch", "Branch")} *`} value={branchId || branchOfUser(user)} placeholder={tt("choose_branch", "Choose branch...")} options={branches}
              onValueChange={(id) => { setBranchId(id); if (user && id && user.cityBranchId !== id && user.countryBranchId !== id) setUserId(""); }} />
            <SearchSelect label={`${tt("user_id_label", "User ID")} *`} value={userId} placeholder={shown.length ? tt("choose_user", "Choose user...") : tt("no_user_in_branch", "No user in this branch")}
              options={shown.map((u) => ({ value: u.id, label: u.login ? `${u.name} (${u.login})` : u.name, description: nameOfBranch(branchOfUser(u)) }))}
              onValueChange={setUserId} />
            <div><label htmlFor={`send-due-${stage}`} className={label}>{tt("finish_before", "Finish Before")}</label><input id={`send-due-${stage}`} type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} /></div>
            <div><label htmlFor={`send-note-${stage}`} className={label}>{tt("note", "Note")}</label><input id={`send-note-${stage}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tt("send_note_ph", "Anything the user should know")} className={field} /></div>
          </div>
          {tried && !user && <p role="alert" className="m-0 text-xs font-semibold text-red-700 dark:text-red-300">{tt("err_select_assignee", "Please select a responsible user.")}</p>}
          <button type="button" disabled={busy} onClick={send} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
            <Send className="h-4 w-4" />{user ? tt("send_to_name", "Send to {user}").replace("{user}", user.name) : tt("send", "Send")}
          </button>
        </>
      )}
    </section>
  );
}
