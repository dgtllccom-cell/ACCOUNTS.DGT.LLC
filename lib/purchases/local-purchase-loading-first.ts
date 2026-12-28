/**
 * Local Purchase "Loading first, Transfer & Post after" rule (owner decision, corrected).
 *
 *  1. Loading entries NEVER post. They only record what was really loaded (booked 10,000 cartons; entries 2,000, 1,000 ...).
 *     Until Transfer & Post the bill is editable / cancellable with zero ledger effect.
 *  2. Posting happens only at the explicit Transfer & Post action, and never before some loading exists.
 *  3. At Transfer: loaded == booked (nothing posted before) -> ONE bill, ONE DR/CR for the full amount (the existing path).
 *     loaded < booked -> one SUB-BILL per loaded batch (<parent>-1, <parent>-2 ...), each posted as its own DR/CR for just that
 *     batch's value. The unloaded remainder stays open on the parent (not posted) and is transferred later as further sub-bills.
 *  4. Idempotent: a batch that already has a sub-bill is locked and never posts again.
 *
 * Pure module: no database, no I/O. The server wiring lives in lib/services/local-purchase-loading-posting.ts.
 *
 * Safety gate: OFF unless NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST is "true" (build-time, so server and Loading screen agree).
 * A bill that is already posted (status "posted" / has a Roznamcha entry) is never affected, flag on or off.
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
  /** amount posted for this batch, in the bill's posting currency */
  amount: number;
  roznamchaEntryId: string;
  /** sub-bill serial (<parent>-n); null when the whole bill posted as one */
  referenceNo: string | null;
  postedAt: string;
};

/** Serial of the n-th sub-bill of a parent bill: LP-JRN-00000008 -> LP-JRN-00000008-1 */
export function subBillSerial(parentSerial: string, n: number): string {
  return `${String(parentSerial).trim()}-${n}`;
}

export type TransferPlan =
  | { kind: "none" }
  | { kind: "full"; batches: string[] }
  | { kind: "batches"; batches: string[] };

/**
 * What Transfer & Post will do for a loading-first bill. `batches` are the ids of loading entries not yet posted.
 *  - none:    nothing loaded and not yet posted -> Transfer is refused (never post before loading exists).
 *  - full:    nothing posted yet and the loaded quantity reaches the booked quantity -> one bill, one DR/CR.
 *  - batches: otherwise -> one sub-bill per unposted loading entry.
 */
export function planLoadingTransfer(bookedQty: number, entries: StoredEntry[]): TransferPlan {
  const loaded = (e: StoredEntry) => Math.max(0, Number(e?.loadedQuantity ?? 0) || 0);
  const open = entries.filter((e) => e?.id && loaded(e) > 0 && !e.posting?.roznamchaEntryId);
  if (open.length === 0) return { kind: "none" };
  const anyPosted = entries.some((e) => e?.posting?.roznamchaEntryId);
  const total = q4(entries.reduce((s, e) => s + loaded(e), 0));
  const ids = open.map((e) => String(e.id));
  if (!anyPosted && total + EPS >= q4(bookedQty)) return { kind: "full", batches: ids };
  return { kind: "batches", batches: ids };
}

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

/** loading_details may be a JSON string on older rows. */
export function parseDetails(raw: unknown): Record<string, any> {
  let d: any = raw;
  if (typeof d === "string") {
    try { d = JSON.parse(d); } catch { d = null; }
  }
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}

/** Why a loading-first bill must not be edited through the plain draft edit path (null = it may be edited). Entries that only
 * record loading (nothing posted) do not lock the bill: before Transfer it stays editable. */
export function loadingFirstEditBlocker(row: { loading_details?: unknown }): string | null {
  const entries: any[] = Array.isArray(parseDetails(row.loading_details).entries) ? parseDetails(row.loading_details).entries : [];
  return entries.some((e) => e?.posting?.roznamchaEntryId)
    ? "Part of this bill is already transferred and posted, so its amounts are locked. Corrections go through the posting correction workflow."
    : null;
}

/** An edit of the bill itself must never drop or rewrite the loading records: keep the stored entries and sub-bills. */
export function keepLoadingRecords(existingRaw: unknown, incoming: unknown): Record<string, any> {
  const existing = parseDetails(existingRaw);
  const next = { ...parseDetails(incoming) };
  for (const key of ["entries", "subBills", "cumulativeLoadedQuantity", "remainingQuantity"]) {
    if (existing[key] !== undefined) next[key] = existing[key];
  }
  return next;
}

