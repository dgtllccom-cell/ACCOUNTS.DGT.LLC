import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { rethrowIfNextControlFlow, handleApiError } from "@/lib/api/response";
import { authorizeTrackingWrite, effectiveTrackingDomain } from "@/lib/api/tracking-access";
import { writeAuditLog } from "@/lib/api/supabase";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { writePosition } from "@/lib/services/shipping-tracking-service";
import { shipmentTrackingService, TRACKING_EVENT_CODES } from "@/lib/services/shipment-tracking-service";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireErpSession();
    authorizeTrackingWrite(session);
    const { id } = await params;
    const body = await req.json();

    // a position written on the Shipping register: place, time and note, on an order or on an entry without an order
    if (body?.position) {
      if (effectiveTrackingDomain(session, "shipping") === "business") throw new ErpPermissionError("Shipping Line tracking is not available to a Business login.");
      const changed = await writePosition(session, id, body.position);
      if (changed) await writeAuditLog({ action: "shipping_bl_records.position", entityTable: "shipping_bl_records", entityId: changed.after.id, before: changed.before, after: changed.after, ipAddress: req.headers.get("x-forwarded-for") ?? null });
      return NextResponse.json({ ok: true, data: { saved: true } });
    }

    const {
      eventCode,
      eventName,
      locationName,
      eventTime,
      status,
      providerName,
      vesselName,
      voyageNumber,
      containerNumber,
      eta,
      remarks,
      legId,
    } = body;

    if (!eventCode || !TRACKING_EVENT_CODES.includes(eventCode)) {
      return NextResponse.json(
        { ok: false, error: { message: `Invalid event code. Must be one of: ${TRACKING_EVENT_CODES.join(", ")}` } },
        { status: 400 }
      );
    }

    const event = await shipmentTrackingService.recordTrackingEvent(
      {
        orderId: id,
        legId,
        eventCode,
        eventName,
        locationName,
        eventTime,
        status,
        providerName,
        vesselName,
        voyageNumber,
        containerNumber,
        eta,
        remarks,
      },
      session
    );

    return NextResponse.json({
      ok: true,
      data: { event },
    });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return handleApiError(err);
  }
}
