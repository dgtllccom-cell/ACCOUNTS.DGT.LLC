import { BlRecordsRegister } from "@/features/shipping/components/bl-records-register";
import { requireErpSession } from "@/lib/auth/session";
import type { EntryMode } from "@/lib/shipping/transport-entries";

/** Server part shared by the four entry pages: BL, Truck, Air and Train Entry. */
export async function TransportEntryPage({ mode, searchParams }: { mode: EntryMode; searchParams?: Promise<{ status?: string; q?: string; entry?: string }> }) {
  // requireErpSession() redirects unauthenticated users to /auth/login — let it.
  const session = await requireErpSession();
  const params = searchParams ? await searchParams : {};
  return <BlRecordsRegister key={mode} mode={mode} lang={session?.preferredLanguage ?? "en"} initialStatus={params.status} initialQuery={params.q} initialEntry={params.entry} />;
}
