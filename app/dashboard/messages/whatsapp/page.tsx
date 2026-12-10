import { requireErpSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { WhatsAppInbox } from "@/features/whatsapp/components/whatsapp-inbox";

export const metadata = {
  title: "WhatsApp Inbox — DGT ERP",
  description: "Team WhatsApp inbox — manage customer conversations scoped to your country and branch"
};

/**
 * Full-width WhatsApp Team Inbox page.
 * Bypasses the standard page padding so the 3-panel layout fills the viewport.
 */
export default async function WhatsAppInboxPage() {
  const session = await requireErpSession();

  // Minimum permission check — must have whatsapp:read (or be a super admin)
  if (!session.isSuperAdmin && !session.permissions.includes("whatsapp:read")) {
    redirect("/dashboard");
  }

  return (
    // Cancel the horizontal + bottom page padding so the inbox fills the width,
    // but keep the top gap so the 3-panel layout never collides with the page
    // actions / breadcrumb bar rendered above it.
    <div className="-mx-3 -mb-3 sm:-mx-4 sm:-mb-4 lg:-mx-6 lg:-mb-6">
      <WhatsAppInbox session={session} />
    </div>
  );
}
