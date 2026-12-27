/** Server side of a customer order's expense bills and office work: numbering, the bill's own actions, and the hand-over to our offices. */
import type { NextRequest } from "next/server";
import { NextRequest as Request_ } from "next/server";
import { ApiClientError } from "@/lib/api/response";
import type { ErpSession } from "@/lib/auth/session";
import { retryLostPath, withLocalPg } from "@/lib/db/local-postgres";
import { withKeyedLock } from "@/lib/db/keyed-lock";
import { calculateExpenseLine, ExpenseCalcError } from "@/lib/finance/expense-line-calculator";
import { requireConfiguredTax, resolveBranchExpenseContext } from "@/lib/finance/expense-branch-context";
import { canAccessCityBranch, hasRolePermission } from "@/lib/permissions/middleware";
import { mayPostOrderBills } from "@/lib/clearing/bill-roles";
import { officeChoiceMark, officeChosen, officePlaces, ownOfficeWork, type OfficeTask } from "@/lib/clearing/office-work";
import { billEditable, withPlaces, type BillAccount, type BillLine, type OrderBillKind, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { fieldsOf, keepHidden } from "@/lib/clearing/entry-fields";
import { readEntrySetup } from "@/lib/services/clearing-entry-fields-service";
import { customsForm, customsLink, customsWorks, formOf, missingToClear, readEntry, usualForm, type CustomsEntry, type CustomsForm, type EntryStatus } from "@/lib/clearing/customs-entries";
import { orderStages } from "@/lib/clearing/order-stages";
import { flowOf, withFlow } from "@/lib/clearing/order-flow";
import { withRegisterFacts } from "@/lib/services/clearing-order-register";
import { acceptHandover, completeHandover, createHandoverTransfer, rejectInterCountryTransfer, returnTransferForCorrection } from "@/lib/services/inter-country-transfer-service";

type Rec = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const stop = (message: string, code: string, status = 422): never => { throw new ApiClientError(message, { status, code }); };
const today = () => new Date().toISOString().slice(0, 10);

async function db<T>(run: (sql: any) => Promise<T>): Promise<T> {
  // each call is one statement or one transaction, so a backend with the wrong schema path did nothing and the call is safe to repeat
  const out = await retryLostPath(() => withLocalPg(run as any));
  if (out === null || out === undefined) throw new ApiClientError("The database could not be reached. Try again.", { status: 503, code: "NO_DB" });
  return out as T;
}

type BranchInfo = { branchId: string; branchName: string; countryId: string; countryName: string; countryBranchId: string | null; baseCurrency: string };
async function branchInfo(sql: any, id: unknown): Promise<BranchInfo | null> {
  if (!isUuid(id)) return null;
  const [r] = await sql`
    select cb.id, cb.name, cb.country_id, cb.country_branch_id, c.name as country_name, upper(coalesce(nullif(cb.local_currency, ''), c.currency_code, '')) as base_currency
    from public.city_branches cb left join public.countries c on c.id = cb.country_id
    where cb.id = ${id}::uuid and cb.deleted_at is null limit 1`;
  return r ? { branchId: r.id, branchName: r.name, countryId: r.country_id, countryName: r.country_name ?? "", countryBranchId: r.country_branch_id ?? null, baseCurrency: r.base_currency ?? "" } : null;
}

/** The four ERP serials. A bill with no branch yet is numbered under the company, and again under its branch when that is chosen. */
async function numberBill(sql: any, bill: OrderExpenseBill, at: BranchInfo | null): Promise<OrderExpenseBill> {
  const [row] = await sql`select public.allocate_4level_serials('clearing_order_bills', ${at?.countryId ?? "GLOBAL"}, ${at?.branchId ?? "GLOBAL"}, 'EXP') as res`;
  const s = row?.res;
  if (!s?.entry_serial) throw new Error("The bill number could not be given.");
  return { ...bill, serials: { superAdmin: s.super_admin_serial, country: s.country_serial, branch: s.branch_serial, entry: s.entry_serial }, date: bill.date || today(), baseCurrency: at?.baseCurrency || bill.baseCurrency || "", ...(at ? { branchId: at.branchId, branchName: at.branchName, countryId: at.countryId, countryName: at.countryName } : {}) };
}

/** Gives every new bill its numbers: a bill of our own office belongs to that office's branch, every other one to the order's branch. */
export async function numberNewBills(sql: any, order: Rec, bills: OrderExpenseBill[]): Promise<OrderExpenseBill[]> {
  const home = await branchInfo(sql, order.city_branch_id);
  const out: OrderExpenseBill[] = [];
  for (const b of bills) out.push(b.serials ? b : await numberBill(sql, b, (b.partyKind === "branch" ? await branchInfo(sql, b.partyId) : null) ?? home));
  return withPlaces(out);
}

async function readOrder(orderId: string): Promise<Rec> {
  const rows = await db((sql) => sql`select * from public.clearing_customer_orders where id = ${orderId}::uuid and deleted_at is null`);
  return withFlow((rows as Rec[])[0] ?? stop("Customer order not found.", "NOT_FOUND", 404));
}

/** Reads the order under a lock, lets `change` alter its flow, and stores the result. */
async function changeFlow<T>(orderId: string, change: (sql: any, order: Rec, flow: Rec) => Promise<T>): Promise<T> {
  return db((sql) => sql.begin(async (tx: any) => {
    const [row] = await tx`select * from public.clearing_customer_orders where id = ${orderId}::uuid and deleted_at is null for update`;
    if (!row) stop("Customer order not found.", "NOT_FOUND", 404);
    const flow = flowOf(row), result = await change(tx, withFlow(row), flow);
    await tx`update public.clearing_customer_orders set order_flow = ${tx.json(flow)}::jsonb, updated_at = now() where id = ${orderId}::uuid`;
    return result;
  }));
}

// ── expense accounts (DR) ─────────────────────────────────────────────────────────────────────────────────────────────

export type ExpenseAccountMap = Record<string, Partial<Record<OrderBillKind, BillAccount>>>;
export async function listExpenseAccounts(): Promise<ExpenseAccountMap> {
  const rows = await db((sql) => sql`
    select e.city_branch_id, e.kind, a.id, a.name, coalesce(nullif(a.code, ''), a.account_number) as code
    from public.clearing_expense_accounts e join public.enterprise_accounts a on a.id = e.account_id and a.deleted_at is null`);
  const out: ExpenseAccountMap = {};
  for (const r of rows as Rec[]) (out[r.city_branch_id] ??= {})[r.kind as OrderBillKind] = { id: r.id, name: r.name, code: r.code ?? "" };
  return out;
}
export async function setExpenseAccount(session: ErpSession, branchId: string, kind: OrderBillKind, accountId: string) {
  await db(async (sql) => {
    const at = (await branchInfo(sql, branchId)) ?? stop("This branch was not found.", "BRANCH_NOT_FOUND");
    if (!(await accountOf(sql, { id: accountId, code: "", name: "" }, at))) stop(NOT_OF_BRANCH, "ACCOUNT_BRANCH");
    await sql`insert into public.clearing_expense_accounts (city_branch_id, kind, account_id, updated_by, updated_at) values (${branchId}::uuid, ${kind}, ${accountId}::uuid, ${session.userId || null}, now())
      on conflict (city_branch_id, kind) do update set account_id = excluded.account_id, updated_by = excluded.updated_by, updated_at = now()`;
    return true;
  });
}

// ── bills ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const TITLE: Record<OrderBillKind, string> = { customer: "customer_expenses", customs: "customs_expenses", truck: "truck_expenses", warehouse: "other_expenses", other: "other_expenses" };
export const orderBillTitle = (kind: OrderBillKind) => TITLE[kind];
type BillInput = { date?: string; remarks?: string; lines?: BillLine[]; debit?: BillAccount | null; credit?: BillAccount | null; branchId?: string | null };

/** Every row is worked out again here from what was typed; the figures of the browser are not stored. */
async function workedLines(sql: any, at: BranchInfo, lines: BillLine[]): Promise<BillLine[]> {
  const ctx = await resolveBranchExpenseContext(sql, at.branchId);
  const out: BillLine[] = [];
  for (const [i, l] of lines.slice(0, 200).entries()) {
    const taxPct = Number(l.taxPct) || 0;
    if (!String(l.details || "").trim()) stop(`Row ${i + 1}: write the details.`, "DETAILS_REQUIRED");
    if (taxPct > 0) {
      if (!l.taxCode) stop(`Row ${i + 1}: choose the tax code.`, "TAX_CODE_REQUIRED");
      await requireConfiguredTax(sql, ctx, String(l.taxCode), taxPct);
    }
    try {
      const w = calculateExpenseLine({ qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0, amount: Number(l.amount) || 0, currency: l.currency, baseCurrency: ctx.baseCurrency, operation: l.operation === "/" ? "/" : "*", exchangeRate: Number(l.exchangeRate) || 0, taxMode: taxPct > 0 ? "exclusive" : "exempt", taxPct });
      out.push({ id: String(l.id || `l${i}`), details: String(l.details).trim().slice(0, 500), qty: String(l.qty || ""), unitPrice: String(l.unitPrice || ""), amount: String(w.originalAmount), currency: w.currency, operation: w.operation || "*", exchangeRate: String(w.exchangeRate), taxPct: taxPct ? String(taxPct) : "", taxCode: taxPct ? String(l.taxCode) : "", converted: w.convertedAmount, tax: w.taxAmount, total: w.grandAmount });
    } catch (e) {
      if (e instanceof ExpenseCalcError) stop(`Row ${i + 1}: ${e.message}`, e.code);
      throw e;
    }
  }
  return out;
}

const NOT_OF_BRANCH = "This account does not belong to this branch or its country, or it has no active ledger.";
/** Who may use an account of another branch of the same country: the ledger's own rule (roznamcha/posting.ts). Another country is never possible. */
const mayCrossBranch = (session: ErpSession) => Boolean(session.isSuperAdmin) || hasRolePermission(session, "cross_branch_payment", "post") || hasRolePermission(session, "roznamcha", "post_cross_branch");
/** An account the ledger accepts for this branch: the branch's own, its main branch's, or any of the country for those who may post across branches. */
async function accountOf(sql: any, a: BillAccount | null | undefined, at: BranchInfo, wholeCountry = false): Promise<BillAccount | null> {
  if (!isUuid(a?.id)) return null;
  const [r] = await sql`select ea.id, ea.name, coalesce(nullif(ea.code, ''), ea.account_number) as code from public.enterprise_accounts ea
    where ea.id = ${a!.id}::uuid and ea.deleted_at is null and exists (
      select 1 from public.ledgers l where l.enterprise_account_id = ea.id and l.deleted_at is null and coalesce(l.is_active, true) and l.scope::text in ('city_branch', 'main_branch', 'branch', 'country_branch')
        and (case when ${wholeCountry} then l.country_id = ${at.countryId}::uuid
          else (l.city_branch_id is null or l.city_branch_id = ${at.branchId}::uuid) and (l.country_branch_id is null or l.country_branch_id = ${at.countryBranchId}::uuid) end))`;
  return r ? { id: r.id, name: r.name, code: r.code ?? "" } : null;
}

/** The ledger an ERP account posts to: its own, in the bill's currency when it has one. */
async function ledgerOf(sql: any, account: BillAccount, currency: string): Promise<string> {
  const [r] = await sql`select id from public.ledgers where enterprise_account_id = ${account.id}::uuid and deleted_at is null and coalesce(is_active, true) and scope::text in ('city_branch', 'main_branch', 'branch', 'country_branch')
    order by (upper(coalesce(currency, '')) = ${currency}) desc, created_at asc limit 1`;
  if (!r) stop(`The account ${account.code} ${account.name} has no active ledger.`, "NO_LEDGER");
  return r.id;
}

const findBill = (bills: OrderExpenseBill[], key: string): OrderExpenseBill => bills.find((b) => b.key === key) ?? stop("This bill was not found.", "BILL_NOT_FOUND", 404);
const stampOf = (session: ErpSession) => ({ by: session.fullName || session.email || "", at: new Date().toISOString() });

export async function saveOrderBill(session: ErpSession, orderId: string, key: string, input: BillInput, transfer: boolean): Promise<OrderExpenseBill[]> {
  const accounts = await listExpenseAccounts(), wide = mayCrossBranch(session);
  const done = await changeFlow(orderId, async (sql, order, flow) => {
    const bills: OrderExpenseBill[] = withPlaces(flow.expense_bills ?? []);
    let bill = findBill(bills, key);
    if (!billEditable(bill)) stop("This bill is already with the admin.", "LOCKED", 409);
    const at = (await branchInfo(sql, input.branchId ?? bill.branchId)) ?? stop("Choose the branch of this bill.", "BRANCH_REQUIRED");
    if (at.branchId !== bill.branchId) bill = await numberBill(sql, { ...bill, baseCurrency: "" }, at);
    const lines = await workedLines(sql, at, input.lines ?? []);
    const total = Math.round(lines.reduce((n, l) => n + l.total, 0) * 100) / 100;
    const next: OrderExpenseBill = {
      ...bill, lines, amount: total ? String(total) : "", baseCurrency: at.baseCurrency, date: /^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "") ? input.date : bill.date || today(), remarks: String(input.remarks ?? "").slice(0, 1000),
      debit: (await accountOf(sql, input.debit, at, wide)) ?? accounts[at.branchId]?.[bill.type as OrderBillKind] ?? null, credit: await accountOf(sql, input.credit, at, wide), status: bill.status === "returned" ? "returned" : "draft"
    };
    if (transfer) {
      if (!(total > 0)) stop("Add at least one row with an amount.", "ZERO_TOTAL");
      if (!next.debit) stop(`The expense account for this bill is not set for ${at.branchName}. The admin sets it in General Expenses.`, "NO_DEBIT");
      if (!next.credit) stop(isUuid(input.credit?.id) ? NOT_OF_BRANCH : "Select the credit (CR) account.", "NO_CREDIT");
      if (next.debit!.id === next.credit!.id) stop("DR and CR must be two different accounts.", "SAME_ACCOUNT");
      const s = stampOf(session);
      Object.assign(next, { status: "with_admin", sentBy: s.by, sentAt: s.at, returnReason: undefined });
    }
    flow.expense_bills = bills.map((b) => (b.key === key ? next : b));
    return { bills: flow.expense_bills as OrderExpenseBill[], bill: next, at, order };
  });
  if (!transfer) return done.bills;
  // the admins of that branch and country find the bill in the Roznamcha and in the Transfer & Handover Center
  try {
    const from = await senderScope(session, done.at);
    const task = await createHandoverTransfer({
      session, transferType: "clearing_bill", sourceCountryId: from.countryId, sourceCountryBranchId: from.countryBranchId, sourceCityBranchId: from.cityBranchId,
      destCountryId: done.at.countryId, destCountryBranchId: done.at.countryBranchId, destCityBranchId: done.at.branchId, receiverUserId: null, sourceTable: "clearing_customer_orders", sourceId: orderId,
      narration: `Expense bill ${done.bill.serials?.entry ?? ""} is ready. Check it and post it.`, billNumber: done.bill.serials?.entry ?? null, orderReference: done.order.order_no, customerPartyName: done.order.customer_name ?? null,
      metadata: { requestedTask: `Check and post bill ${done.bill.serials?.entry ?? ""}`, billKey: `${orderId}|${key}`, targetUrl: `/dashboard/roznamcha/reports/business?bill=${encodeURIComponent(`${orderId}|${key}`)}` }
    });
    return await patchBill(orderId, key, { adminTaskId: task.id });
  } catch (e) {
    console.warn("Order bill: the admin task could not be created; the bill itself is with the admin.", e);
    return done.bills;
  }
}

