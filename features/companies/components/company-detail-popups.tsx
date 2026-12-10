"use client";

/**
 * Owner brief pp.11–13 — read-only popups opened from the Company profile:
 *   BranchesPopup (country card · Main Branch cards · City Branch cards, user names open the User view)
 *   UserPopup     (user detail · branch & contact · companies this user used)
 *   OwnerPopup    (the owner's customer record in 4 steps: Personal Info · Location · Contacts & Docs · Review & Save)
 * Nothing here edits or posts anything; "Open in Customer Setup" goes to the existing Customer Setup screen.
 */
import React, { useEffect, useState } from "react";
import { Building2, X } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { CompanyBranchesView, OwnerView, UserView } from "@/lib/services/company-detail-views-service";
import { cn } from "@/lib/utils";

const overlay = "fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-2 sm:p-6";
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setData(null); setFailed(false);
    apiGet<T>(url).then((d) => live && setData(d)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [url]);
  return { data, failed };
}

function Shell({ dir, onClose, closeLabel, children, wide }: { dir: "ltr" | "rtl"; onClose: () => void; closeLabel: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={overlay} role="dialog" aria-modal="true">
      <div dir={dir} className={cn("w-full rounded-2xl bg-white shadow-2xl dark:bg-slate-900", wide ? "max-w-3xl" : "max-w-2xl")}>
        <button type="button" onClick={onClose} aria-label={closeLabel} className="float-end m-3 rounded-lg border border-slate-300 bg-white p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><X className="h-4 w-4" /></button>
        {children}
      </div>
    </div>
  );
}

/* ───────────── Branches popup (p.11, top) ───────────── */
export function BranchesPopup({ companyId, companyName, lang, onClose, onUser }: { companyId: string; companyName: string; lang?: string; onClose: () => void; onUser: (userId: string) => void }) {
  const s = useErpScreen("cdp", lang);
  const { data, failed } = useLoad<CompanyBranchesView>(`/api/erp/companies/${companyId}/branches`);
  return (
    <Shell dir={s.dir} onClose={onClose} closeLabel={s.t("close", "Close")}>
      <div className="p-4 pt-3" data-testid="company-branches-popup">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white"><Building2 className="h-4 w-4" /></span>
          <div><div className="font-black">{companyName}</div><div className="text-xs text-slate-500">{data ? `${data.branches.length} ${s.t("branches_where_used", "branches where this company is used")}` : ""}</div></div>
        </div>
        {failed ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{s.t("load_failed", "Could not be loaded.")}</p> : !data ? <p className="p-6 text-center text-sm text-slate-400">{s.t("loading", "Loading…")}</p> : (
          <div className="space-y-2.5">
            {data.country && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/30">
                <div className="font-bold">🌍 {s.t("country", "Country")}: {data.country.name}</div>
                <div>🏬 {data.country.branches} {s.t("branches", "branches")} ({data.country.mainBranches} {s.t("main", "main")}, {data.country.cityBranches} {s.t("city", "city")})</div>
                <div>👥 {data.country.users} {s.t("users", "users")} · 📦 {data.country.warehouses} {s.t("warehouses", "warehouses")}</div>
                <div>🏢 {data.country.companies} {s.t("companies", "companies")} · 👤 {data.country.customerCompanies} {s.t("customer_companies", "customer companies")}</div>
              </div>
            )}
            {data.branches.map((b) => (
              <div key={b.id} className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="font-bold">🏬 {b.level === "main" ? s.t("main_branch", "Main Branch") : s.t("city_branch", "City Branch")}: {b.name}</div>
                <div>📍 {[b.city, b.country].filter(Boolean).join(", ") || "—"}</div>
                {b.address && <div>🏠 {b.address}</div>}
                {b.phone && <div dir="ltr" className="text-start">📞 {b.phone}</div>}
                <div>🏢 {b.companyName ?? "—"}</div>
                <div>👥 {b.users.length} {s.t("users", "users")}{b.users.length ? ": " : ""}{b.users.map((u, i) => (
                  <React.Fragment key={u.id}>{i > 0 && ", "}<button type="button" onClick={() => onUser(u.id)} className="font-semibold text-blue-700 underline dark:text-blue-300">{u.name}</button> ({u.role.replace(/_/g, " ")})</React.Fragment>
                ))}</div>
                <div>📦 {b.warehouses} {s.t("warehouses", "warehouses")}</div>
              </div>
            ))}
            {data.branches.length === 0 && <p className="p-6 text-center text-sm text-slate-400">{s.t("no_branches", "No branch is linked to this company.")}</p>}
          </div>
        )}
        <div className="mt-3 text-end"><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm font-semibold dark:border-slate-700">{s.t("close", "Close")}</button></div>
      </div>
    </Shell>
  );
}

