"use client";

/** A branch code that opens the country, branch and currency it stands for. */
export function BranchCodeCard({ code, rows }: { code: string; rows: Array<[string, string | null | undefined]> }) {
  return (
    <details className="relative inline-block text-start" onClick={(e) => e.stopPropagation()}>
      <summary className="cursor-pointer list-none rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
        <bdi dir="ltr">{code}</bdi>
      </summary>
      <div className="absolute start-0 top-full z-30 mt-1 min-w-[200px] space-y-1 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] shadow-xl dark:border-slate-700 dark:bg-slate-900">
        {rows.map(([label, value]) => (value ? (
          <div key={label} className="flex justify-between gap-3">
            <span className="text-slate-400">{label}</span>
            <span className="font-semibold text-slate-800 dark:text-slate-100">{value}</span>
          </div>
        ) : null))}
      </div>
    </details>
  );
}
