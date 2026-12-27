/**
 * Local Purchase "Loading first, ledger after" rule (owner decision).
 *
 * Bill submit -> Loading (confirm what was really loaded) -> ONLY THEN the Credit/Debit posting to Roznamcha/ledger.
 * Until a loading entry is confirmed the bill is editable / cancellable and has NO ledger effect. Each confirmed loading entry
 * posts its own share of the bill; the entry that completes the bill posts the exact remainder, so the postings always add up
 * to the bill's final cost to the last cent.
 *
 * Pure module: no database, no I/O. The server wiring lives in lib/services/local-purchase-loading-posting.ts.
 *
 * Safety gate: the whole behaviour is OFF unless NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST is "true" (a build-time flag, so the
 * server and the Loading screen always agree). A bill that is already posted (status "posted" / has a Roznamcha entry) is never
 * affected, with the flag on or off.
 */

const EPS = 0.00005;
const q4 = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
};
const q2 = (v: number): number => Math.round(v * 100) / 100;

/** Build-time flag. Default OFF: turning it on is an owner decision (it changes when money reaches the ledger). */
export function isLocalPurchaseLoadingFirstEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST ?? "").trim().toLowerCase() === "true";
}

type BillLike = {
  status?: unknown;
  roznamcha_entry_id?: unknown;
  roznamchaEntryId?: unknown;
  journal_entry_id?: unknown;
  journalEntryId?: unknown;
};

/**
 * A bill that follows the loading-first rule: the flag is on, the bill was accepted (submitted) but nothing is posted yet.
 * Anything already posted, or carrying a Roznamcha / journal entry, keeps the old rules untouched.
 */
export function isLoadingFirstBill(row: BillLike | null | undefined, enabled: boolean): boolean {
  if (!enabled || !row) return false;
  const status = String(row.status ?? "").trim().toLowerCase();
  if (status !== "accepted") return false;
  return !(row.roznamcha_entry_id ?? row.roznamchaEntryId) && !(row.journal_entry_id ?? row.journalEntryId);
}

export type LoadingEntryPosting = {
  /** amount posted for this entry, in the bill's posting currency */
  amount: number;
  roznamchaEntryId: string;
  referenceNo: string;
  postedAt: string;
};

type StoredEntry = {
  id?: string;
  loadedQuantity?: unknown;
  lines?: Array<{ lineId?: unknown; quantity?: unknown }>;
  posting?: Partial<LoadingEntryPosting> | null;
};

/** Total already posted over the stored loading entries. */
export function postedTotalOfEntries(entries: StoredEntry[], skipEntryId?: string | null): number {
  return q4(entries.reduce((sum, e) => (skipEntryId && e?.id === skipEntryId ? sum : sum + Math.max(0, Number(e?.posting?.amount ?? 0) || 0)), 0));
}

export type BillLine = {
  id?: unknown;
  numbers?: unknown;
  quantityCount?: unknown;
  qty?: unknown;
  finalCost?: unknown;
  amount?: unknown;
  purchaseCost?: unknown;
};

const lineQty = (l: BillLine) => q4(l.numbers ?? l.quantityCount ?? l.qty ?? 0);
const lineCost = (l: BillLine) => q4(l.finalCost ?? l.amount ?? l.purchaseCost ?? 0);

export type LoadingShareInput = {
  /** final cost of the whole bill (what the old Transfer & Post would have posted in one go) */
  finalCost: number;
  /** booked quantity of the whole bill */
  bookedQty: number;
  /** quantity of THIS entry */
  entryQty: number;
  /** quantity loaded by all OTHER entries (not counting this one) */
  previouslyLoadedQty: number;
  /** amount already posted by all OTHER entries */
  previouslyPostedAmount: number;
  /** goods lines of the bill (line_items). Used only when the entry names its lines. */
  billLines?: BillLine[];
  /** the lines this entry loaded: [{ lineId, quantity }]. Mixed bills (several items / qualities) post at each line's own price. */
  entryLines?: Array<{ lineId: string; quantity: number }>;
  /** quantity of each bill line loaded by the OTHER entries, keyed by line id (guards per-line overloading) */
  previouslyLoadedByLine?: Record<string, number>;
};

export type LoadingShare = { amount: number; isFinal: boolean; basis: "lines" | "quantity" };

export class LoadingShareError extends Error {
  constructor(public code: "NO_COST" | "NO_BOOKED_QTY" | "BAD_QTY" | "UNKNOWN_LINE" | "LINE_OVERLOAD" | "ALREADY_POSTED_IN_FULL", message: string) {
    super(message);
  }
}

/**
 * The amount ONE confirmed loading entry posts.
 *  - Entry that names its lines: sum over lines of (line price * quantity / line quantity). The line prices are scaled so that all
 *    lines together equal the bill's final cost (the same scaling the lots use), so extra charges / tax are shared fairly.
 *  - Otherwise: final cost * entry quantity / booked quantity.
 *  - The entry that brings the cumulative loaded quantity up to the booked quantity posts exactly final cost - already posted.
 */
