"use client";

import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";

export type OrderStep = { title: string; locked?: boolean; go: () => void | Promise<void> };

/** One short strip: only the step being worked on shows its name, the others stay small numbers in the same place. */
export function CustomerOrderStepStrip({ steps, active, labels }: { steps: OrderStep[]; active: number; labels: { previous: string; next: string; locked: string } }) {
  const move = (to: number) => steps[to] && !steps[to].locked && void steps[to].go();
  const arrow = "grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-white disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700";
  return (
    <nav aria-label="Steps" data-testid="step-strip" className="mx-auto flex w-full max-w-[400px] items-center gap-1 rounded-full bg-slate-100 p-1 dark:bg-slate-800">
      <button type="button" aria-label={labels.previous} disabled={active === 0} onClick={() => move(active - 1)} className={arrow}><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></button>
      <ol className="m-0 flex min-w-0 flex-1 list-none items-center justify-center gap-1.5 p-0">
        {steps.map((s, i) => {
          const on = i === active, done = i < active;
          return (
            <li key={s.title} className={on ? "min-w-0 flex-1" : "shrink-0"}>
              <button type="button" disabled={s.locked} aria-current={on ? "step" : undefined} aria-label={`${i + 1}. ${s.title}`} title={s.locked ? labels.locked : `${i + 1}. ${s.title}`} onClick={() => move(i)}
                className={`flex h-8 items-center justify-center rounded-full text-xs font-bold transition-colors disabled:cursor-not-allowed ${on ? "w-full gap-2 bg-blue-600 px-3 text-white" : done ? "w-8 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-300" : "w-8 bg-white text-slate-500 hover:text-slate-900 dark:bg-slate-700 dark:text-slate-300"}`}>
                {on ? <><span className="tabular-nums">{i + 1}</span><span className="truncate">{s.title}</span></> : s.locked ? <Lock className="h-3.5 w-3.5" /> : done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" aria-label={labels.next} disabled={active === steps.length - 1 || steps[active + 1]?.locked} onClick={() => move(active + 1)} className={arrow}><ChevronRight className="h-4 w-4 rtl:rotate-180" /></button>
    </nav>
  );
}
