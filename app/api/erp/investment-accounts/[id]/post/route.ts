import { NextRequest } from "next/server";
import { z } from "zod";
import { apiCreated, ApiClientError, handleApiError } from "@/lib/api/response";
import { acquireIdempotencyLock, buildReplayedResponse, commitIdempotencySuccess, releaseIdempotencyLock } from "@/lib/api/idempotency";
import { assertRoznamchaCityBranch } from "@/lib/api/roznamcha-branch-guard";
import { postRoznamchaWithErpSession } from "@/app/api/erp/roznamcha/posting";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeInvestmentPosting, getInvestmentAccess } from "@/lib/investment/access";
import { investmentDb } from "@/lib/investment/service";
import { authorize, assertFinancialAccess } from "@/lib/permissions/middleware";

export const dynamic = "force-dynamic";

const schema = z.object({
  cityBranchId: z.string().uuid(),
  direction: z.enum(["debit", "credit"]),
  amount: z.coerce.number().positive().max(1e14),
  entryDate: z.string().date(),
  description: z.string().trim().min(1).max(2000),
  referenceNo: z.string().trim().max(120).nullish()
});

const serial = (prefix: string) => `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

/** Debit / Credit of one Investment account from any authorized branch — always through the canonical Roznamcha engine. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  let lock: { key: string; tenant: string } | null = null;
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    const id = z.string().uuid().parse((await context.params).id);
    const body = schema.parse(await request.json());
    authorize(session, { resource: "roznamcha", action: "post", cityBranchId: body.cityBranchId });
    await assertRoznamchaCityBranch(session, body.cityBranchId);

    const target = await investmentDb(async (sql) => {
      const access = await getInvestmentAccess(sql, session, id);
      const [row] = await sql`
        select ea.currency, ea.status::text as status, ea.id,
               (select l.id from public.ledgers l where l.enterprise_account_id = ea.id and l.deleted_at is null and l.is_active is not false order by l.created_at limit 1) as ledger_id,
               cb.country_id, cb.country_branch_id, public.investment_business_date(cb.country_id)::text as today
        from public.enterprise_accounts ea join public.city_branches cb on cb.id = ${body.cityBranchId}::uuid and cb.deleted_at is null
        where ea.id = ${id}::uuid and ea.deleted_at is null`;
      if (!access || !row) throw new ApiClientError("Investment account not found.", { status: 404, code: "NOT_FOUND" });
      const line = { accountId: id, currency: row.currency, debit: body.direction === "debit" ? body.amount : 0, credit: body.direction === "credit" ? body.amount : 0 };
      await authorizeInvestmentPosting(sql, session, line, { countryId: row.country_id, countryBranchId: row.country_branch_id, cityBranchId: body.cityBranchId });
      if (row.status !== "active" || !row.ledger_id) throw new ApiClientError("This Investment account is not active yet.", { status: 409, code: "ACCOUNT_NOT_ACTIVE" });
      if (body.entryDate > row.today || (!access.canViewHistory && body.entryDate !== row.today)) {
        throw new ApiClientError(`Entries of this branch are posted on the current business date (${row.today}).`, { status: 422, code: "BUSINESS_DATE" });
      }
      return { ...row, line };
    });

    const lockRes = await acquireIdempotencyLock({
      req: request, scopeModule: "ROZNAMCHA", userId: session.userId, countryId: target.country_id, cityBranchId: body.cityBranchId,
      businessReference: `INVESTMENT-${id}`, payload: { id, ...body }
    });
    if (lockRes.isReplayed) return buildReplayedResponse(lockRes.responseCode || 201, lockRes.responseBody);
    if (!lockRes.acquired) throw new ApiClientError("This entry is already being processed.", { status: 409, code: "DUPLICATE_REQUEST" });
    lock = { key: lockRes.idempotencyKey, tenant: lockRes.tenantHash };

    const voucherNo = serial("INVV");
    const result = await postRoznamchaWithErpSession({
      sessionUserId: session.userId,
      session,
      body: {
        mode: "post", type: "branch", countryId: target.country_id, countryBranchId: target.country_branch_id, cityBranchId: body.cityBranchId,
        entryDate: body.entryDate, journalNo: serial("INVJ"), voucherNo, referenceNo: body.referenceNo ?? null, narration: body.description,
        sourceModule: "investment", sourceTransactionType: "investment_entry", originalLanguage: session.preferredLanguage ?? "en",
        lines: [{
          ledgerId: target.ledger_id, enterpriseAccountId: id, paymentEntryType: body.direction, description: body.description,
          debit: target.line.debit, credit: target.line.credit, currency: target.currency, exchangeRate: 1
        }]
      } as unknown as Parameters<typeof postRoznamchaWithErpSession>[0]["body"]
    });
    const response = { entryId: result.entryId, voucherNo };
    await commitIdempotencySuccess(lock.key, lock.tenant, 201, response);
    return apiCreated(response);
  } catch (error) {
    if (lock) await releaseIdempotencyLock(lock.key, lock.tenant);
    return handleApiError(error);
  }
}
