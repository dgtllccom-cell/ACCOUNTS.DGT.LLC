import { AccountProfileView } from "@/features/accounts/components/account-profile-view";
import { AccountAcceptanceBar } from "@/features/accounts/components/account-acceptance";
import { getRequestLanguage } from "@/lib/i18n/server";

export const metadata = { title: "Account Ledger View" };


export default async function AccountViewPage({
  searchParams
}: {
  searchParams?: Promise<{ accountId?: string }>;
}) {
  const lang = await getRequestLanguage();
  const params = searchParams ? await searchParams : undefined;

  return (
    <>
      <AccountAcceptanceBar accountId={params?.accountId ?? ""} />
      <AccountProfileView
        lang={lang}
        accountId={params?.accountId ?? ""}
      />
    </>
  );
}
