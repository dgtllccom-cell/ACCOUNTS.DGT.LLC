import type postgres from "postgres";
import { ApiClientError } from "@/lib/api/response";
import { withReadPg } from "@/lib/db/local-postgres";
import { cleanEntryDetails, PAYMENT_FILE_PREFIX, roznamchaCategoryOf, type PaymentEntryDetails } from "./entry-details";

type Tx = postgres.TransactionSql;
export type PaymentSource = "purchase" | "sales";

const tableMissing = (error: unknown) => (error as { code?: string } | null)?.code === "42P01";

/** A file may be used by the person who uploaded it, or carried over from the payment that is being edited. */
export async function assertEntryFiles(sql: Tx, entry: PaymentEntryDetails, userId: string, replaces: string | null) {
  const foreign = entry.files.filter((file) => !file.key.startsWith(`${PAYMENT_FILE_PREFIX}${userId}/`));
  if (!foreign.length) return;
  const rows = replaces ? await sql`select files from public.payment_entry_details where payment_id = ${replaces}::uuid` : [];
  const known = new Set(((rows[0]?.files as Array<{ key: string }> | undefined) ?? []).map((file) => file.key));
  if (foreign.some((file) => !known.has(file.key))) {
    throw new ApiClientError("The attached file does not belong to this payment. Upload it again.", { status: 403, code: "PAYMENT_FILE_FORBIDDEN" });
  }
}

/** Saved in the posting transaction: a payment is never stored without the details that were typed with it. */
export async function savePaymentEntry(sql: Tx, input: {
  source: PaymentSource; paymentId: string; journalId: string; entry: PaymentEntryDetails; userId: string; replaces: string | null;
}) {
  const { files, ...details } = cleanEntryDetails(input.entry);
  await assertEntryFiles(sql, { ...input.entry, files }, input.userId, input.replaces);
  try {
    await sql`
      insert into public.payment_entry_details (payment_id, source, category, details, files, replaces_payment_id, created_by)
      values (${input.paymentId}::uuid, ${input.source}, ${details.category}, ${sql.json(details as never)}, ${sql.json(files as never)},
              ${input.replaces}::uuid, ${input.userId}::uuid)`;
  } catch (error) {
    if (tableMissing(error)) {
      throw new ApiClientError("The payment details table is not installed yet. Nothing was posted.", { status: 503, code: "PAYMENT_DETAILS_NOT_READY" });
    }
    throw error;
  }
  await sql`update public.roznamcha_entries set entry_category = ${roznamchaCategoryOf(details.category)} where id = ${input.journalId}::uuid`;
}

/** Details by payment id. The lists still open when the table is not there yet. */
export async function loadPaymentEntries(source: PaymentSource, ids: string[]): Promise<Record<string, PaymentEntryDetails>> {
  if (!ids.length) return {};
  try {
    const rows = await withReadPg((sql) => sql`
      select payment_id::text as id, details, files from public.payment_entry_details
      where source = ${source} and payment_id = any(${ids}::uuid[])`);
    return Object.fromEntries((rows ?? []).map((row) => [row.id, {
      ...(row.details as object), files: row.files ?? [],
    } as PaymentEntryDetails]));
  } catch (error) {
    if (!tableMissing(error)) console.error("Payment details could not be read:", error);
    return {};
  }
}

/**
 * Take a posted payment out of the books so its corrected version can be posted in the SAME transaction: the original journal is reversed by the
 * ERP's own routine (equal and opposite entry, both kept for audit) and the reversal keeps the Business / Shipping domain of the original.
 */
export async function reversePaymentJournal(sql: Tx, input: { journalId: string | null; userId: string; reason: string }) {
  if (!input.journalId) throw new ApiClientError("This payment has no linked Roznamcha entry and cannot be edited.", { status: 409, code: "PAYMENT_JOURNAL_MISSING" });
  await sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: input.userId, role: "authenticated" })}, true)`;
  const [reversal] = await sql`select public.reverse_roznamcha_entry(${input.journalId}::uuid, ${input.reason}, null::uuid) as id`;
  if (!reversal?.id) throw new Error("The original Roznamcha entry was not reversed.");
  await sql`
    update public.roznamcha_entries r set operational_domain = coalesce(o.operational_domain, 'business')
    from public.roznamcha_entries o where r.id = ${reversal.id}::uuid and o.id = ${input.journalId}::uuid`;
  return reversal.id as string;
}
