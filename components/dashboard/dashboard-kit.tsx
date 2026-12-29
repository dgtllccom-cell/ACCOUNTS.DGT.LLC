"use client";

/**
 * Dashboard kit — building blocks shared by the four role dashboards (contract + how to add a widget: lib/dashboard/layout.ts).
 *
 *   <DashboardRoot role theme>  root wrapper: saved Design & colour (--rc, top band + number card style), direction, the kit's CSS
 *   <DashboardGrid role config renderers>   draws the saved blocks in saved order / width / visibility (3 → 2 → 1 columns)
 *   <DashCard size title sub>   one block (white card, title line with a small note on the end side)
 *   <KpiCards> <FinCards> <MonthBars> <Donut> <Pipeline> <StatusPill> <DashRow> <QuickLinks>   block bodies
 *
 * Display only: every number is passed in by the page from the live records. Labels come from lib/i18n/ui.ts.
 */

import React from "react";
import Link from "next/link";
import type { Route } from "next";
import "./dashboard-kit.css";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import { DASHBOARD_ROLE_META, defaultTheme, visibleWidgets, type DashboardLayoutConfig, type DashboardTheme, type DashboardRole, type WidgetSize } from "@/lib/dashboard/layout";

/** Text colour that stays readable on the main colour (white on dark colours, ink on very light own colours). */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#ffffff";
  const [r, g, b] = m.slice(1).map((x) => {
    const c = parseInt(x, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#0f172a" : "#ffffff";
}

/**
 * Root of every role dashboard and settings page. `theme` = the role's saved "Design & colour" (config.theme):
 * --rc main colour, dk-hero-<grad|solid|light> top band style, dk-cards-<fill|line|mono> number card style.
 */
export function DashboardRoot({ role, children, className, testId, theme }: { role: DashboardRole; children: React.ReactNode; className?: string; testId?: string; theme?: DashboardTheme | null }) {
  const s = useErpScreen("dashk");
  const th = theme ?? defaultTheme(role);
  const color = th.color || DASHBOARD_ROLE_META[role].color;
  return (
    <div
      className={`dk dk-hero-${th.hero} dk-cards-${th.cards}${className ? ` ${className}` : ""}`}
      dir={s.dir}
      data-testid={testId}
      data-theme-hero={th.hero}
      data-theme-cards={th.cards}
      style={{ ["--rc" as string]: color, ["--rc-ink" as string]: inkOn(color) }}
    >
      {children}
    </div>
  );
}

/** Live-data error banner: the reader sees a message in their language; the technical reason stays out of sight (data-detail). */
export function DashError({ detail }: { detail: string | null | undefined }) {
  const s = useErpScreen("dashk");
  if (!detail) return null;
  return <div className="dk-err" role="alert" data-detail={detail}>{s.t("load_error", "Live figures could not be loaded right now — the blocks show 0 until the next refresh.")}</div>;
}

export type WidgetRenderers = Partial<Record<string, (size: WidgetSize) => React.ReactNode>>;

export function DashboardGrid({ role, config, renderers }: { role: DashboardRole; config: DashboardLayoutConfig; renderers: WidgetRenderers }) {
  const s = useErpScreen("dashk");
  const items = visibleWidgets(role, config).filter((w) => renderers[w.def.id]);
  return (
    <div className="dk-g" data-testid="dashboard-grid">
      {items.length ? (
        items.map(({ def, size }) => <React.Fragment key={def.id}>{renderers[def.id]!(size)}</React.Fragment>)
      ) : (
        <section className="dk-c dk-w3">
          <h3>{s.t("nothing_title", "Nothing selected")}</h3>
          <p className="dk-note">{s.t("nothing_body", "Every block is switched off. Open Dashboard settings to choose what to show.")}</p>
        </section>
      )}
    </div>
  );
}

export function DashCard({ size, title, sub, children, testId }: { size: WidgetSize; title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <section className={`dk-c dk-w${size}`} data-testid={testId}>
      <h3>
        {title}
        {sub ? <small>{sub}</small> : null}
      </h3>
      {children}
    </section>
  );
}

export function KpiCards({ items }: { items: Array<{ value: React.ReactNode; label: React.ReactNode; note?: React.ReactNode; color: string; href?: string }> }) {
  return (
    <div className="dk-k" data-n={Math.min(items.length, 6)} style={{ ["--n" as string]: Math.min(items.length, 6) }}>
      {items.map((x, i) => {
        const body = (
          <>
            <b>{x.value}</b>
            <span>{x.label}</span>
            {x.note ? <small>{x.note}</small> : null}
          </>
        );
        return x.href ? (
          <Link key={i} href={x.href as Route} className="dk-kc" style={{ ["--kc" as string]: x.color }}>{body}</Link>
        ) : (
          <div key={i} className="dk-kc" style={{ ["--kc" as string]: x.color }}>{body}</div>
        );
      })}
    </div>
  );
}

export function FinCards({ items }: { items: Array<{ label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; color: string }> }) {
  return (
    <div className="dk-f" data-n={Math.min(items.length, 6)} style={{ ["--n" as string]: Math.min(items.length, 6) }}>
      {items.map((x, i) => (
        <div key={i} className="dk-fc" style={{ ["--fc" as string]: x.color }}>
          <small>{x.label}</small>
          <b>{x.value}</b>
          {x.note ? <i>{x.note}</i> : null}
        </div>
      ))}
    </div>
  );
}

/** Two bars per month (e.g. sales / purchase), heights relative to the largest value. */
export function MonthBars({ months, a, b, titleOf }: {
  months: Array<{ label: string; a: number; b: number }>;
  a: { label: React.ReactNode; color: string };
  b: { label: React.ReactNode; color: string };
  titleOf?: (m: { label: string; a: number; b: number }) => string;
}) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.a, m.b)));
  return (
    <>
      <div className="dk-ch">
        {months.map((m, i) => (
          <div key={i} title={titleOf?.(m)}>
            <i style={{ height: `${(Math.max(0, m.a) / max) * 100}%`, background: a.color }} />
            <i style={{ height: `${(Math.max(0, m.b) / max) * 100}%`, background: b.color }} />
            <em>{m.label}</em>
          </div>
        ))}
      </div>
    </>
  );
}

