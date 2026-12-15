/**
 * Server check for Purchase Loading parties (Issue #672): the client's partyLinks are never stored as sent.
 * Every Notify Party / Importer / Exporter company must belong to its chosen account, and the DR / CR company must
 * belong to the booking's DR / CR account. Only the sanitised copy is written, with the legacy name keys refreshed.
 */
import { ApiClientError } from "@/lib/api/response";
import { accountByNumber, accountCompanies, companyBelongs } from "@/lib/accounts/account-companies";
import { bookingAccountNumbers, linkedPartyChecks, partyNamesFromLinks, readPartyLinks, readTransitStops, transitPayload } from "@/lib/purchases/loading-party-links";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = any;

const refuse = (message: string) => new ApiClientError(message, { status: 400, code: "COMPANY_NOT_IN_ACCOUNT" });

export async function sanitizeLoadingPartyPayload(sql: Sql, purchaseOrderId: string | null | undefined, payload: Record<string, unknown>) {
  let next = payload;
  if ("transitStops" in payload) next = { ...next, ...transitPayload(readTransitStops(payload)) };
  if (!("partyLinks" in payload)) return next;

  const links = readPartyLinks(payload.partyLinks);
  const checks = linkedPartyChecks(links);
  let dr: { id: string } | null = null;
  let cr: { id: string } | null = null;
  if ((links.purchaseCompanyId || links.salesCompanyId) && purchaseOrderId) {
    const [order] = await sql`select form_data from public.purchase_orders where id = ${purchaseOrderId}::uuid and deleted_at is null`;
    const numbers = bookingAccountNumbers(order?.form_data);
    [dr, cr] = await Promise.all([accountByNumber(sql, numbers.dr), accountByNumber(sql, numbers.cr)]);
  }
  const ids = [...new Set([dr?.id, cr?.id, ...checks.map(([accountId]) => accountId)].filter(Boolean) as string[])];
  const companies = await accountCompanies(sql, ids);
  if (links.purchaseCompanyId && !companyBelongs(companies, dr?.id, links.purchaseCompanyId)) throw refuse("The Purchase (DR) company must belong to the booking's purchase account.");
  if (links.salesCompanyId && !companyBelongs(companies, cr?.id, links.salesCompanyId)) throw refuse("The Sales (CR) company must belong to the booking's sales account.");
  for (const [accountId, companyId, role] of checks) {
    if (!companyBelongs(companies, accountId, companyId)) throw refuse(`The ${role === "notifyParty" ? "Notify Party" : role === "importer" ? "Importer" : "Exporter"} company must belong to its account.`);
  }
  const legacy = payload.parties && typeof payload.parties === "object" ? (payload.parties as Record<string, unknown>) : {};
  return { ...next, partyLinks: links, parties: partyNamesFromLinks(links, legacy) };
}