export function computeLoadingShare(input: LoadingShareInput): LoadingShare {
  const finalCost = q4(input.finalCost);
  const booked = q4(input.bookedQty);
  const qty = q4(input.entryQty);
  const before = q4(input.previouslyLoadedQty);
  const postedBefore = q4(input.previouslyPostedAmount);
  if (!(finalCost > 0)) throw new LoadingShareError("NO_COST", "The bill has no final cost to post.");
  if (!(booked > 0)) throw new LoadingShareError("NO_BOOKED_QTY", "The bill has no booked quantity to load against.");
  if (!(qty > 0)) throw new LoadingShareError("BAD_QTY", "Loaded quantity must be greater than zero.");

  const isFinal = before + qty + EPS >= booked;
  const remainder = q2(finalCost - postedBefore);

  if (isFinal) {
    if (!(remainder > 0)) {
      throw new LoadingShareError("ALREADY_POSTED_IN_FULL", "The full bill amount is already posted by earlier loading entries.");
    }
    return { amount: remainder, isFinal: true, basis: input.entryLines?.length ? "lines" : "quantity" };
  }

  let amount: number;
  let basis: LoadingShare["basis"] = "quantity";
  const lines = (input.billLines ?? []).filter((l) => l && lineQty(l) > 0);
  if (input.entryLines?.length && lines.length > 0) {
    const sumLines = lines.reduce((s, l) => s + lineCost(l), 0);
    const factor = sumLines > 0 ? finalCost / sumLines : 1;
    amount = 0;
    for (const el of input.entryLines) {
      const line = lines.find((l) => String(l.id ?? "") === String(el.lineId));
      if (!line) throw new LoadingShareError("UNKNOWN_LINE", `Loading line ${el.lineId} is not a line of this bill.`);
      const q = q4(el.quantity);
      if (!(q > 0)) throw new LoadingShareError("BAD_QTY", "Loaded quantity must be greater than zero.");
      const already = q4(input.previouslyLoadedByLine?.[String(el.lineId)] ?? 0);
      if (already + q > lineQty(line) + EPS) throw new LoadingShareError("LINE_OVERLOAD", `Cannot load more than the booked quantity of line ${el.lineId}.`);
      amount += (lineCost(line) * factor * q) / lineQty(line);
    }
    basis = "lines";
  } else {
    amount = (finalCost * qty) / booked;
  }
  amount = q2(amount);
  // A partial share can never swallow the remainder: the completing entry must always have something left to post.
  const room = q2(remainder - 0.01);
  if (amount > room) amount = Math.max(0, room);
  if (!(amount > 0)) throw new LoadingShareError("BAD_QTY", "The loaded quantity is too small to post an amount.");
  return { amount, isFinal: false, basis };
}

/** Quantity of each bill line loaded by stored entries (entries without lines contribute nothing per line). */
export function loadedByLineOfEntries(entries: StoredEntry[], skipEntryId?: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of entries) {
    if (skipEntryId && e?.id === skipEntryId) continue;
    for (const l of Array.isArray(e?.lines) ? e.lines : []) {
      const key = String(l?.lineId ?? "");
      if (key) out[key] = q4((out[key] ?? 0) + (Number(l?.quantity ?? 0) || 0));
    }
  }
  return out;
}

/**
 * An entry that already posted money may not change its quantity or lines (that would silently re-price a ledger posting);
 * remarks, truck, driver, destination etc. stay editable. Returns an error message or null.
 */
export function postedEntryEditBlocker(prev: StoredEntry | null | undefined, next: { loadedQuantity: number; lines?: Array<{ lineId: string; quantity: number }> }): string | null {
  if (!prev?.posting?.roznamchaEntryId) return null;
  if (q4(prev.loadedQuantity) !== q4(next.loadedQuantity)) {
    return "This loading entry has already posted to the ledger. Its quantity cannot be changed; reverse it through a correction instead.";
  }
  if (next.lines) {
    const a = JSON.stringify((prev.lines ?? []).map((l) => [String(l.lineId), q4(l.quantity)]).sort());
    const b = JSON.stringify(next.lines.map((l) => [String(l.lineId), q4(l.quantity)]).sort());
    if (a !== b) return "This loading entry has already posted to the ledger. Its goods lines cannot be changed.";
  }
  return null;
}

/** Why a loading-first bill must not be edited through the plain draft edit path (null = it may be edited). */
export function loadingFirstEditBlocker(row: { loading_details?: unknown }): string | null {
  let details: any = row.loading_details;
  if (typeof details === "string") {
    try { details = JSON.parse(details); } catch { details = null; }
  }
  const entries: any[] = Array.isArray(details?.entries) ? details.entries : [];
  return entries.length > 0
    ? "Loading has started on this bill, so its amounts are locked. Corrections go through the posting correction workflow."
    : null;
}
