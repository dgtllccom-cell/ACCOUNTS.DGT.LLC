"use client";

/**
 * "Design & colour" card of the Dashboard … Setting pages (owner-approved demo, 29 Dec 2026) — this role's dashboard only.
 * Main colour (8 presets + own colour), top band style (Gradient / Solid / Light) and number card style
 * (Coloured / White + line / One colour). Self-contained: the settings form passes the draft theme and gets changes back;
 * the existing Save button stores it in config.theme (contract: lib/dashboard/layout.ts). Preview is live because the
 * settings page itself is wrapped in <DashboardRoot theme={draft.theme}>.
 */

import type { CSSProperties } from "react";
import "./dashboard-theme-card.css";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import {
  DASHBOARD_ROLE_META,
  DASHBOARD_THEME_PRESETS,
  type DashboardCardStyle,
  type DashboardHeroStyle,
  type DashboardRole,
  type DashboardTheme
} from "@/lib/dashboard/layout";

export function DashboardThemeCard({ role, theme, onChange }: { role: DashboardRole; theme: DashboardTheme; onChange: (next: DashboardTheme) => void }) {
  const s = useErpScreen("dashk");
  const meta = DASHBOARD_ROLE_META[role];
  const roleName = s.tGlobal(meta.labelKey, meta.label);
  const col = theme.color;
  const set = (patch: Partial<DashboardTheme>) => onChange({ ...theme, ...patch });
  const isPreset = DASHBOARD_THEME_PRESETS.some((p) => p.color === col);

  const heroes: Array<{ id: DashboardHeroStyle; label: string; bg: string; extra?: CSSProperties }> = [
    { id: "grad", label: s.t("th.hero_grad", "Gradient"), bg: `linear-gradient(115deg,#0b1f4d,${col})` },
    { id: "solid", label: s.t("th.hero_solid", "Solid"), bg: col },
    { id: "light", label: s.t("th.hero_light", "Light"), bg: "#fff", extra: { border: "1px solid #e2e8f0", borderTop: `4px solid ${col}` } }
  ];
  const cards: Array<{ id: DashboardCardStyle; label: string; bg: string; extra?: CSSProperties }> = [
    { id: "fill", label: s.t("th.cards_fill", "Coloured"), bg: "linear-gradient(90deg,#2563eb 33%,#059669 33% 66%,#ea580c 66%)" },
    { id: "line", label: s.t("th.cards_line", "White + line"), bg: "#fff", extra: { border: "1px solid #e2e8f0", borderTop: "4px solid #2563eb" } },
    { id: "mono", label: s.t("th.cards_mono", "One colour"), bg: col }
  ];

  return (
    <section className="dk-c dk-th" data-testid="dashboard-theme-card">
      <h3>
        {s.t("th.title", "Design & colour")}
        <small>{s.t("th.only_this", "this dashboard only")}</small>
      </h3>
      <p className="dk-note">{s.t("th.help", "Main colour of the {role} dashboard: top band, buttons and highlights.").replace("{role}", roleName)}</p>

      <div className="dk-th-sw" role="radiogroup" aria-label={s.t("th.main_colour", "Main colour")}>
        {DASHBOARD_THEME_PRESETS.map((p) => {
          const name = s.t(`th.c.${p.id}`, p.name);
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.color === col}
              aria-label={name}
              title={name}
              className={p.color === col ? "on" : ""}
              style={{ background: p.color }}
              onClick={() => set({ color: p.color })}
              data-testid={`dashboard-theme-color-${p.id}`}
            />
          );
        })}
        <label className={`dk-th-own${isPreset ? "" : " on"}`} title={s.t("th.own_colour", "Own colour")}>
          <input
            type="color"
            aria-label={s.t("th.own_colour", "Own colour")}
            value={col}
            onChange={(e) => set({ color: e.target.value.toLowerCase() })}
            data-testid="dashboard-theme-own-color"
          />
        </label>
      </div>

      <b className="dk-th-lb" id={`dk-th-hero-${role}`}>{s.t("th.hero", "Top band style")}</b>
      <div className="dk-th-opt" role="radiogroup" aria-labelledby={`dk-th-hero-${role}`}>
        {heroes.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={theme.hero === x.id} className={theme.hero === x.id ? "on" : ""} onClick={() => set({ hero: x.id })} data-testid={`dashboard-theme-hero-${x.id}`}>
            <i style={{ background: x.bg, ...x.extra }} aria-hidden />
            {x.label}
          </button>
        ))}
      </div>

      <b className="dk-th-lb" id={`dk-th-cards-${role}`}>{s.t("th.cards", "Number cards")}</b>
      <div className="dk-th-opt" role="radiogroup" aria-labelledby={`dk-th-cards-${role}`}>
        {cards.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={theme.cards === x.id} className={theme.cards === x.id ? "on" : ""} onClick={() => set({ cards: x.id })} data-testid={`dashboard-theme-cards-${x.id}`}>
            <i style={{ background: x.bg, ...x.extra }} aria-hidden />
            {x.label}
          </button>
        ))}
      </div>
    </section>
  );
}