const patchBill = (orderId: string, key: string, patch: Partial<OrderExpenseBill>) => changeFlow(orderId, async (_sql, _order, flow) => {
  flow.expense_bills = (flow.expense_bills ?? []).map((b: OrderExpenseBill) => (b.key === key ? { ...b, ...patch } : b));
  return flow.expense_bills as OrderExpenseBill[];
});

/** Posting and returning: an admin, and only for a bill booked in his own country or branch. */
const adminOnly = (session: ErpSession, bill?: OrderExpenseBill) => { if (!mayPostOrderBills(session) || (bill && !(bill.branchId && canAccessCityBranch(session, bill.branchId)))) stop("Only the Super Admin, the country admin or the branch admin of this bill can do this.", "ADMIN_ONLY", 403); };

export async function returnOrderBill(session: ErpSession, orderId: string, key: string, reason: string): Promise<OrderExpenseBill[]> {
  adminOnly(session);
  if (!reason.trim()) stop("Write why the bill is returned.", "REASON_REQUIRED");
  return withKeyedLock(`order-bill:${orderId}:${key}`, async () => {
    const bill = await changeFlow(orderId, async (_s, _o, flow) => findBill(flow.expense_bills ?? [], key));
    adminOnly(session, bill);
    if (bill.status !== "with_admin") stop("This bill is not waiting for the admin.", "NOT_WAITING", 409);
    if (bill.adminTaskId) await returnTransferForCorrection({ session, transferId: bill.adminTaskId, reason }).catch(() => null);
    return patchBill(orderId, key, { status: "returned", returnReason: reason.trim().slice(0, 1000), adminTaskId: undefined });
  });
}