export function Legend({ items }: { items: Array<{ label: React.ReactNode; color: string }> }) {
  return (
    <div className="dk-lg">
      {items.map((x, i) => (
        <span key={i} style={{ ["--lc" as string]: x.color }}>{x.label}</span>
      ))}
    </div>
  );
}

const DONUT_COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#7c3aed", "#db2777", "#0891b2", "#ea580c", "#64748b"];

export function Donut({ items, center, empty }: { items: Array<{ label: string; value: number }>; center: React.ReactNode; empty: React.ReactNode }) {
  const list = items.filter((x) => x.value > 0);
  const total = list.reduce((s, x) => s + x.value, 0);
  if (!total) return <p className="dk-empty">{empty}</p>;
  let acc = 0;
  const grad = list
    .map((x, i) => {
      const from = (acc / total) * 360;
      acc += x.value;
      return `${DONUT_COLORS[i % DONUT_COLORS.length]} ${from}deg ${(acc / total) * 360}deg`;
    })
    .join(",");
  return (
    <div className="dk-dn">
      <div className="ring" style={{ background: `conic-gradient(${grad})` }}>
        <b>{center}</b>
      </div>
      <div style={{ flex: 1, minWidth: 150 }}>
        {list.map((x, i) => (
          <div key={x.label + i} className="dk-row">
            <span><i className="dk-dot" style={{ ["--d" as string]: DONUT_COLORS[i % DONUT_COLORS.length] }} />{x.label}</span>
            <b>{Math.round((x.value / total) * 100)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Pipeline({ stages }: { stages: Array<{ label: React.ReactNode; value: number; color: string; display?: React.ReactNode }> }) {
  const total = stages.reduce((s, x) => s + Math.max(0, x.value), 0);
  return (
    <>
      <div className="dk-pl">
        {total > 0 && stages.map((x, i) => <i key={i} style={{ width: `${(Math.max(0, x.value) / total) * 100}%`, background: x.color }} />)}
      </div>
      <div className="dk-pll">
        {stages.map((x, i) => (
          <div key={i} style={{ ["--d" as string]: x.color }}>
            <small>{x.label}</small>
            <b>{x.display ?? x.value.toLocaleString("en-US")}</b>
          </div>
        ))}
      </div>
    </>
  );
}

const PILL: Record<string, [string, string]> = {
  blue: ["#dbeafe", "#1d4ed8"], amber: ["#fef3c7", "#92400e"], orange: ["#ffedd5", "#9a3412"], green: ["#dcfce7", "#166534"], grey: ["#f1f5f9", "#334155"], red: ["#fee2e2", "#991b1b"]
};
export function StatusPill({ tone = "grey", children }: { tone?: keyof typeof PILL | string; children: React.ReactNode }) {
  const [bg, fg] = PILL[tone] ?? PILL.grey;
  return <span className="dk-st" style={{ ["--sb" as string]: bg, ["--sc" as string]: fg }}>{children}</span>;
}

export function DashRow({ dot, children, end }: { dot?: string; children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="dk-row">
      <span>
        {dot ? <i className="dk-dot" style={{ ["--d" as string]: dot }} /> : null}
        <span>{children}</span>
      </span>
      {end}
    </div>
  );
}

export function QuickLinks({ items }: { items: Array<{ label: React.ReactNode; href: string }> }) {
  return (
    <div className="dk-q">
      {items.map((x, i) => (
        <Link key={i} href={x.href as Route}>
          {x.label} <span aria-hidden className="rtl:rotate-180 inline-block">→</span>
        </Link>
      ))}
    </div>
  );
}

/**
 * Short money in the reader's language: "USD 1.81M" (en) · "USD 1.81 ملین" (ur) · "USD 247.9 هزار" (fa) …
 * Unit words come from lib/i18n/ui.ts (dashk.unit_thousand / _million / _billion); the currency code stays as entered.
 */
export function shortMoney(v: number, cur?: string | null, lang: string = "en"): string {
  const a = Math.abs(v);
  const unit = (key: string, en: string, n: string) => (lang === "en" ? `${n}${en}` : `${n} ${t(lang, key, en)}`);
  const s =
    a >= 1e9 ? unit("dashk.unit_billion", "B", (a / 1e9).toFixed(2))
    : a >= 1e6 ? unit("dashk.unit_million", "M", (a / 1e6).toFixed(2))
    : a >= 1e3 ? unit("dashk.unit_thousand", "K", (a / 1e3).toFixed(1))
    : Math.round(a).toLocaleString("en-US");
  return `${cur ? `${cur} ` : ""}${v < 0 ? "-" : ""}${s}`;
}
export const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
