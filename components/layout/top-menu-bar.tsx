"use client";

/**
 * Top menu bar (Settings → Menu position = "Top menu"). The SAME menu as the side menu — same list (DAMAN_SIDEBAR_ITEMS),
 * same role / permission filter, same translated labels and active-page logic (all imported from the side menu) — laid
 * out as one row of groups; a group opens a drop-down with its pages in columns under sub-headings. Groups that do not
 * fit go into a "More" drop-down at the end (measured on resize and on language change). Esc / outside click closes.
 * Shown only on desktop widths (lg+); phones and tablets keep the side drawer.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { cn } from "@/lib/utils";
import { fitMenuGroups } from "@/lib/ui/menu-layout-model";
import {
  hasActiveSidebarDescendant,
  isSidebarPathActive,
  sidebarMenuLabel,
  sidebarMenuPath,
  visibleSidebarMenu,
  type SidebarMenuItem,
} from "@/components/layout/digital-dock-premium-sidebar";

type Entry = { kind: "head"; label: string; level: 1 | 2 | 3 } | { kind: "link"; label: string; href: string; red?: boolean };

/** A group's pages as one flat list: sub-groups become sub-headings above their pages (any depth). */
function groupEntries(item: SidebarMenuItem, level: 1 | 2 | 3 = 2): Entry[] {
  const out: Entry[] = [];
  const red = item.key === "settings-menu";
  const walk = (list: Array<{ label: string; href?: string; children?: any[] }>, depth: 1 | 2 | 3) => {
    for (const c of list) {
      if (c.children?.length) {
        out.push({ kind: "head", label: c.label, level: depth });
        if (c.href) out.push({ kind: "link", label: c.label, href: c.href, red });
        walk(c.children, Math.min(3, depth + 1) as 1 | 2 | 3);
      } else if (c.href) out.push({ kind: "link", label: c.label, href: c.href, red });
    }
  };
  walk(item.children ?? [], level);
  return out;
}

const columnsFor = (links: number) => (links > 24 ? 3 : links > 10 ? 2 : 1);