/**
 * The admin's posting. It goes through the ERP's own expense bill (create, then transfer to the ledger), so permissions, tax rules,
 * branch currency, balance and the exactly-once guard are the same as for every other expense bill. A posting that stopped half way
 * continues with the expense bill it already made.
 */
export async function postOrderBill(session: ErpSession, req: NextRequest, orderId: string, key: string): Promise<OrderExpenseBill[]> {
  adminOnly(session);
  return withKeyedLock(`order-bill:${orderId}:${key}`, async () => {
    const { bill, order, debit, credit } = await changeFlow(orderId, async (sql, o, flow) => {
      const b = findBill(flow.expense_bills ?? [], key);
      adminOnly(session, b);
      if (b.status !== "with_admin") stop("This bill is not waiting for the admin.", "NOT_WAITING", 409);
      if (!b.debit || !b.credit || !b.branchId) stop("The bill needs its branch, a DR and a CR account.", "ACCOUNTS_MISSING");
      const cur = b.baseCurrency || "";
      return { bill: b, order: o, debit: await ledgerOf(sql, b.debit!, cur), credit: await ledgerOf(sql, b.credit!, cur) };
    });
    const call = async (route: { POST: (r: any) => Promise<Response> }, path: string, body: unknown) => {
      const headers = new Headers(req.headers);
      for (const h of ["content-length", "idempotency-key", "x-idempotency-key"]) headers.delete(h);
      headers.set("content-type", "application/json");
      const res = await route.POST(new Request_(new URL(path, req.url), { method: "POST", headers, body: JSON.stringify(body) }));
      const json: any = await res.json().catch(() => null);
      if (!res.ok) throw new ApiClientError(typeof json?.error === "string" ? json.error : "The bill could not be posted.", { status: res.status, code: json?.code || "POST_FAILED" });
      return json;
    };
    const made = await call(await import("@/app/api/erp/expenses/route"), "/api/erp/expenses", {
      header: { ...(bill.expensesBillId ? { id: bill.expensesBillId } : {}), billSerial: "AUTO", branch: bill.branchId, billDate: bill.date || today(), billMode: "attached", billTitle: TITLE[bill.type as OrderBillKind], referenceNo: order.order_no, debitLedgerId: debit, creditLedgerId: credit },
      entries: (bill.lines ?? []).map((l, i) => ({ rowSerial: i + 1, details: l.details, qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0, amount: Number(l.amount), currency: l.currency, operation: l.operation, exchangeRate: Number(l.exchangeRate) || 0, finalAmount: l.converted, taxOn: Number(l.taxPct) > 0, taxPct: Number(l.taxPct) || 0, taxAmt: l.tax, grandAmount: l.total, taxMode: Number(l.taxPct) > 0 ? "exclusive" : "exempt", taxCode: l.taxCode || null }))
    });
    await patchBill(orderId, key, { expensesBillId: made.billId });
    const booked = await db((sql) => sql`select serial_no, transferred_to_roznamcha from public.expenses_bills where id = ${made.billId}::uuid`);
    if (!(booked as Rec[])[0]?.transferred_to_roznamcha) await call(await import("@/app/api/erp/expenses/transfer/route"), "/api/erp/expenses/transfer", { billId: made.billId, debitLedgerId: debit, creditLedgerId: credit });
    if (bill.adminTaskId) await acceptHandover({ session, transferId: bill.adminTaskId }).catch(() => null).then(() => completeHandover({ session, transferId: bill.adminTaskId! })).catch(() => null);
    const s = stampOf(session);
    return patchBill(orderId, key, { status: "posted", postedBy: s.by, postedAt: s.at, voucherNo: (booked as Rec[])[0]?.serial_no ?? "" });
  });
}

