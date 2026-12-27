import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { rethrowIfNextControlFlow, handleApiError } from "@/lib/api/response";
import { authorizeTrackingRead, effectiveTrackingDomain } from "@/lib/api/tracking-access";
import { trackingDetail } from "@/lib/services/shipping-tracking-service";
import { t } from "@/lib/i18n/ui";
import { shipmentTrackingService } from "@/lib/services/shipment-tracking-service";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireErpSession();
    authorizeTrackingRead(session);
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    // one line of the Shipping register: its route, messages and whether this login may write a position
    if (searchParams.get("view") === "board") {
      const data = effectiveTrackingDomain(session, "shipping") === "business" ? null : await trackingDetail(session, id);
      return data ? NextResponse.json({ ok: true, data }) : NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, "trks.err_not_found", "This shipment was not found.") } }, { status: 404 });
    }
    const domainParam = searchParams.get("domain") || "both";
    const domain = (["business", "shipping", "both"].includes(domainParam) ? domainParam : "both") as "business" | "shipping" | "both";

    const tracking = await shipmentTrackingService.getTrackingDetails(id, domain, session);

    if (!tracking) {
      return NextResponse.json(
        { ok: false, error: { message: "Shipment tracking record not found" } },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      data: tracking,
    });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return handleApiError(err);
  }
}
