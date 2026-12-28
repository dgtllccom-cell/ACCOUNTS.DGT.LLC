import { Metadata } from "next";
import { BankNameMaster } from "@/features/settings/components/bank-name-master";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings — Bank Names" };

export default function BankNamesSettingsPage() {
  return (
    <div className="min-h-screen bg-slate-50/50 p-4 dark:bg-slate-950/50 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-screen-xl"><BankNameMaster /></div>
    </div>
  );
}