/** Transferred bills that are not posted yet, each with its order: what the Roznamcha shows in red to the admins of the bill's branch and country. */
export async function waitingBills(session: ErpSession): Promise<Array<{ order: Rec; keys: string[] }>> {
  const rows = await db((sql) => sql`select * from public.clearing_customer_orders where deleted_at is null and order_flow->'expense_bills' @> '[{"status":"with_admin"}]'::jsonb order by updated_at desc limit 500`);
  const found = (rows as Rec[]).map((row) => withFlow(row)).map((order) => ({ order, keys: ((order.expense_bills ?? []) as OrderExpenseBill[]).filter((b) => b.status === "with_admin" && b.branchId && canAccessCityBranch(session, b.branchId)).map((b) => b.key) })).filter((x) => x.keys.length);
  const orders = await withRegisterFacts(found.map((x) => x.order), { bills: false });
  return found.map((x, i) => ({ order: orders[i], keys: x.keys }));
}

// ── work of our offices ───────────────────────────────────────────────────────────────────────────────────────────────

/** The sender's own branch; a login without one (Super Admin) sends inside the receiving country. */
async function senderScope(session: ErpSession, to: { countryId: string; countryBranchId?: string | null }) {
  const own = await db(async (sql) => (await branchInfo(sql, session.cityBranchIds?.[0])) ?? false);
  if (own && !session.isSuperAdmin) return { countryId: own.countryId, countryBranchId: own.countryBranchId, cityBranchId: own.branchId };
  return { countryId: session.isSuperAdmin ? to.countryId : session.countryIds?.[0] ?? to.countryId, countryBranchId: session.isSuperAdmin ? null : session.countryBranchIds?.[0] ?? null, cityBranchId: null };
}

