"use client";

import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

/** Link from the classic Transfer Payment page back to the board design. */
export function BoardSwitchLink({ href }: { href: string }) {
  const s = useErpScreen("tpb");
  return (
    <div dir={s.dir} className="mb-2 flex justify-end">
      <Link href={href as any} data-testid="tpb-board-link"
        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
        <LayoutGrid className="h-3.5 w-3.5" />{s.t("board_view", "Board view")}
      </Link>
    </div>
  );
}
