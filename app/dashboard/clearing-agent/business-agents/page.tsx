import { Metadata } from "next";
import { requireErpSession } from "@/lib/auth/session";
import { BusinessAgentRegister } from "@/features/business-agents/business-agent-register";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Business Agent Register — Clearing Agent" };

export default async function BusinessAgentsPage() {
  await requireErpSession();
  return (
    <div className="min-h-screen bg-slate-50/50 p-4 dark:bg-slate-950/50 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-screen-2xl"><BusinessAgentRegister /></div>
    </div>
  );
}
