"use client";

/**
 * Settings → "Menu position" card: the whole ERP's main menu on the SIDE (as before) or as a TOP menu bar with drop-downs.
 * Super Admin only; saves at once (PUT /api/erp/admin/menu-layout) and refreshes the page so the shell switches.
 * Self-contained — used on the four Dashboard … Setting pages and the Settings hub.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { cn } from "@/lib/utils";
import { MENU_POSITIONS, isMenuPosition, type MenuPosition } from "@/lib/ui/menu-layout-model";

function Sketch({ kind }: { kind: MenuPosition }) {
  // mini drawing of the layout: coloured menu block + dashed page area
  return kind === "side" ? (
    <div aria-hidden className="grid h-[84px] grid-cols-[28%_1fr] gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-900">
      <b className="rounded bg-blue-700/85" />
      <span className="rounded border border-dashed border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950" />
    </div>
  ) : (
    <div aria-hidden className="grid h-[84px] grid-rows-[14px_1fr] gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-900">
      <b className="flex gap-[3px] rounded bg-blue-700/85 p-[3px]">
        <i className="w-[16%] rounded-sm bg-white/60" />
        <i className="w-[16%] rounded-sm bg-white/60" />
        <i className="w-[16%] rounded-sm bg-white/60" />
      </b>
      <span className="rounded border border-dashed border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950" />
    </div>
  );
}

export function MenuPositionCard({ initial, className }: { initial?: MenuPosition; className?: string }) {
  const s = useErpScreen("menupos");
  const router = useRouter();
  const [position, setPosition] = useState<MenuPosition | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (initial) return;
    let alive = true;
    fetch("/api/erp/admin/menu-layout", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (alive) setPosition(isMenuPosition(j?.data?.position) ? j.data.position : "side");
      })
      .catch(() => alive && setPosition("side"));
    return () => {
      alive = false;
    };
  }, [initial]);

  useEffect(() => {
    if (!toast) return;
    const h = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(h);
  }, [toast]);

  const choose = async (next: MenuPosition) => {
    if (busy || next === position) return;
    const before = position;
    setPosition(next);
    setBusy(true);
    try {
      const res = await fetch("/api/erp/admin/menu-layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: next }),
      });
      if (!res.ok) throw Object.assign(new Error("save"), { status: res.status });
      setToast({ ok: true, text: s.t("saved", "Menu position saved") });
      router.refresh();
    } catch (e) {
      setPosition(before);
      const status = (e as { status?: number }).status;
      setToast({ ok: false, text: status === 401 || status === 403 ? s.t("forbidden", "Only the Super Admin can change the menu position.") : s.t("save_failed", "The menu position could not be saved. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  const tiles: Record<MenuPosition, { title: string; desc: string }> = {
    side: { title: s.t("side", "Side menu"), desc: s.t("side_desc", "Menu on the side, groups open below each other") },
    top: { title: s.t("top", "Top menu"), desc: s.t("top_desc", "Menu bar on top, each group opens a drop-down") },
  };

  return (
    <section
      id="menu-position"
      dir={s.dir}
      data-testid="menu-position-card"
      className={cn("flex flex-col gap-2.5 rounded-[14px] border border-slate-200 bg-white px-4 py-3.5 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100", className)}
    >
      <h3 className="m-0 flex flex-wrap items-center gap-2 text-sm font-extrabold">
        {s.t("title", "Menu position")}
        <small className="ms-auto text-[11.5px] font-semibold text-slate-500">{s.t("scope", "whole ERP · all users")}</small>
      </h3>
      <p className="m-0 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{s.t("note", "Side menu as now, or a menu bar on top with drop-down lists. Applies to every user on computer screens; phones keep the side menu.")}</p>
      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2" role="radiogroup" aria-label={s.t("title", "Menu position")}>
        {MENU_POSITIONS.map((p) => {
          const on = position === p;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy || position === null}
              onClick={() => void choose(p)}
              data-testid={`menu-position-${p}`}
              className={cn(
                "flex cursor-pointer flex-col gap-2 rounded-xl bg-white p-2.5 text-start font-extrabold text-slate-900 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default dark:bg-slate-950 dark:text-slate-100",
                on ? "border-2 border-blue-700 bg-blue-50/60 dark:bg-blue-950/30" : "border border-slate-300 hover:border-blue-400 dark:border-slate-700"
              )}
            >
              <Sketch kind={p} />
              <span className="flex items-center gap-2 text-[13px]">
                {tiles[p].title}
                {on ? <span className="ms-auto rounded-full bg-blue-700 px-2 py-0.5 text-[10.5px] font-bold text-white">{s.t("current", "Current")}</span> : null}
              </span>
              <small className="text-[11.5px] font-semibold leading-snug text-slate-500 dark:text-slate-400">{tiles[p].desc}</small>
            </button>
          );
        })}
      </div>
      {busy ? <p className="m-0 text-[11.5px] font-semibold text-slate-500" role="status">{s.t("saving", "Saving…")}</p> : null}
      {toast ? (
        <div
          role="status"
          className={cn("fixed bottom-[18px] start-1/2 z-[99] -translate-x-1/2 rounded-[10px] px-4 py-2.5 text-sm font-extrabold text-white shadow-lg rtl:translate-x-1/2", toast.ok ? "bg-green-600" : "bg-red-600")}
        >
          {toast.text}
        </div>
      ) : null}
    </section>
  );
}
