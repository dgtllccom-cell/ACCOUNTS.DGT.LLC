import { NextRequest } from "next/server";
import { z } from "zod";
import { apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { listNameComponents, proposeNameComponent } from "@/lib/services/name-dictionary-service";
import { COMPONENT_TYPES } from "@/lib/name-dictionary/engine";

/** GET: browse the dictionary (status / type / search). */
export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const sp = request.nextUrl.searchParams;
    const data = await listNameComponents({
      status: sp.get("status") || null, type: sp.get("type") || null, group: sp.get("group") || null, issues: sp.get("issues") === "1", q: sp.get("q"),
      limit: Number(sp.get("limit") || 50), offset: Number(sp.get("offset") || 0)
    });
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}

const proposeSchema = z.object({
  type: z.enum(COMPONENT_TYPES),
  forms: z.object({ en: z.string().min(1).max(120), ur: z.string().max(120).optional(), fa: z.string().max(120).optional(), ar: z.string().max(120).optional(), ps: z.string().max(120).optional() }),
  notes: z.string().max(500).optional()
});

/** POST: propose a new name (always needs_review — an approver must verify it). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = proposeSchema.parse(await request.json());
    const result = await proposeNameComponent({ type: body.type, forms: body.forms, notes: body.notes ?? null, source: "user", actorId: session.userId });
    return apiCreated(result);
  } catch (error) {
    return handleApiError(error);
  }
}
