import { assertNotShippingOnly } from "@/lib/permissions/shipping-explicit-gate";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { ledgerStatementQuerySchema, uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { assertFinancialAccess } from "@/lib/permissions/middleware";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { ledgerReportService } from "@/lib/services/ledger-report-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { stripLedgerUsd } from "@/lib/reports/ledger-usd-visibility";

const querySchema = ledgerStatementQuerySchema.extend({
  ledgerId: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(5000).default(2000)
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    assertNotShippingOnly(session);
    const language = await getRequestLanguage(request.nextUrl.searchParams.get("language"));
    const allLedgerIds = request.nextUrl.searchParams.getAll("ledgerId").filter(Boolean);
    const rawLedgerId = allLedgerIds.length > 0 ? allLedgerIds.join(",") : (request.nextUrl.searchParams.get("ledgerId") ?? "");

    const query = querySchema.parse({
      ledgerId: rawLedgerId,
      // no dates asked for: the whole account
      fromDate: request.nextUrl.searchParams.get("fromDate") || "2000-01-01",
      toDate: request.nextUrl.searchParams.get("toDate") || "2099-12-31",
      limit: request.nextUrl.searchParams.get("limit") ?? undefined
    });

    authorizeApiScope(session, {
      resource: "reports",
      action: "read"
    });

    const ledgerIds = query.ledgerId.split(",");

    const { header, lines, openingBalance = 0, openingBalanceUsd = 0, onlyOwnEntries = false } = await ledgerReportService.getLedgerStatement({
      session,
      ledgerId: ledgerIds,
      fromDate: query.fromDate,
      toDate: query.toDate,
      limit: query.limit,
      language,
      includeBillDetails: request.nextUrl.searchParams.get("includeBillDetails") === "1"
    });

    if (!header) {
      return apiOk(stripLedgerUsd({
        ok: true,
        found: false,
        ledgerId: query.ledgerId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        header: null,
        lines: [],
        totals: {
          entries: 0,
          debit: 0,
          credit: 0,
          openingBalance: 0,
          balance: 0,
          usdDebit: 0,
          usdCredit: 0
        }
      }, session.isSuperAdmin));
    }

    const debitTotal = lines.reduce((t, l) => t + l.debit, 0);
    const creditTotal = lines.reduce((t, l) => t + l.credit, 0);
    const usdDebitTotal = lines.reduce((t, l) => t + (l.debit > 0 ? l.usdAmount : 0), 0);
    const usdCreditTotal = lines.reduce((t, l) => t + (l.credit > 0 ? l.usdAmount : 0), 0);
    const balance = lines.length ? lines[lines.length - 1]!.runningBalance : openingBalance;

    return apiOk(stripLedgerUsd({
      found: true,
      onlyOwnEntries,
      ledgerId: query.ledgerId,
      fromDate: query.fromDate,
      toDate: query.toDate,
      header,
      lines,
      totals: {
        entries: lines.length,
        debit: debitTotal,
        credit: creditTotal,
        openingBalance,
        openingBalanceUsd,
        balance,
        usdDebit: usdDebitTotal,
        usdCredit: usdCreditTotal
      }
    }, session.isSuperAdmin));
  } catch (error) {
    return handleApiError(error);
  }
}
