import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { requireErpSession } from "@/lib/auth/session";
import { cleanSetup } from "@/lib/clearing/entry-fields";
import { addNumberName, readEntrySetup, saveEntrySetup } from "@/lib/services/clearing-entry-fields-service";

/** GET: the fields of the four customs forms, as set in the Agent Entry Master Form (names of fields only, no business data). */
export async function GET() {
  try {
    const session = await requireErpSession();
    return apiOk({ setup: await readEntrySetup(), canChange: session.isSuperAdmin === true });
  } catch (error) { return handleApiError(error); }
}

/** PUT { setup, before } keeps the fields for everyone. Super Admin only. `before` is what the form was opened with: fields changed by someone else since then are not overwritten. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only the Super Admin can change the fields of the customs forms.", 403);
    const body = await request.json().catch(() => null);
    if (!body?.setup || typeof body.setup !== "object") return apiError("INVALID", "The fields are missing.", 400);
    if (body.before !== undefined && JSON.stringify(cleanSetup(body.before)) !== JSON.stringify(await readEntrySetup())) return apiError("CHANGED", "Another user changed these fields in the meantime. Press Refresh, then make your change again.", 409);
    return apiOk({ setup: await saveEntrySetup(cleanSetup(body.setup)) });
  } catch (error) { return handleApiError(error); }
}

const newName = z.object({ name: z.string().trim().min(2).max(60), /* ISO code; empty for a country that is not known */ country: z.string().regex(/^([A-Z]{2})?$/), form: z.enum(["import", "export", "down_transit", "up_transit"]) });
/** POST { name, country, form }: "+ New" in a customs entry. Whoever may write clearing entries may add a name; changing and removing stay with the Super Admin. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const body = newName.parse(await request.json().catch(() => null));
    return apiOk({ name: await addNumberName(body.name.replace(/\s+/g, " "), body.country, body.form) }, { status: 201 });
  } catch (error) { return handleApiError(error); }
}
