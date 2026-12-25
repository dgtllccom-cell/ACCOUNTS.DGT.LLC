import React from "react";

import { DemoTopBar } from "@/components/design/demo-kit";

/** Report page header on the demo design: thin top bar, subtitle on its second line, actions on the right. */
export function ReportPageHeader({
  title,
  subtitle,
  actions,
  className
}: {
  title: string;
  subtitle?: string | null;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <DemoTopBar
      title={title}
      className={className}
      below={subtitle ? <p className="m-0 text-xs font-medium text-indigo-100">{subtitle}</p> : undefined}
    >
      {actions ? <div className="flex flex-wrap gap-2 [&_a]:text-slate-900 [&_button]:text-slate-900">{actions}</div> : null}
    </DemoTopBar>
  );
}
