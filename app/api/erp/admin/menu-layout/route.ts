import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { readMenuLayout, writeMenuLayout } from "@/lib/ui/menu-layout";
import { isMenuPosition } from "@/lib/ui/menu-layout-model";

export const dynamic = "force-dynamic";

/** GET → { position: "side" | "top" } — any signed-in login (the shell needs it). */
export async function GET() {
  try {
    await requireErpSession();
    return apiOk({ position: await readMenuLayout() });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PUT { position } — Super Admin only; applies to every login (desktop widths). */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only Super Admin can change the menu position.", 403);
    const body = (await request.json().catch(() => null)) as { position?: unknown } | null;
    if (!isMenuPosition(body?.position)) return apiError("INVALID_POSITION", "Menu position must be side or top.", 400);
    const position = await writeMenuLayout(body!.position as "side" | "top", { userId: session.userId ?? null });
    return apiOk({ position });
  } catch (error) {
    return handleApiError(error);
  }
}