/** Gives every chosen office user the customs work of its place, once; work that went to another user or office is taken back. */
export async function sendOfficeWork(session: ErpSession, orderId: string, only?: string | null) {
  return withKeyedLock(`order-office:${orderId}`, async () => {
    const order = await readOrder(orderId);
    const work = ownOfficeWork(order), tasks: Record<string, OfficeTask> = { ...order.office_tasks }, notes: Rec = { ...order.office_notes };
    const names: string[] = [];
    let failed = "";
    for (const [key, task] of Object.entries(tasks)) {
      if ((only && key !== only) || task.status === "completed" || work.some((w) => w.key === key && w.userId === task.userId)) continue;
      if (task.id) await rejectInterCountryTransfer({ session, transferId: task.id, reason: "The order was changed; this work went to another office." }).catch(() => null);
      delete tasks[key];
    }
    for (const w of work) {
      if ((only && w.key !== only) || tasks[w.key] || w.userId === session.userId) continue;
      try {
        const to = await db(async (sql) => {
          const city = await branchInfo(sql, w.branchId);
          if (city) return { countryId: city.countryId, countryBranchId: city.countryBranchId, cityBranchId: city.branchId as string | null };
          const [main] = await sql`select id, country_id from public.country_branches where id = ${w.branchId}::uuid and deleted_at is null`;
          if (!main) stop(`The branch ${w.branchName} was not found.`, "BRANCH_NOT_FOUND");
          return { countryId: main.country_id, countryBranchId: main.id, cityBranchId: null as string | null };
        });
        const from = await senderScope(session, to);
        const task = `${w.work.replace("_", " ")} customs: ${w.place}`;
        const sent = await createHandoverTransfer({
          session, transferType: "clearing_bill", sourceCountryId: from.countryId, sourceCountryBranchId: from.countryBranchId, sourceCityBranchId: from.cityBranchId,
          destCountryId: to.countryId, destCountryBranchId: to.countryBranchId, destCityBranchId: to.cityBranchId, receiverUserId: w.userId, sourceTable: "clearing_customer_orders", sourceId: orderId,
          orderReference: order.order_no, customerPartyName: order.customer_name ?? null, narration: `Customer order ${order.order_no}: ${task}. Fill the ${customsForm(formOf(order, w.key)).name} and write its expense bill.`,
          metadata: { requestedTask: task, currentStage: w.branchName, workKey: w.key, targetUrl: customsLink(formOf(order, w.key), orderId, w.key) }
        });
        tasks[w.key] = { id: sent.id, userId: w.userId, userName: w.userName, branchName: w.branchName, status: "sent" };
        names.push(w.userName);
      } catch (e: any) { failed = e?.message || "The work was not sent."; }
    }
    const s = stampOf(session);
    for (const p of officePlaces(order)) if (p.needed && officeChosen(p) && (!only || p.key === only) && (notes[p.key]?.mark !== officeChoiceMark(p) || (notes[p.key]?.form ?? usualForm(order, p.key)) !== formOf(order, p.key)) && (p.external || p.userId === session.userId || tasks[p.key])) notes[p.key] = { mark: officeChoiceMark(p), form: formOf(order, p.key), at: s.at, by: s.by };
    await changeFlow(orderId, async (_s, _o, flow) => { flow.office_tasks = tasks; flow.office_notes = notes; return true; });
    return { office_tasks: tasks, office_notes: notes, names, failed };
  });
}

