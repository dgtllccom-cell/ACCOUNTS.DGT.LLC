/**
 * Loads the posting evidence that decides whether a Purchase Booking is really "Transferred".
 * Read-only. One bounded lookup for the already-authorized order ids of a page — never one request per row, and
 * never returns evidence for an order the caller was not already allowed to see (the ids come from the scoped list).
 *
 * Both data paths exist because this app's Supabase client can silently return zero rows under RLS:
 *   1. direct Postgres (DATABASE_URL) — preferred, one SQL with the Dr/Cr totals computed in the database;
 *   2. Supabase admin client — chunked `in()` lookups (a URL carrying 1,500 uuids would be rejected).
 * If neither path can complete, the result is `null`, and the classifier then reports EVERY order as
 * "Transfer not verified" — a failed lookup is never turned into "No Transfer" or "Transferred".
 */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { BookingPaymentEvidenceRow } from "@/lib/purchases/transfer-evidence";

const CHUNK = 100;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const iso = (v: unknown): string | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function viaPostgres(orderIds: string[], orderCountry: Map<string, string | null>): Promise<BookingPaymentEvidenceRow[] | null> {
  const rows = await withLocalPg(async (sql) => sql`
    select p.purchase_order_id as order_id, p.status::text as payment_status,
           e.id as entry_id, e.status::text as entry_status, (e.deleted_at is not null) as entry_deleted,
           e.posted_at as entry_posted_at, e.source_transaction_type as entry_source_type, e.country_id as entry_country_id,
           e.super_admin_serial_number, e.country_transaction_serial_number, e.branch_transaction_serial_number,
           (select coalesce(sum(l.debit), 0)  from public.roznamcha_lines l where l.roznamcha_entry_id = e.id) as debit_total,
           (select coalesce(sum(l.credit), 0) from public.roznamcha_lines l where l.roznamcha_entry_id = e.id) as credit_total
    from public.purchase_order_payments p
    left join public.roznamcha_entries e on e.id = p.roznamcha_entry_id
    where p.purchase_order_id = any(${orderIds}::uuid[])
      and p.kind = 'booking'
      and p.deleted_at is null
  `);
  if (rows === null) return null; // DATABASE_URL not configured → caller tries the Supabase path
  return (rows as any[]).map((r) => ({
    orderId: String(r.order_id),
    paymentStatus: r.payment_status ?? null,
    entryId: r.entry_id ?? null,
    entryStatus: r.entry_status ?? null,
    entryDeleted: Boolean(r.entry_deleted),
    entryPostedAt: iso(r.entry_posted_at),
    entrySourceType: r.entry_source_type ?? null,
    entryCountryId: r.entry_country_id ?? null,
    orderCountryId: orderCountry.get(String(r.order_id)) ?? null,
    superAdminSerial: r.super_admin_serial_number ?? null,
    countrySerial: r.country_transaction_serial_number ?? null,
    branchSerial: r.branch_transaction_serial_number ?? null,
    debitTotal: num(r.debit_total),
    creditTotal: num(r.credit_total),
  }));
}

async function viaSupabase(supabase: any, orderIds: string[], orderCountry: Map<string, string | null>): Promise<BookingPaymentEvidenceRow[]> {
  const payments: any[] = [];
  for (const ids of chunks(orderIds, CHUNK)) {
    const { data, error } = await supabase
      .from("purchase_order_payments")
      .select("purchase_order_id, status, roznamcha_entry_id")
      .in("purchase_order_id", ids)
      .eq("kind", "booking")
      .is("deleted_at", null);
    if (error) throw new Error(error.message || "payment evidence lookup failed");
    payments.push(...(data ?? []));
  }

  const entryIds = Array.from(new Set(payments.map((p) => p.roznamcha_entry_id).filter(Boolean)));
  const entries = new Map<string, any>();
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const ids of chunks(entryIds, CHUNK)) {
    const { data, error } = await supabase
      .from("roznamcha_entries")
      .select("id, status, deleted_at, posted_at, source_transaction_type, country_id, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number")
      .in("id", ids);
    if (error) throw new Error(error.message || "entry evidence lookup failed");
    for (const e of data ?? []) entries.set(e.id, e);

    const lines = await supabase.from("roznamcha_lines").select("roznamcha_entry_id, debit, credit").in("roznamcha_entry_id", ids);
    if (lines.error) throw new Error(lines.error.message || "line evidence lookup failed");
    for (const l of lines.data ?? []) {
      const t = totals.get(l.roznamcha_entry_id) ?? { debit: 0, credit: 0 };
      t.debit += Number(l.debit || 0);
      t.credit += Number(l.credit || 0);
      totals.set(l.roznamcha_entry_id, t);
    }
  }

  return payments.map((p) => {
    const e = p.roznamcha_entry_id ? entries.get(p.roznamcha_entry_id) : null;
    const t = p.roznamcha_entry_id ? totals.get(p.roznamcha_entry_id) : null;
    return {
      orderId: String(p.purchase_order_id),
      paymentStatus: p.status ?? null,
      entryId: e?.id ?? null,
      entryStatus: e?.status ?? null,
      entryDeleted: Boolean(e?.deleted_at),
      entryPostedAt: iso(e?.posted_at),
      entrySourceType: e?.source_transaction_type ?? null,
      entryCountryId: e?.country_id ?? null,
      orderCountryId: orderCountry.get(String(p.purchase_order_id)) ?? null,
      superAdminSerial: e?.super_admin_serial_number ?? null,
      countrySerial: e?.country_transaction_serial_number ?? null,
      branchSerial: e?.branch_transaction_serial_number ?? null,
      debitTotal: e ? (t ? t.debit : 0) : null,
      creditTotal: e ? (t ? t.credit : 0) : null,
    };
  });
}

/**
 * @param orders the authorized orders of this page (id + the order's own country, for the scope-compatibility check)
 * @returns the live booking-payment evidence rows, or `null` when the lookup could not be completed.
 */
export async function loadBookingTransferEvidenceRows(
  orders: Array<{ id: string; countryId?: string | null }>,
  supabase: any | null,
): Promise<BookingPaymentEvidenceRow[] | null> {
  const orderIds = Array.from(new Set(orders.map((o) => o.id).filter(Boolean)));
  if (orderIds.length === 0) return [];
  const orderCountry = new Map(orders.map((o) => [o.id, o.countryId ?? null] as const));

  try {
    const rows = await viaPostgres(orderIds, orderCountry);
    if (rows !== null) return rows;
  } catch (error) {
    console.warn("Purchase transfer evidence (direct Postgres) failed, trying the Supabase path:", error instanceof Error ? error.message : error);
  }

  if (!supabase) return null;
  try {
    return await viaSupabase(supabase, orderIds, orderCountry);
  } catch (error) {
    console.warn("Purchase transfer evidence could not be verified:", error instanceof Error ? error.message : error);
    return null;
  }
}
