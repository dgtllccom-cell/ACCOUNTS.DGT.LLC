import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Moved to Daily Cash Roznamcha → Warehouse Expenses Bill (owner 27-Dec-2026). Kept so old links never 404. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const warehouseId = typeof sp.warehouseId === "string" ? sp.warehouseId : "";
  redirect(warehouseId ? `/dashboard/roznamcha/warehouse-expenses-bill?warehouseId=${encodeURIComponent(warehouseId)}` : "/dashboard/roznamcha/warehouse-expenses-bill");
}