/** The user who got the work closes it; the task in the Transfer & Handover Center closes with it. */
export async function completeOfficeWork(session: ErpSession, orderId: string, key: string) {
  const order = await readOrder(orderId), task = (order.office_tasks ?? {})[key] as OfficeTask | undefined;
  if (!task) stop("This work was not found.", "NOT_FOUND", 404);
  if (task!.userId !== session.userId && !session.isSuperAdmin) stop("Only the user who has this work can complete it.", "NOT_YOURS", 403);
  if (task!.id && task!.status !== "completed") {
    await acceptHandover({ session, transferId: task!.id }).catch(() => null); // already accepted in the Transfer Center
    await completeHandover({ session, transferId: task!.id }).catch(async (e) => {
      const [r] = (await db((sql) => sql`select status from public.inter_country_transfers where id = ${task!.id!}::uuid`)) as Rec[];
      if (r?.status !== "completed") throw e;
    });
  }
  return changeFlow(orderId, async (_s, _o, flow) => {
    flow.office_tasks = { ...flow.office_tasks, [key]: { ...flow.office_tasks?.[key], status: "completed" } };
    return { office_tasks: flow.office_tasks };
  });
}

/** One step of the way is done (customs cleared by another office, border crossed, ship arrived, delivered), or was marked by mistake. */
export async function setProgress(session: ErpSession, orderId: string, key: string, done: boolean, note?: string) {
  const order = await readOrder(orderId), step = orderStages(order).find((s) => s.key === key);
  if (!step || (step.kind !== "customs" && step.kind !== "move")) stop("This step was not found on the order.", "STEP_NOT_FOUND", 404);
  const place = key.startsWith("customs-") ? key.slice(8) : "", task = place ? (order.office_tasks ?? {})[place] as OfficeTask | undefined : undefined;
  // customs work of our own office is closed as that work, so it also leaves its user's Transfer Center
  if (task && done && task.status !== "completed") await completeOfficeWork(session, orderId, place);
  return changeFlow(orderId, async (_s, _o, flow) => {
    const { [key]: _old, ...rest } = (flow.progress ?? {}) as Rec;
    flow.progress = done ? { ...rest, [key]: { ...stampOf(session), ...(note ? { note } : {}) } } : rest;
    return { progress: flow.progress };
  });
}
// ── the clearing agent's customs forms ────────────────────────────────────────────────────────────────────────────────

