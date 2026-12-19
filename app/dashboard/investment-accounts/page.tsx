import { InvestmentAccountsView } from "@/features/investment/components/investment-accounts-view";
import { requireErpSession } from "@/lib/auth/session";

export const metadata = { title: "Investment Accounts" };

export default async function InvestmentAccountsPage() {
  const session = await requireErpSession();
  return <InvestmentAccountsView lang={session.preferredLanguage} />;
}
