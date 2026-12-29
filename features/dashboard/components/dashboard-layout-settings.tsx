"use client";

/**
 * Settings → Dashboard Super Admin / Country Admin / Branch / Shipping Line Setting (one form, `role` param).
 * Super Admin chooses, per role dashboard, which blocks show, their width and their order; Save applies it to every login of that role.
 * Engine contract: lib/dashboard/layout.ts.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { LayoutDashboard, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoNewBtn, demoSelect, demoWhiteBtn } from "@/components/design/demo-kit";
import { PagePrintMenu } from "@/components/layout/page-print-menu";
import { DashboardRoot } from "@/components/dashboard/dashboard-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import {
  DASHBOARD_CATALOGUE,
  DASHBOARD_ROLE_META,
  DASHBOARD_ROLES,
  defaultLayout,
  widgetSize,
  type DashboardLayoutConfig,
  type DashboardRole,
  type WidgetSize
} from "@/lib/dashboard/layout";
import { useDashboardLayout } from "@/lib/dashboard/use-dashboard-layout";
import { DashboardThemeCard } from "./dashboard-theme-card";
import { MenuPositionCard } from "@/features/settings/components/menu-position-card";

/** "14 May 2026 · 13:05" with the month name in the reader's language (lib/datetime/erp-date.ts). */
function savedAt(iso: string | null, lang: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const mon = (MONTHS_SHORT[lang] ?? MONTHS_SHORT.en)[d.getMonth()];
  return `${String(d.getDate()).padStart(2, "0")} ${mon} ${d.getFullYear()} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function DashboardLayoutSettings({ role, initial }: { role: DashboardRole; initial: DashboardLayoutConfig }) {
  const s = useErpScreen("dashk");
  const router = useRouter();
  const meta = DASHBOARD_ROLE_META[role];
  const { config: saved, save } = useDashboardLayout(role, initial);
  const [draft, setDraft] = useState<DashboardLayoutConfig>(initial);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(saved), [saved]);

  const catalogue = DASHBOARD_CATALOGUE[role];
  const byId = useMemo(() => new Map(catalogue.map((w) => [w.id, w])), [catalogue]);
  const roleName = s.tGlobal(meta.labelKey, meta.label);
  const scopeName = s.tGlobal(meta.scopeKey, meta.scope);
  const title = (id: string) => {
    const w = byId.get(id)!;
    return s.tGlobal(w.titleKey, w.title);
  };
  const dirty = JSON.stringify([draft.order, draft.hidden, draft.sizes, draft.theme]) !== JSON.stringify([saved.order, saved.hidden, saved.sizes, saved.theme]);

  const move = (id: string, step: -1 | 1) =>
    setDraft((c) => {
      const order = [...c.order];
      const i = order.indexOf(id), j = i + step;
      if (i < 0 || j < 0 || j >= order.length) return c;
      order.splice(i, 1);
      order.splice(j, 0, id);
      return { ...c, order };
    });
  const toggle = (id: string, on: boolean) => setDraft((c) => ({ ...c, hidden: on ? c.hidden.filter((x) => x !== id) : [...c.hidden.filter((x) => x !== id), id] }));
  const resize = (id: string, size: WidgetSize) => setDraft((c) => ({ ...c, sizes: { ...c.sizes, [id]: size } }));
  const reset = () => setDraft((c) => ({ ...defaultLayout(role), updated_at: c.updated_at, updated_by: c.updated_by, updated_by_name: c.updated_by_name }));
  const onSave = async () => {
    setBusy(true);
    setError(null);
    try {
      await save(draft);
      setOk(true);
      setTimeout(() => setOk(false), 1600);
    } catch (e) {
      // the reader sees a message in their language; the server's technical reason is not shown
      const status = e instanceof Error ? Number((e.message.match(/HTTP (\d{3})/) ?? [])[1]) : NaN;
      const forbidden = status === 401 || status === 403 || (e instanceof Error && /forbidden|super admin|not allowed|permission/i.test(e.message));
      setError(forbidden ? s.t("save_forbidden", "Only the Super Admin can save dashboard settings.") : s.t("save_failed", "The layout could not be saved. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const shown = draft.order.filter((id) => !draft.hidden.includes(id));
  const last = savedAt(saved.updated_at, s.lang);

  return (
    <DashboardRoot role={role} theme={draft.theme} testId={`dashboard-settings-${role}`}>
      <DemoTopBar
        testId="dashboard-settings-top"
        icon={<LayoutDashboard />}
        title={s.tGlobal(meta.settingKey, meta.setting)}
        onBack={() => router.back()}
        backLabel={s.tGlobal("pa.back", "Back")}
      >
        <select
          aria-label={s.t("role_country", "Role and country")}
          className={`${demoSelect} max-w-full`}
          value={role}
          onChange={(e) => router.push(DASHBOARD_ROLE_META[e.target.value as DashboardRole].settingsHref as Route)}
        >
          {DASHBOARD_ROLES.map((r) => (
            <option key={r} value={r}>
              {s.tGlobal(DASHBOARD_ROLE_META[r].labelKey, DASHBOARD_ROLE_META[r].label)} · {s.tGlobal(DASHBOARD_ROLE_META[r].scopeKey, DASHBOARD_ROLE_META[r].scope)}
            </option>
          ))}
        </select>
        <button type="button" className={demoGhostBtn} onClick={reset} data-testid="dashboard-settings-reset">{s.t("reset", "Reset")}</button>
        <Link href={meta.dashboardHref as Route} className={demoWhiteBtn}>{s.t("open_dashboard", "Open dashboard")}</Link>
        <button type="button" className={demoNewBtn} onClick={onSave} disabled={busy} data-testid="dashboard-settings-save">
          {busy ? s.t("saving", "Saving…") : s.t("save", "Save")}
        </button>
        <PagePrintMenu title={s.tGlobal(meta.settingKey, meta.setting)} />
        <button type="button" className={`${demoGhostBtn} w-8 justify-center px-0`} aria-label={s.tGlobal("common.close", "Close")} onClick={() => router.push("/dashboard/settings" as Route)}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DemoTopBar>

      <nav className="dk-tabs no-print" aria-label={s.t("tabs", "Dashboard settings")}>
        {DASHBOARD_ROLES.map((r) => (
          <Link key={r} href={DASHBOARD_ROLE_META[r].settingsHref as Route} className={r === role ? "on" : ""} aria-current={r === role ? "page" : undefined}>
            {s.tGlobal(DASHBOARD_ROLE_META[r].settingKey, DASHBOARD_ROLE_META[r].setting)}
          </Link>
        ))}
      </nav>

      {error ? <div className="dk-err" role="alert">{error}</div> : null}

      <div className="dk-set">
        <section className="dk-c">
          <h3>
            {s.t("what_to_show", "What to show on the {role} dashboard").replace("{role}", roleName)}
            <small>{s.t("shown_of", "{shown} of {total} shown").replace("{shown}", String(shown.length)).replace("{total}", String(draft.order.length))}</small>
          </h3>
          <p className="dk-note">{s.t("help", "Switch a block on or off, choose its width, and move it up or down. Save applies it to every {role} login.").replace("{role}", roleName)}</p>
          {draft.order.map((id, i) => {
            const w = byId.get(id)!;
            const off = draft.hidden.includes(id);
            const size = widgetSize(role, draft, id);
            const name = title(id);
            return (
              <div key={id} className={`dk-it${off ? " off" : ""}`} data-testid={`dashboard-setting-item-${id}`}>
                <span className="dk-n">{i + 1}</span>
                <div>
                  <b>{name}</b>
                  <small>{s.tGlobal(w.descKey, w.desc)}</small>
                </div>
                <span className="dk-ctl">
                <select className="dk-sz" aria-label={s.t("width_of", "Width of {name}").replace("{name}", name)} value={size} onChange={(e) => resize(id, Number(e.target.value) as WidgetSize)}>
                  <option value={1}>{s.t("size_small", "Small")}</option>
                  <option value={2}>{s.t("size_wide", "Wide")}</option>
                  <option value={3}>{s.t("size_full", "Full row")}</option>
                </select>
                <span className="dk-ar">
                  <button type="button" aria-label={s.t("move_up", "Move up")} disabled={i === 0} onClick={() => move(id, -1)}>↑</button>
                  <button type="button" aria-label={s.t("move_down", "Move down")} disabled={i === draft.order.length - 1} onClick={() => move(id, 1)}>↓</button>
                </span>
                </span>
                <label className="dk-tg">
                  <input type="checkbox" aria-label={s.t("show_name", "Show {name}").replace("{name}", name)} checked={!off} onChange={(e) => toggle(id, e.target.checked)} />
                  <span />
                </label>
              </div>
            );
          })}
        </section>

        <section className="dk-c">
          <h3>
            {s.t("preview", "Preview")}
            <small>{s.t("order_on_screen", "order on screen")}</small>
          </h3>
          <div className="dk-mini">
            {shown.length ? shown.map((id) => <i key={id} className={`w${widgetSize(role, draft, id)}`}>{title(id)}</i>) : <i className="w3">{s.t("nothing_shown", "Nothing shown")}</i>}
          </div>
          <div className="dk-row"><span>{s.t("shown_blocks", "Shown blocks")}</span><b>{shown.length}</b></div>
          <div className="dk-row"><span>{s.t("hidden_blocks", "Hidden blocks")}</span><b>{draft.hidden.length}</b></div>
          <div className="dk-row"><span>{s.t("applies_to", "Applies to")}</span><b>{roleName} · {scopeName}</b></div>
          <div className="dk-row">
            <span>{s.t("last_saved", "Last saved")}</span>
            <b>{last ? `${last}${saved.updated_by_name ? ` · ${saved.updated_by_name}` : ""}` : s.t("not_saved_yet", "not saved yet")}</b>
          </div>
          {dirty ? <p className="dk-note" style={{ color: "#b45309", fontWeight: 700 }}>{s.t("unsaved", "Changes are not saved yet — press Save.")}</p> : null}
        </section>

        {/* Design & colour — own component (dashboard-theme-card.tsx), saved with the Save button in config.theme */}
        <DashboardThemeCard role={role} theme={draft.theme} onChange={(theme) => setDraft((c) => ({ ...c, theme }))} />
        {/* Menu position (whole ERP, saves at once) — self-contained card, see features/settings/components/menu-position-card.tsx */}
        <MenuPositionCard className="no-print" />
      </div>
      {ok ? <div className="dk-ok" role="status">{s.t("saved", "Saved")}</div> : null}
    </DashboardRoot>
  );
}
