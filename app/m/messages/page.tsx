import { redirect } from "next/navigation";
import { getCurrentErpSession } from "@/lib/auth/session";
import { MobileMessagesShell } from "@/features/mobile-messages/components/mobile-messages-shell";

export const dynamic = "force-dynamic";

/** The small phone app: WhatsApp and Email only, same user ID and password as the ERP. */
export default async function MobileMessagesPage() {
  const session = await getCurrentErpSession();
  if (!session) redirect("/m/messages/login");

  const canWhatsApp = session.isSuperAdmin || session.permissions.includes("whatsapp:read");

  return <MobileMessagesShell session={session} lang={session.preferredLanguage ?? "en"} canWhatsApp={canWhatsApp} />;
}
