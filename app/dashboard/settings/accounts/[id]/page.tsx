import { AccountDetailView } from "@/features/accounts/components/account-detail-view";

export const metadata = { title: "Settings — Accounts" };


export default async function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="p-2 sm:p-4 lg:p-6">
      <AccountDetailView accountId={id} />
    </div>
  );
}
