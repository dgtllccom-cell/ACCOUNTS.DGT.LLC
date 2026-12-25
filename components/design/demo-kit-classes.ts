/** Button / tab classes of the demo design kit — plain strings, safe in server and client components. */
import { cn } from "@/lib/utils";

export const demoGhostBtn =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-white/30 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20 cursor-pointer disabled:opacity-50";
export const demoWhiteBtn =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-white px-3 text-xs font-bold text-indigo-800 shadow-xs hover:bg-white/90 cursor-pointer disabled:opacity-50";
export const demoNewBtn =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-gradient-to-b from-green-500 to-green-600 px-3.5 text-xs font-extrabold text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.7),inset_0_1px_0_rgba(255,255,255,0.3)] hover:from-green-600 hover:to-green-700 cursor-pointer disabled:opacity-50";
export const demoTabClass = (on: boolean) =>
  cn("inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition", on ? "bg-white text-slate-900" : "text-white/85 hover:bg-white/15");


/** Button on a DemoListBar (gradient bar above a table). */
export const demoListBtn =
  "inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-white/[0.08] px-3 text-xs font-bold text-white hover:bg-white/20 cursor-pointer disabled:opacity-50";
/** Input / select sitting on the coloured top bar. */
export const demoInput =
  "h-8 rounded-[9px] border-0 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60";
export const demoSelect =
  "h-8 rounded-[9px] border-0 bg-white px-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-white/60 cursor-pointer";