/* ───────────── User view (p.11, bottom) ───────────── */
export function UserPopup({ companyId, userId, lang, onClose, onBack }: { companyId: string; userId: string; lang?: string; onClose: () => void; onBack?: () => void }) {
  const s = useErpScreen("cdp", lang);
  const { data, failed } = useLoad<UserView>(`/api/erp/companies/${companyId}/users/${userId}`);
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-xs dark:border-slate-800"><span className="text-slate-500">{k}</span><b className="text-end">{v || "—"}</b></div>;
  const formName = (f: string) => s.t(`form_${f}`, ({ purchase: "Purchase", local_purchase: "Local Purchase", accounts: "Account opening", warehouse: "Warehouse" } as Record<string, string>)[f] ?? f);
  return (
    <Shell dir={s.dir} onClose={onClose} closeLabel={s.t("close", "Close")} wide>
      <div data-testid="company-user-popup">
        {failed ? <p className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{s.t("load_failed", "Could not be loaded.")}</p> : !data ? <p className="p-8 text-center text-sm text-slate-400">{s.t("loading", "Loading…")}</p> : (
          <>
            <div className="m-4 mt-3 flex items-center gap-3 rounded-xl bg-blue-700 p-3 text-white">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/20 font-bold">{initials(data.name)}</span>
              <div className="min-w-0 flex-1"><div className="text-[10px] uppercase opacity-80">{s.t("user", "User")}</div><div className="truncate font-black">{data.name}</div>
                <div className="text-xs"><span className="rounded bg-emerald-300 px-1.5 py-0.5 text-[10px] font-bold text-emerald-950">{data.active ? s.t("active", "Active") : s.t("inactive", "Inactive")}</span> {data.role?.replace(/_/g, " ")}{data.branch ? ` · ${data.branch}` : ""}</div></div>
              {onBack && <button type="button" onClick={onBack} className="rounded-lg bg-white/20 px-3 py-1.5 text-xs font-semibold">← {s.t("branch_users", "Branch users")}</button>}
            </div>
            <div className="grid gap-x-6 px-4 sm:grid-cols-2">
              <div><div className="mb-1 text-[10px] font-bold uppercase text-slate-500">{s.t("user_detail", "User detail")}</div>
                {row(s.t("user_id", "User ID"), data.userCode)}{row(s.t("role", "Role"), data.role?.replace(/_/g, " "))}{row(s.t("status", "Status"), data.active ? s.t("active", "Active") : s.t("inactive", "Inactive"))}{row(s.t("user_since", "User since"), data.since)}</div>
              <div><div className="mb-1 text-[10px] font-bold uppercase text-slate-500">{s.t("branch_contact", "Branch & contact")}</div>
                {row(s.t("branch", "Branch"), data.branch ? `${data.branchLevel === "main" ? s.t("main", "Main") : s.t("city", "City")} · ${data.branch}` : null)}{row(s.t("country", "Country"), data.country)}{row(s.t("city_label", "City"), data.city)}{row(s.t("phone", "Phone"), data.phone && <span dir="ltr">{data.phone}</span>)}</div>
            </div>
            <div className="p-4"><div className="mb-1 text-[10px] font-bold uppercase text-slate-500">{s.t("companies_used", "Companies this user used")}</div>
              <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800"><tr>{[s.t("date", "Date"), s.t("company", "Company"), s.t("used_in", "Used in (form)"), s.t("for_whom", "For whom")].map((h) => <th key={h} className="px-3 py-2 text-start">{h}</th>)}</tr></thead>
                <tbody>{data.used.length === 0 ? <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">{s.t("none", "None recorded")}</td></tr> : data.used.map((u, i) => <tr key={i} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2 whitespace-nowrap">{u.date ?? "—"}</td><td className="px-3 py-2 font-semibold">{u.company}</td><td className="px-3 py-2">{formName(u.form)}</td><td className="px-3 py-2">{u.partyName ?? "—"}</td></tr>)}</tbody></table></div>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}

/* ───────────── Owner — complete customer record in 4 steps (pp.12–13) ───────────── */
export function OwnerPopup({ companyId, lang, onClose }: { companyId: string; lang?: string; onClose: () => void }) {
  const s = useErpScreen("cdp", lang);
  const { data, failed } = useLoad<OwnerView>(`/api/erp/companies/${companyId}/owner`);
  const [step, setStep] = useState(1);
  const steps = [
    { n: 1, t: s.t("step1", "Personal Info"), d: s.t("step1_d", "Basic information & identity") },
    { n: 2, t: s.t("step2", "Location"), d: s.t("step2_d", "Address & business location") },
    { n: 3, t: s.t("step3", "Contacts & Docs"), d: s.t("step3_d", "Contact details & documents") },
    { n: 4, t: s.t("step4", "Review & Save"), d: s.t("step4_d", "Profile check & companies") },
  ];
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-3 border-b border-dashed border-slate-200 py-2 text-xs dark:border-slate-700"><span className="text-slate-500">{k}</span><b className="text-end">{v || "—"}</b></div>;
  const strength = data ? Math.round(([data.firstName, data.lastName, data.fatherName, data.country, data.city, data.address, data.contacts.length ? "x" : "", data.hasPhoto ? "x" : ""].filter(Boolean).length / 8) * 100) : 0;
  const typeLabel = (t: string) => s.t(`contact_${t.toLowerCase()}`, t.charAt(0).toUpperCase() + t.slice(1));
  return (
    <Shell dir={s.dir} onClose={onClose} closeLabel={s.t("close", "Close")} wide>
      <div data-testid="company-owner-popup">
        {failed ? <p className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{s.t("owner_failed", "The owner record could not be loaded.")}</p> : !data ? <p className="p-8 text-center text-sm text-slate-400">{s.t("loading", "Loading…")}</p> : (
          <>
            <div className="m-4 mt-3 flex items-center gap-3 rounded-xl bg-blue-700 p-3 text-white">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/20 font-bold">{initials(data.name)}</span>
              <div className="min-w-0 flex-1"><div className="text-[10px] uppercase opacity-80">{s.t("customer_complete", "Customer — complete form")}</div><div className="truncate font-black">{data.name}</div>
                <div className="text-xs"><span className="rounded bg-emerald-300 px-1.5 py-0.5 text-[10px] font-bold text-emerald-950">{data.active ? s.t("active", "Active") : s.t("inactive", "Inactive")}</span> {data.code}{data.fatherName ? ` · S/O ${data.fatherName}` : ""}</div></div>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 sm:grid-cols-4">
              {steps.map((x) => (
                <button key={x.n} type="button" data-testid={`owner-step-${x.n}`} onClick={() => setStep(x.n)} className={cn("flex items-center gap-2 rounded-xl border p-2 text-start", step === x.n ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700")}>
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", step === x.n ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800")}>{x.n}</span>
                  <span className="min-w-0"><span className="block truncate text-xs font-bold">{x.t}</span><span className="hidden truncate text-[10px] text-slate-500 sm:block">{x.d}</span></span>
                </button>
              ))}
            </div>
            <div className="px-4 pt-3">
              <div className="mb-1 text-[10px] font-bold uppercase text-slate-500">{s.t("step_label", "Step")} {step} — {steps[step - 1].t}</div>
              {step === 1 && <>{row(s.t("customer_type", "Customer type"), s.t("customer_client", "Customer / Client"))}{row(s.t("first_name", "First name"), data.firstName)}{row(s.t("last_name", "Last name"), data.lastName)}{row(s.t("father", "Father / representative"), data.fatherName)}{row(s.t("customer_code", "Customer code"), <>{data.code} <span className="font-normal text-slate-400">({s.t("server_generated", "server generated")})</span></>)}{row(s.t("status", "Status"), data.active ? s.t("active", "Active") : s.t("inactive", "Inactive"))}{row(s.t("photo", "Passport-size photo"), data.hasPhoto ? `✓ ${s.t("added", "Added")}` : null)}{row(s.t("remarks", "Remarks"), data.remarks)}</>}
              {step === 2 && <>{row(`📍 ${s.t("country", "Country")}`, data.country)}{row(s.t("state", "State / province"), data.state)}{row(s.t("district", "District"), data.district)}{row(s.t("city_label", "City"), data.city)}{row(s.t("postal", "Postal code"), data.postalCode)}{row(s.t("full_address", "Full address"), data.address)}</>}
              {step === 3 && <>
                <div className="mb-1 mt-1 text-[10px] font-bold uppercase text-slate-500">{s.t("contact_methods", "Contact methods")}</div>
                {data.contacts.length === 0 ? <p className="py-3 text-xs text-slate-400">{s.t("none", "None recorded")}</p> : data.contacts.map((c, i) => row(typeLabel(c.type), <span dir="ltr">{c.value}</span>))}
                <div className="mb-1 mt-3 text-[10px] font-bold uppercase text-slate-500">{s.t("identity_docs", "Identity documents")}</div>
                <p className="py-3 text-xs text-slate-400">{s.t("no_identity_docs", "No identity documents are recorded on this customer.")}</p></>}
              {step === 4 && <>
                <div className="flex items-center gap-3 py-2"><div className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-emerald-500 text-sm font-black">{strength}%</div><div><div className="text-sm font-bold">{s.t("profile_strength", "Profile strength")}</div><div className="text-xs text-slate-500">{strength === 100 ? s.t("complete_profile", "Complete profile") : s.t("incomplete_profile", "Some details are missing")}</div></div></div>
                {row(s.t("created", "Created"), data.created)}{row(s.t("last_updated", "Last updated"), data.updated)}{row(s.t("status", "Status"), data.active ? s.t("active", "Active") : s.t("inactive", "Inactive"))}
                <div className="mb-1 mt-3 text-[10px] font-bold uppercase text-slate-500">{s.t("owner_companies", "Companies of this owner")}</div>
                {data.companies.length === 0 ? <p className="py-2 text-xs text-slate-400">{s.t("no_company_yet", "No company registered yet.")}</p> : <ul className="list-disc ps-5 text-xs">{data.companies.map((c) => <li key={c.id}>{c.name}</li>)}</ul>}</>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="flex gap-2">
                {step > 1 && <button type="button" onClick={() => setStep(step - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">← {s.t("back", "Back")}</button>}
                {step < 4 && <button type="button" onClick={() => setStep(step + 1)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white">{s.t("next", "Next")} →</button>}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">🖨 {s.t("print_profile", "Print profile")}</button>
                <Link href={`/dashboard/customers?customerId=${data.id}` as Route} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">✎ {s.t("open_customer_setup", "Open in Customer Setup")}</Link>
              </div>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
