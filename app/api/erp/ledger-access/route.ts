import { NextRequest } from "next/server";
import { z } from "zod";
import { apiCreated, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { requestLedgerAccess } from "@/lib/ledger-access/service";

/** POST { ledgerId, reason } — ask to see a ledger whole; it goes to the Transfer & Handover Center (owner rule 1-Jan-2027). */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = z.object({ ledgerId: z.string().uuid(), reason: z.string().trim().max(500).optional().default("") }).parse(await request.json());
    const created = await requestLedgerAccess(session, body.ledgerId, body.reason);
    return apiCreated(created);
  } catch (error) {
    return handleApiError(error);
  }
}