export function TopMenuBar({
  lang,
  roles,
  permissions,
  isShippingScoped,
  operationalDomains,
  ledgerVisibility,
  canViewFinancials,
}: {
  lang: SupportedLanguage;
  roles: string[] | null;
  permissions: string[] | null;
  isShippingScoped?: boolean;
  operationalDomains?: ("business" | "shipping" | "both")[];
  ledgerVisibility?: "scoped" | "shipping_only" | "full";
  canViewFinancials?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const menuPath = sidebarMenuPath(pathname, searchParams);
  const label = useCallback((s: string) => sidebarMenuLabel(lang, s), [lang]);

  const groups = useMemo(
    () =>
      visibleSidebarMenu(roles, permissions, { isShippingScoped, operationalDomains, ledgerVisibility, canViewFinancials }).filter(
        (g) => g.href || g.children?.length
      ),
    [roles, permissions, isShippingScoped, operationalDomains, ledgerVisibility, canViewFinancials]
  );

  const [open, setOpen] = useState<string | null>(null);
  const [visible, setVisible] = useState<number>(groups.length);
  const [shift, setShift] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreMeasureRef = useRef<HTMLSpanElement>(null);
  const ddRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // "More" overflow: measure every group's natural width in a hidden copy of the row, keep as many as fit.
  const fit = useCallback(() => {
    const row = rowRef.current, meas = measureRef.current;
    if (!row || !meas) return;
    const widths = Array.from(meas.children)
      .filter((el) => (el as HTMLElement).dataset.g)
      .map((el) => (el as HTMLElement).getBoundingClientRect().width + 2);
    const moreW = (moreMeasureRef.current?.getBoundingClientRect().width ?? 80) + 8;
    setVisible(fitMenuGroups(widths, row.clientWidth, moreW));
  }, []);
  useLayoutEffect(() => {
    fit();
  }, [fit, groups, lang]);
  useEffect(() => {
    const row = rowRef.current;
    if (!row || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(row);
    if (measureRef.current) ro.observe(measureRef.current);
    // web fonts change label widths after first paint
    void (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready.then(() => fit());
    return () => ro.disconnect();
  }, [fit]);

  const close = useCallback((focusKey?: string | null) => {
    setOpen(null);
    if (focusKey) buttonRefs.current[focusKey]?.focus();
  }, []);

  // route change closes; Esc closes (focus back to its button); outside click closes
  useEffect(() => setOpen(null), [menuPath]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(open);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onBlur = () => setOpen(null);
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [open, close]);

  // a drop-down opens toward the reading side (from its button's start edge); if it would leave the screen it is slid back in
  useLayoutEffect(() => {
    setShift(0);
  }, [open]);
  useLayoutEffect(() => {
    const dd = ddRef.current;
    if (!open || !dd || shift !== 0) return;
    const r = dd.getBoundingClientRect();
    const min = 8, max = window.innerWidth - 8;
    let dx = 0;
    if (r.right > max) dx = max - r.right;
    if (r.left + dx < min) dx = min - r.left;
    if (Math.abs(dx) > 0.5) setShift(dx);
  }, [open, shift]);

  const shown = groups.slice(0, visible);
  const hidden = groups.slice(visible);
  const moreActive = hidden.some((g) => hasActiveSidebarDescendant(g, menuPath));

  const toggle = (key: string) => setOpen((cur) => (cur === key ? null : key));
  const onButtonKey = (key: string) => (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(key);
      requestAnimationFrame(() => ddRef.current?.querySelector<HTMLElement>("a[href]")?.focus());
    }
  };

  const renderEntries = (entries: Entry[], indent = 0) =>
    entries.map((e, i) =>
      e.kind === "head" ? (
        <b
          key={`h${i}${e.label}`}
          className="block break-after-avoid px-2 pb-1 pt-2.5 text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400"
          style={{ paddingInlineStart: 8 + indent + (e.level - 2) * 10 }}
        >
          {label(e.label)}
        </b>
      ) : (
        <Link
          key={`l${i}${e.href}`}
          href={e.href as never}
          onClick={() => setOpen(null)}
          aria-current={isSidebarPathActive(e.href, menuPath) ? "page" : undefined}
          className={cn(
            "block break-inside-avoid rounded-lg px-2 py-[7px] text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500",
            e.red ? "text-red-600 hover:bg-red-50 dark:text-red-400" : "text-slate-900 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-100 dark:hover:bg-slate-800",
            isSidebarPathActive(e.href, menuPath) && "bg-blue-50 text-blue-700 dark:bg-slate-800 dark:text-white"
          )}
          style={indent ? { paddingInlineStart: 8 + indent } : undefined}
        >
          {label(e.label)}
        </Link>
      )
    );

  const groupButtonClass = (active: boolean, isOpen: boolean) =>
    cn(
      "flex h-11 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-2.5 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500",
      active || isOpen
        ? "border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-300"
        : "border-transparent text-slate-700 hover:border-blue-700/60 hover:bg-slate-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-900",
      isOpen && "bg-slate-50 dark:bg-slate-900"
    );

  const dropdown = (id: string, entries: Entry[], cols: number, wide?: boolean, end?: boolean) => (
    <div
      ref={ddRef}
      id={id}
      role="region"
      className={cn(
        "absolute top-full z-50 max-h-[70vh] overflow-auto rounded-b-2xl border border-slate-200 bg-white p-3 text-start shadow-[0_18px_40px_rgba(15,23,42,.16)] animate-in fade-in duration-100 dark:border-slate-800 dark:bg-slate-950",
        end ? "end-0" : "start-0",
        wide ? "w-[min(900px,94vw)]" : "min-w-[260px] max-w-[min(880px,92vw)]"
      )}
      style={{ columns: `${cols} 230px`, columnGap: 18, transform: shift ? `translateX(${shift}px)` : undefined, width: wide ? undefined : cols > 1 ? `min(${cols * 262}px, 92vw)` : undefined }}
    >
      {entries.length ? renderEntries(entries) : null}
    </div>
  );

  const brand = (
    <Link href="/dashboard" className="me-1.5 flex shrink-0 items-center gap-2.5 border-e border-slate-200 py-1.5 pe-3.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-800">
      <img src="/assets/dgt-icon.svg" alt="" className="h-7 w-7 rounded-lg object-contain" />
      <span className="text-[14px] font-extrabold text-slate-900 dark:text-white">DGT LLC</span>
      <span className="sr-only">{translateHeader(lang, "ERP SYSTEM")}</span>
    </Link>
  );

  const groupItem = (g: SidebarMenuItem, forMeasure = false) => {
    const active = g.href ? isSidebarPathActive(g.href, menuPath) : hasActiveSidebarDescendant(g, menuPath);
    if (!g.children?.length) {
      return (
        <div key={g.key} data-g={forMeasure ? "1" : undefined} className="relative">
          {forMeasure ? (
            <span className={groupButtonClass(false, false)}>{label(g.label)}</span>
          ) : (
            <Link href={(g.href || "/dashboard") as never} aria-current={active ? "page" : undefined} className={groupButtonClass(active, false)}>
              {label(g.label)}
            </Link>
          )}
        </div>
      );
    }
    if (forMeasure) {
      return (
        <div key={g.key} data-g="1">
          <span className={groupButtonClass(false, false)}>
            {label(g.label)}
            <ChevronDown className="h-3.5 w-3.5" />
          </span>
        </div>
      );
    }
    const entries = groupEntries(g);
    const isOpen = open === g.key;
    const ddId = `tm-dd-${g.key}`;
    return (
      <div key={g.key} className="relative">
        <button
          ref={(el) => {
            buttonRefs.current[g.key] = el;
          }}
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? ddId : undefined}
          aria-haspopup="true"
          onClick={() => toggle(g.key)}
          onKeyDown={onButtonKey(g.key)}
          className={groupButtonClass(active, isOpen)}
        >
          {label(g.label)}
          <ChevronDown className={cn("h-3.5 w-3.5 opacity-60 transition-transform", isOpen && "rotate-180")} aria-hidden />
        </button>
        {isOpen ? dropdown(ddId, entries, columnsFor(entries.filter((e) => e.kind === "link").length)) : null}
      </div>
    );
  };

  const moreEntries: Entry[] = hidden.flatMap((g) =>
    g.children?.length ? [{ kind: "head", label: g.label, level: 1 } as Entry, ...groupEntries(g, 2).map((e) => (e.kind === "head" ? { ...e, level: 3 as const } : e))] : g.href ? [{ kind: "link", label: g.label, href: g.href } as Entry] : []
  );

  return (
    <nav ref={navRef} aria-label={t(lang, "nav.main_menu", "Main menu")} data-testid="top-menu-bar" className="relative border-t border-slate-200/80 bg-white px-3 dark:border-slate-800 dark:bg-slate-950 lg:px-4">
      <div className="flex items-stretch">
        {brand}
        <div ref={rowRef} className="flex min-w-0 flex-1 items-stretch gap-0.5">
          {shown.map((g) => groupItem(g))}
          {hidden.length ? (
            <div className="relative ms-auto">
              <button
                ref={(el) => {
                  buttonRefs.current.__more = el;
                }}
                type="button"
                aria-expanded={open === "__more"}
                aria-controls={open === "__more" ? "tm-dd-more" : undefined}
                aria-haspopup="true"
                onClick={() => toggle("__more")}
                onKeyDown={onButtonKey("__more")}
                className={groupButtonClass(moreActive, open === "__more")}
                data-testid="top-menu-more"
              >
                {t(lang, "nav.top_more", "More")}
                <ChevronDown className={cn("h-3.5 w-3.5 opacity-60 transition-transform", open === "__more" && "rotate-180")} aria-hidden />
              </button>
              {open === "__more" ? dropdown("tm-dd-more", moreEntries, 3, true, true) : null}
            </div>
          ) : null}
        </div>
      </div>
      {/* hidden copy of the row, used only to measure natural widths for the "More" overflow */}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute start-0 top-0 flex h-0 w-max overflow-hidden whitespace-nowrap">
        {groups.map((g) => groupItem(g, true))}
        <span ref={moreMeasureRef} className={groupButtonClass(false, false)}>
          {t(lang, "nav.top_more", "More")}
          <ChevronDown className="h-3.5 w-3.5" />
        </span>
      </div>
    </nav>
  );
}
