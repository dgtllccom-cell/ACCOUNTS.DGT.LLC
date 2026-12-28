import { requireErpSession } from "@/lib/auth/session";
import { GratuityEosView } from "@/features/hrm/components/gratuity-eos-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Gratuity & End-of-Service — HRM" };

export default async function GratuityPage() {
  const session = await requireErpSession();
  return <GratuityEosView lang={session.preferredLanguage ?? "en"} />;
}
