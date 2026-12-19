import { redirect } from "next/navigation";
import { requireErpSession } from "@/lib/auth/session";
import { MetaCenter } from "@/features/whatsapp/components/meta-center";


export const metadata = { title: "Meta" };

export const dynamic = "force-dynamic";

export default async function MetaPage() {
  const session = await requireErpSession();
  if (!session.isSuperAdmin) redirect("/dashboard");
  return <MetaCenter />;
}
