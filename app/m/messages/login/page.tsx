import { redirect } from "next/navigation";
import { getCurrentErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { MobileMessagesLogin } from "@/features/mobile-messages/components/mobile-messages-login";

export const dynamic = "force-dynamic";

export default async function MobileMessagesLoginPage() {
  if (await getCurrentErpSession()) redirect("/m/messages");
  const lang = await getRequestLanguage();
  return <MobileMessagesLogin lang={lang} />;
}
