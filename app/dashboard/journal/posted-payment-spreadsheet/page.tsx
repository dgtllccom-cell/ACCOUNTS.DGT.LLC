import { getRequestLanguage } from "@/lib/i18n/server";
import { PostedPaymentSpreadsheet } from "@/features/journal/components/posted-payment-spreadsheet";
import { PostedRoznamchaSpreadsheet } from "@/features/journal/components/posted-roznamcha-spreadsheet";
import { translateHeader } from "@/lib/i18n/table-headers";
export const metadata = { title: "Daily Payment Entry — Posting Spreadsheet" };
export const dynamic = "force-dynamic";
export default async function PostedPaymentSpreadsheetPage({ searchParams }: { searchParams: Promise<Record<string,string | string[] | undefined>> }) {
  const params = await searchParams;
  const lang = await getRequestLanguage();
  return <><nav className="flex flex-wrap gap-2 px-4 pt-4"><a className="rounded border px-3 py-2 text-sm" href="/dashboard/journal/posted-payment-spreadsheet">{translateHeader(lang,"Payment Report")}</a><a className="rounded border px-3 py-2 text-sm" href="/dashboard/journal/posted-payment-spreadsheet?view=journal">{translateHeader(lang,"All Posted Entries")}</a></nav>
    {params.view==="journal"?<PostedRoznamchaSpreadsheet lang={lang}/>:<PostedPaymentSpreadsheet lang={lang} initialArea={params.area === "sales" ? "sales" : "purchase"} initialSource={params.source === "local" ? "local" : "booking"} />}</>;
}
