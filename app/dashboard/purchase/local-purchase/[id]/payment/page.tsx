import { redirect } from "next/navigation";
import { getCurrentErpSession } from "@/lib/auth/session";
import { LocalPurchasePaymentCenter } from "@/features/purchases/components/local-purchase-payment-center";

export const metadata = { title: "Purchase — Local Purchase Payment" };
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One bill's read-only statement. Older ?mode=entry links explain why new entry is unavailable here. */
export default async function LocalPurchasePaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  const { id } = await params;
  if (!UUID_RE.test(id)) redirect("/dashboard/purchase/local-purchase");
  const sp = await searchParams;
  const mode = sp.mode === "entry" ? "entry" : "view";
  const printedBy = String((session as any).fullName || (session as any).userName || (session as any).email || "").trim() || undefined;
  return <LocalPurchasePaymentCenter id={id} mode={mode} printedBy={printedBy} />;
}
