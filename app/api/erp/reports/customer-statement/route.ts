import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorize } from "@/lib/permissions/middleware";
import { invalidRecordIdMessage, rethrowIfNextControlFlow } from "@/lib/api/response";
import { isUuid } from "@/lib/utils";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";
import { getCombinedCustomerStatement } from "@/lib/services/customer-statement-service";

/**
 * GET /api/erp/reports/customer-statement?customerId=&from=&to=
 * Combined Customer Statement — one query across every posted business AND
 * shipping transaction for a customer (see customer-statement-service.ts).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorize(session, { resource: "reports", action: "read" });

    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    if (!customerId) return NextResponse.json({ success: false, error: "customerId is required" }, { status: 400 });
    // an account number (ACC-000080) or code is not a customer id — say so instead of a uuid-cast 500
    if (!isUuid(customerId)) {
      return NextResponse.json({ success: false, code: "INVALID_ID", error: await invalidRecordIdMessage(customerId) }, { status: 400 });
    }

    if (!session.isSuperAdmin) {
      const customer = await withLocalPg((sql) => sql`
        SELECT ea.country_id
        FROM public.enterprise_accounts ea
        WHERE ea.customer_id = ${customerId} AND ea.deleted_at IS NULL
        LIMIT 1
      `);
      const customerCountryId = customer?.[0]?.country_id;
      if (customerCountryId && !session.countryIds.includes(customerCountryId)) {
        return NextResponse.json({ success: false, error: "This customer is outside your authorized scope." }, { status: 403 });
      }
    }

    const report = await getCombinedCustomerStatement(customerId, {
      session,
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      shippingOnly: isShippingDomainOnly(session)
    });

    return NextResponse.json({ success: true, data: report });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ success: false, error: error.message }, { status: error?.status || 500 });
  }
}