/** Sends the customs work of one place to one of the four forms. */
export async function sendToCustomsForm(session: ErpSession, orderId: string, key: string, form: CustomsForm) {
  const customs_forms = await changeFlow(orderId, async (_s, order, flow) => {
    const work = customsWorks(order).find((w) => w.key === key) ?? stop("Choose the office of this customs work first.", "NO_OFFICE");
    if (work.done && work.form !== form) stop("This customs work is already cleared.", "LOCKED", 409);
    flow.customs_forms = { ...flow.customs_forms, [key]: form };
    return flow.customs_forms as Rec;
  });
  return { customs_forms, ...(await sendOfficeWork(session, orderId, key)) };
}

/** The agent's entry of one place. "Cleared" also finishes that customs step of the order and closes the user's task. */
export async function saveCustomsEntry(session: ErpSession, orderId: string, key: string, input: Rec, status: EntryStatus) {
  return withKeyedLock(`order-customs:${orderId}:${key}`, async () => {
    const order = await readOrder(orderId), work = customsWorks(order).find((w) => w.key === key) ?? stop("This customs work was not found.", "NOT_FOUND", 404), admin = mayPostOrderBills(session) && (!work.branchId || canAccessCityBranch(session, work.branchId));
    if (!admin && work.userId && work.userId !== session.userId) stop("Only the user who has this work can write it.", "NOT_YOURS", 403);
    const was = work.entry, cleared = was?.status === "cleared";
    if (cleared && !admin) stop("This entry is cleared. Only the admin can change it.", "LOCKED", 409);
    const fields = fieldsOf(work.form, await readEntrySetup()), { values: written, wrong } = readEntry(work.form, input, fields), values = keepHidden(fields, was?.values, written), next = cleared ? "cleared" : status;
    if (wrong.length) stop(`Not a valid value: ${wrong.map((x) => x.name).join(", ")}.`, "WRONG_VALUE");
    const missing = next === "cleared" ? missingToClear(work.form, values, fields) : [];
    if (missing.length) stop(`Write first: ${missing.map((x) => x.name).join(", ")}.`, "MISSING");
    if (next === "cleared" && !work.done) await setProgress(session, orderId, `customs-${key}`, true, values.declarationNo);
    return changeFlow(orderId, async (sql, now, flow) => {
      const s = stampOf(session);
      let serials = was?.form === work.form ? was.serials : undefined;
      if (!serials) {
        const at = (await branchInfo(sql, work.branchId)) ?? (await branchInfo(sql, now.city_branch_id));
        const [row] = await sql`select public.allocate_4level_serials(${`clearing_customs_${work.form}`}, ${at?.countryId ?? "GLOBAL"}, ${at?.branchId ?? "GLOBAL"}, ${customsForm(work.form).prefix}) as res`;
        if (!row?.res?.entry_serial) throw new Error("The entry number could not be given.");
        serials = { superAdmin: row.res.super_admin_serial, country: row.res.country_serial, branch: row.res.branch_serial, entry: row.res.entry_serial };
      }
      const entry: CustomsEntry = { form: work.form, status: next, serials, values, savedBy: s.by, savedAt: s.at, ...(next === "cleared" ? { clearedBy: was?.clearedBy ?? s.by, clearedAt: was?.clearedAt ?? s.at } : {}) };
      flow.customs_entries = { ...flow.customs_entries, [key]: entry };
      return { customs_entries: flow.customs_entries as Rec, progress: flow.progress as Rec, office_tasks: flow.office_tasks as Rec };
    });
  });
}

/** Remembers when the truck was confirmed and the goods completed; the step itself stays the order's own status. */
export const markStage = (session: ErpSession, orderId: string, key: "truck" | "goods") => changeFlow(orderId, async (_s, _o, flow) => {
  flow.progress = { ...flow.progress, [key]: stampOf(session) };
  return true;
});

export const setSentTo = (orderId: string, stage: string, target: Rec) => changeFlow(orderId, async (_s, _o, flow) => {
  flow.sent_to = { ...flow.sent_to, [stage]: target };
  return { sent_to: flow.sent_to };
});
