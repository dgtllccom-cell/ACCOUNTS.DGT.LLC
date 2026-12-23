"use client";

/**
 * StepForm — design-only "step by step / one page" shell for existing multi-section forms.
 *
 * Every section stays mounted (only hidden with CSS in step mode), so the form's own state,
 * validation, formulas and save logic are untouched. Wrap each existing section in <StepPane index={i}>.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

type Mode = "steps" | "all";
type Ctx = { mode: Mode; cur: number };
const StepCtx = createContext<Ctx>({ mode: "all", cur: 0 });

export type StepDef = { title: string; hint?: string };

export function StepForm({
  steps,
  children,
  storageKey,
  className,
}: {
  steps: StepDef[];
  children: ReactNode;
  storageKey: string;
  className?: string;
}) {
  const s = useErpScreen("stepform");
  const [mode, setMode] = useState<Mode>("steps");
  const [cur, setCur] = useState(0);
  const n = steps.length;

  useEffect(() => {
    try {
      const v = localStorage.getItem(`stepform:${storageKey}`);
      if (v === "all" || v === "steps") setMode(v);
    } catch {
      /* storage unavailable */
    }
  }, [storageKey]);

  const pickMode = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem(`stepform:${storageKey}`, m);
    } catch {
      /* storage unavailable */
    }
  };
  const go = (i: number) => setCur(Math.max(0, Math.min(n - 1, i)));
  const pct = mode === "all" ? 100 : ((cur + 1) / n) * 100;

  return (
    <StepCtx.Provider value={{ mode, cur }}>
      <div className={className} dir={s.dir}>
        <div className="mb-3 rounded-xl border border-slate-200 bg-white px-3 pt-3 pb-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <ol className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-1">
              {steps.map((st, i) => {
                const on = mode === "steps" && i === cur;
                const done = mode === "steps" && i < cur;
                return (
                  <li key={i} className="flex flex-auto shrink-0 items-center gap-1 last:flex-none">
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === "all") {
                          document.querySelector(`[data-step-pane="${storageKey}-${i}"]`)?.firstElementChild?.scrollIntoView({ behavior: "smooth", block: "start" });
                        } else go(i);
                      }}
                      className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-start hover:bg-slate-50"
                    >
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-xs font-extrabold ${
                          on
                            ? "border-blue-600 bg-blue-600 text-white ring-4 ring-blue-100"
                            : done
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300 bg-white text-slate-500"
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                      </span>
                      <span className="hidden sm:block">
                        <span className={`block whitespace-nowrap text-[12.5px] font-bold ${on ? "text-blue-700" : "text-slate-700"}`}>{st.title}</span>
                        {st.hint ? <span className="block whitespace-nowrap text-[11px] text-slate-400">{st.hint}</span> : null}
                      </span>
                    </button>
                    {i < n - 1 ? <span className="mx-1 h-0.5 min-w-[12px] flex-1 rounded bg-slate-200" /> : null}
                  </li>
                );
              })}
            </ol>
            <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => pickMode("steps")}
                className={`rounded-md px-2.5 py-1 text-xs font-bold ${mode === "steps" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                {s.t("step_by_step", "Step by step")}
              </button>
              <button
                type="button"
                onClick={() => pickMode("all")}
                className={`rounded-md px-2.5 py-1 text-xs font-bold ${mode === "all" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                {s.t("one_page", "One page")}
              </button>
            </div>
          </div>
          <div className="mt-1 h-[3px] overflow-hidden rounded bg-slate-100">
            <div className="h-full bg-gradient-to-r from-blue-600 to-emerald-600 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {children}

        {mode === "steps" ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="me-auto text-xs font-bold text-slate-500">
              {s.t("step_of", "Step {n} of {total}").replace("{n}", String(cur + 1)).replace("{total}", String(n))} · {steps[cur]?.title}
            </span>
            <button
              type="button"
              disabled={cur === 0}
              onClick={() => go(cur - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" /> {s.t("back", "Back")}
            </button>
            <button
              type="button"
              disabled={cur === n - 1}
              onClick={() => go(cur + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 disabled:opacity-40"
            >
              {s.t("next", "Next")} <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          </div>
        ) : null}
      </div>
    </StepCtx.Provider>
  );
}

/** One section of a StepForm. In "one page" mode it is transparent (display: contents). */
export function StepPane({ index, children, paneKey, wide }: { index: number; children: ReactNode; paneKey: string; wide?: boolean }) {
  const { mode, cur } = useContext(StepCtx);
  if (mode === "all") {
    return (
      <div className="contents" data-step-pane={`${paneKey}-${index}`}>
        {children}
      </div>
    );
  }
  return (
    <div className={index === cur ? "col-span-full" : "hidden"} data-step-pane={`${paneKey}-${index}`}>
      <div className={wide ? "w-full" : "mx-auto w-full max-w-4xl"}>{children}</div>
    </div>
  );
}
