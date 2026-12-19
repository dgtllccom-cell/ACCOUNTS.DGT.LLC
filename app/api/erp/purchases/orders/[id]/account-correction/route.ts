import { NextRequest } from "next/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { correctPurchaseBookingAccounts } from "@/lib/services/purchase-booking-edit";

const paramsSchema = z.object({ id: uuidSchema });
const bodySchema = z.object({
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(1).max(500),
  debitLedgerId: uuidSchema.optional().nullable(),
  creditLedgerId: uuidSchema.optional().nullable(),
});

/** Correct the Purchase (DR) / Payable (CR) account of a posted Purchase Booking with one correcting journal entry. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);
    const body = bodySchema.parse(await request.json());
    const result = await correctPurchaseBookingAccounts({ session, orderId: params.id, body, ipAddress: request.headers.get("x-forwarded-for") });
    revalidatePath("/dashboard/purchase", "layout");
    revalidatePath("/dashboard/reports", "layout");
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
