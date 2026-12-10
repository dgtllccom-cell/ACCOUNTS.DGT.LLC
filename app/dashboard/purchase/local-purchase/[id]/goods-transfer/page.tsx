import { notFound, redirect } from "next/navigation";
import { getCurrentErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { parseWarehouseEntrySource } from "@/features/stock/components/warehouse-register-row-actions";
import { GoodsTransferJournalView } from "@/features/purchases/components/goods-transfer-journal-view";

export const metadata = { title: "Purchase — Goods Transfer Journal" };
export const dynamic = "force-dynamic";

export default async function GoodsTransferJournalPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  const { id } = await params;
  const lang = await getRequestLanguage();
  const { sourceLot, sourceWarehouse } = await searchParams;
  const warehouseEntry = parseWarehouseEntrySource(sourceLot, sourceWarehouse);
  if ((sourceLot !== undefined || sourceWarehouse !== undefined) && !warehouseEntry) notFound();
  return <GoodsTransferJournalView purchaseId={id} lang={lang} warehouseEntry={warehouseEntry} />;
}
