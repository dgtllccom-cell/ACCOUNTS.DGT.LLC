import type { LucideIcon } from "lucide-react";
import { DemoBigFigure, DemoCard } from "@/components/design/demo-kit";

/** Demo-kit card: coloured icon tile + label, big figure. */
export function StatCard({ label, value, icon: Icon, color }: { label: string; value: string; icon: LucideIcon; color?: string }) {
  return (
    <DemoCard title={label} icon={<Icon aria-hidden />} color={color}>
      <DemoBigFigure value={value} />
    </DemoCard>
  );
}
