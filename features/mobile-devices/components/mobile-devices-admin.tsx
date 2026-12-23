"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Smartphone, RefreshCw, Check, X, Ban, KeyRound, Copy, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ReviewPassesPanel } from "./review-passes-panel";
import { TopBarTools, TopBarSelect } from "@/components/layout/top-bar-tools";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { ListBar } from "@/components/ui/list-bar";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";

type Device = {
  id: string; app: "b" | "bs"; platform: string | null; device_model: string | null; requested_name: string; requested_phone: string | null;
  requested_identifier: string; request_note: string | null; status: "pending" | "approved" | "active" | "rejected" | "revoked";
  requested_at: string; last_seen_at: string | null; bound_user_id: string | null; code_expires_at: string | null;
};
type Ev = { event: string; detail: string | null; created_at: string };

const FILTERS = ["all", "pending", "approved", "active", "rejected", "revoked"] as const;
const STATUS_CLASS: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  approved: "bg-blue-500/15 text-blue-700 border-blue-500/30",
  active: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  rejected: "bg-slate-500/15 text-slate-700 border-slate-500/30",
  revoked: "bg-rose-500/15 text-rose-700 border-rose-500/30",
};
const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Super Admin: approve, block and track the phones that may open DGT.llc B and DGT.llc BS. */
export function MobileDevicesAdmin() {
  const s = useErpScreen("mdev");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [rows, setRows] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [codeShown, setCodeShown] = useState<{ code: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [events, setEvents] = useState<{ id: string; list: Ev[] } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/erp/mobile-devices?status=all`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.error?.message || "");
      setRows(j.data.devices);
    } catch (e: any) {
      setError(e?.message || s.t("err_load", "Could not load the devices."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => (filter === "all" ? rows : rows.filter((d) => d.status === filter)), [rows, filter]);
  const gp = useGmailPage(shown);
  const count = (st: string) => rows.filter((d) => d.status === st).length;
  const liveCutoff = Date.now() - 5 * 60 * 1000;
  const live = rows.filter((d) => d.last_seen_at && new Date(d.last_seen_at).getTime() >= liveCutoff);
  const isIos = (d: Device) => /ios|iphone|ipad/i.test(`${d.platform} ${d.device_model}`);

  const act = async (d: Device, action: "approve" | "reject" | "revoke") => {
    setBusyId(d.id);
    setError("");
    try {
      const r = await fetch(`/api/erp/mobile-devices/${d.id}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note: note || undefined }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error(j?.error?.message || s.t("err_load", "Could not load the devices."));
      if (action === "approve") { setCopied(false); setCodeShown({ code: j.data.code, name: d.requested_name }); }
      setNote("");
      await load();
    } catch (e: any) {
      setError(e?.message);
    } finally {
      setBusyId(null);
    }
  };

  const showHistory = async (d: Device) => {
    const r = await fetch(`/api/erp/mobile-devices/${d.id}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    setEvents({ id: d.id, list: j?.data?.events ?? [] });
  };

  return (
    <div className="space-y-4" dir={s.dir}>
      {/* One thin top bar: Back · title · status · note · Refresh · ⋮ · ✕ (owner-approved demo design) */}
      <TopBarTools title={<span className="inline-flex items-center gap-1.5"><Smartphone className="h-4 w-4 text-primary" />{s.t("adm_title", "Mobile Devices")}</span>}>
        <TopBarSelect
          testId="mdev-filter"
          label={s.t("f_all", "All")}
          value={filter}
          onChange={(v) => setFilter(v as (typeof FILTERS)[number])}
          options={FILTERS.map((f) => ({ value: f, label: `${f === "all" ? s.t("f_all", "All") : s.t(`st_${f}`, f)} (${f === "all" ? rows.length : count(f)})` }))}
        />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={s.t("note_ph", "Reason / note (optional)")}
          className="h-7 w-56 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11.5px] outline-none focus:border-blue-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800" />
        <Button size="sm" variant="outline" onClick={() => void load()} className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-bold"><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />{s.t("refresh", "Refresh")}</Button>
      </TopBarTools>

      <KpiCards3 cards={[
        { title: s.t("live_now", "Live now"), sub: s.t("live_sub", "Phones seen in the last 5 minutes"), value: live.length, rows: [["Android", live.filter((d) => !isIos(d)).length], ["iPhone", live.filter(isIos).length]] },
        { title: s.t("st_active", "Active"), sub: s.t("devices_by_status", "Devices by status"), value: count("active"), rows: [[s.t("st_pending", "Pending"), count("pending")], [s.t("st_approved", "Approved"), count("approved")], [s.t("st_rejected", "Declined"), count("rejected")], [s.t("st_revoked", "Blocked"), count("revoked")]] },
        { title: s.t("by_app", "By app"), sub: s.t("all_devices", "All registered phones"), value: rows.length, rows: [["DGT.llc B", rows.filter((d) => d.app === "b").length], ["DGT.llc BS", rows.filter((d) => d.app === "bs").length]] }
      ]} />

      {error && <p role="alert" className="text-xs font-semibold text-destructive">{error}</p>}

      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <ListBar title={s.t("devices", "Devices")} count={shown.length} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-xs">
            <thead className="bg-muted/60 text-[10.5px] font-black uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_user", "User")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_device", "Device")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_app", "App")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_requested", "Requested")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("last_seen", "Last seen")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_status", "Status")}</th>
                <th className={cn("px-3 py-2.5", s.textStart)}>{s.t("col_actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.length === 0 && !loading && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">{s.t("empty", "No devices in this list.")}</td></tr>}
              {gp.pageRows.map((d) => (
                <tr key={d.id} className="align-top">
                  <td className="px-3 py-2.5">
                    <div className="font-bold">{d.requested_name}</div>
                    <div className="text-[11px] text-muted-foreground" dir="ltr">{d.requested_identifier}{d.requested_phone ? ` · ${d.requested_phone}` : ""}</div>
                    {d.request_note && <div className="text-[11px] italic text-muted-foreground">{d.request_note}</div>}
                    {d.bound_user_id && <div className="text-[11px] text-emerald-700">{s.t("bound", "Signed-in account is locked to this device")}</div>}
                  </td>
                  <td className="px-3 py-2.5" dir="ltr">{[d.platform, d.device_model].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="px-3 py-2.5">{d.app === "b" ? "DGT.llc B" : "DGT.llc BS"}</td>
                  <td className="px-3 py-2.5 font-mono" dir="ltr">{when(d.requested_at)}</td>
                  <td className="px-3 py-2.5 font-mono" dir="ltr">
                    {d.last_seen_at && new Date(d.last_seen_at).getTime() >= liveCutoff ? <span className="me-1 inline-block h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> : null}
                    {d.last_seen_at ? when(d.last_seen_at) : s.t("never", "never")}
                  </td>
                  <td className="px-3 py-2.5"><span className={cn("rounded-md border px-2 py-0.5 text-[11px] font-bold", STATUS_CLASS[d.status])}>{s.t(`st_${d.status}`, d.status)}</span></td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {(d.status === "pending" || d.status === "approved" || d.status === "active") && (
                        <Button size="sm" disabled={busyId === d.id} onClick={() => void act(d, "approve")} className="h-7 gap-1 text-[11px]">
                          {d.status === "pending" ? <Check className="h-3.5 w-3.5" /> : <KeyRound className="h-3.5 w-3.5" />}
                          {d.status === "pending" ? s.t("approve", "Approve & issue code") : s.t("new_code", "Issue new code")}
                        </Button>
                      )}
                      {(d.status === "pending" || d.status === "approved") && (
                        <Button size="sm" variant="outline" disabled={busyId === d.id} onClick={() => void act(d, "reject")} className="h-7 gap-1 text-[11px]"><X className="h-3.5 w-3.5" />{s.t("reject", "Decline")}</Button>
                      )}
                      {d.status !== "revoked" && d.status !== "rejected" && (
                        <Button size="sm" variant="outline" disabled={busyId === d.id} onClick={() => void act(d, "revoke")} className="h-7 gap-1 text-[11px] text-rose-700"><Ban className="h-3.5 w-3.5" />{s.t("revoke", "Block device")}</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => void showHistory(d)} className="h-7 gap-1 text-[11px]"><History className="h-3.5 w-3.5" />{s.t("history", "History")}</Button>
                    </div>
                    {events?.id === d.id && (
                      <ul className="mt-1.5 space-y-0.5 border-t pt-1.5 text-[11px]">
                        {events.list.map((e, i) => (
                          <li key={i} className="flex justify-between gap-2"><span className="font-semibold">{e.event}{e.detail ? ` · ${e.detail}` : ""}</span><span className="font-mono text-muted-foreground" dir="ltr">{when(e.created_at)}</span></li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shown.length > 0 ? <div className="flex justify-end border-t px-3 py-2"><GmailPagination total={shown.length} {...gp.pager} /></div> : null}
      </div>

      <ReviewPassesPanel />

      {codeShown &&
        typeof document !== "undefined" &&
        createPortal(
          <div role="dialog" aria-modal="true" dir={s.dir} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm space-y-3 rounded-2xl bg-background p-5 text-center shadow-xl">
              <h2 className="flex items-center justify-center gap-2 text-base font-black"><KeyRound className="h-4 w-4" />{s.t("code_title", "Activation code")} — {codeShown.name}</h2>
              <div className="rounded-xl bg-muted py-4 text-4xl font-black tracking-[0.35em]" dir="ltr">{codeShown.code}</div>
              <p className="text-xs text-muted-foreground">{s.t("code_body", "Give this code to the user (phone call or message). It is shown only now, works for 48 hours and allows 5 attempts.")}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1 gap-1" onClick={() => { void navigator.clipboard?.writeText(codeShown.code); setCopied(true); }}><Copy className="h-3.5 w-3.5" />{copied ? s.t("copied", "Copied") : s.t("copy", "Copy")}</Button>
                <Button type="button" className="flex-1" onClick={() => setCodeShown(null)}>{s.t("close", "Close")}</Button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
