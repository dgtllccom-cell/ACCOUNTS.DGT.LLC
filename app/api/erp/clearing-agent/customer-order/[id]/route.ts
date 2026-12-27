import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { flowFromBody } from "@/lib/clearing/order-flow";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { rethrowIfNextControlFlow, invalidIdErrorOf } from "@/lib/api/response";
import { getRequestLanguage } from "@/lib/i18n/server";
import {
  deleteCustomerOrder,
  getCustomerOrderById,
  saveCustomerOrder,
  RouteContinuityError
} from "@/lib/services/clearing-customer-order-service";
import { canAccessOrder } from "@/lib/services/clearing-customer-order-scope";
import {
  CROSS_BORDER_TRUCK_MESSAGE,
  collectTruckDetailsFromBody,
  httpStatusOfError,
  isCrossBorderTruckViolation
} from "@/lib/services/clearing-customer-order-workflow-rules";

async function resolveOrderId(req: NextRequest, params: Promise<{ id: string }> | { id: string }) {
  try {
    const resolved = await Promise.resolve(params as any);
    const id = typeof resolved?.id === "string" ? resolved.id.trim() : "";
    if (id) return id;
  } catch {
    // fall back to the path segment below
  }

  const parts = new URL(req.url).pathname.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "read" });
    const id = await resolveOrderId(req, params);
    if (!id) {
      return NextResponse.json({ success: false, error: "Customer order id is required" }, { status: 400 });
    }
    const order = await getCustomerOrderById(id);
    if (!order) {
      return NextResponse.json({ success: false, error: "Customer order not found" }, { status: 404 });
    }
    if (!canAccessOrder(session, order)) {
      return NextResponse.json({ success: false, error: "Not authorized to view this order" }, { status: 403 });
    }
    return NextResponse.json({ success: true, data: order });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    const invalidId = await invalidIdErrorOf(error);
    if (invalidId) return NextResponse.json({ success: false, error: invalidId.message, code: invalidId.code }, { status: invalidId.status });
    return NextResponse.json({ success: false, error: error.message, ...(typeof error.code === "string" && /^[A-Z_]+$/.test(error.code) ? { code: error.code, fields: error.fields } : {}) }, { status: httpStatusOfError(error) });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const id = await resolveOrderId(req, params);
    if (!id) {
      return NextResponse.json({ success: false, error: "Customer order id is required" }, { status: 400 });
    }
    const existing = await getCustomerOrderById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Customer order not found" }, { status: 404 });
    }
    if (!canAccessOrder(session, existing)) {
      return NextResponse.json({ success: false, error: "Not authorized to edit this order" }, { status: 403 });
    }
    const body = await req.json();
    const requestLanguage = await getRequestLanguage(body.original_language ?? body.originalLanguage ?? null);
    const result = await saveCustomerOrder({
      id,
      customerId: body.customer_id ?? body.customerId ?? null,
      customerName: body.customer_name ?? body.customerName ?? body.supplier_name ?? body.supplierName ?? "",
      goodsId: body.goods_id ?? body.goodsId ?? null,
      goodsVariationId: body.goods_variation_id ?? body.goodsVariationId ?? null,
      goodsName: body.goods_name ?? body.goodsName ?? null,
      goodsChsCode: body.goods_chs_code ?? body.goodsChsCode ?? null,
      goodsVariationLabel: body.goods_variation_label ?? body.goodsVariationLabel ?? null,
      goodsBrand: body.goods_brand ?? body.goodsBrand ?? null,
      goodsSize: body.goods_size ?? body.goodsSize ?? null,
      goodsOriginCountryName: body.goods_origin_country_name ?? body.goodsOriginCountryName ?? null,
      routeName: body.route_name ?? body.routeName ?? null,
      shipmentType: body.shipment_type ?? body.shipmentType ?? "FCL",
      transportMode: body.transport_mode ?? body.transportMode ?? "by_sea",
      movementType: body.movement_type ?? body.movementType ?? "import",
      exporterName: body.exporter_name ?? body.exporterName ?? null,
      importerName: body.importer_name ?? body.importerName ?? null,
      notifyPartyRequired: body.notify_party_required ?? body.notifyPartyRequired ?? false,
      notifyPartyName: body.notify_party_name ?? body.notifyPartyName ?? null,
      buyerName: body.buyer_name ?? body.buyerName ?? null,
      consigneeName: body.consignee_name ?? body.consigneeName ?? null,
      loadingSource: body.loading_source ?? body.loadingSource ?? null,
      loadingSourceName: body.loading_source_name ?? body.loadingSourceName ?? null,
      loadingCountryId: body.loading_country_id ?? body.loadingCountryId ?? null,
      loadingCountryName: body.loading_country_name ?? body.loadingCountryName ?? null,
      receivingCountryId: body.receiving_country_id ?? body.receivingCountryId ?? null,
      receivingCountryName: body.receiving_country_name ?? body.receivingCountryName ?? null,
      loadingPortId: body.loading_port_id ?? body.loadingPortId ?? null,
      loadingPortName: body.loading_port_name ?? body.loadingPortName ?? null,
      destinationPortId: body.destination_port_id ?? body.destinationPortId ?? null,
      destinationPortName: body.destination_port_name ?? body.destinationPortName ?? null,
      exitBorderPortName: body.exit_border_port_name ?? body.exitBorderPortName ?? null,
      exitBorderPortId: body.exit_border_port_id ?? body.exitBorderPortId ?? null,
      exitPointType: body.exit_point_type ?? body.exitPointType ?? "border",
      entryBorderPortName: body.entry_border_port_name ?? body.entryBorderPortName ?? null,
      entryBorderPortId: body.entry_border_port_id ?? body.entryBorderPortId ?? null,
      entryPointType: body.entry_point_type ?? body.entryPointType ?? "border",
      loadingPlace: body.loading_place ?? body.loadingPlace ?? null,
      receivingPlace: body.receiving_place ?? body.receivingPlace ?? null,
      loadingCustomsRequired: body.loading_customs_required ?? body.loadingCustomsRequired ?? true,
      loadingCustomsName: body.loading_customs_name ?? body.loadingCustomsName ?? null,
      loadingCustomsPortBorder: body.loading_customs_port_border ?? body.loadingCustomsPortBorder ?? null,
      loadingCustomsHandledBy: body.loading_customs_handled_by ?? body.loadingCustomsHandledBy ?? "our_branch",
      loadingCustomsBranchId: body.loading_customs_branch_id ?? body.loadingCustomsBranchId ?? null,
      loadingCustomsBranchName: body.loading_customs_branch_name ?? body.loadingCustomsBranchName ?? null,
      loadingCustomsUserId: body.loading_customs_user_id ?? body.loadingCustomsUserId ?? null,
      loadingCustomsUserName: body.loading_customs_user_name ?? body.loadingCustomsUserName ?? null,
      loadingCustomsAgentAccountId: body.loading_customs_agent_account_id ?? body.loadingCustomsAgentAccountId ?? null,
      loadingCustomsAgentAccountName: body.loading_customs_agent_account_name ?? body.loadingCustomsAgentAccountName ?? null,
      loadingCustomsInstructions: body.loading_customs_instructions ?? body.loadingCustomsInstructions ?? null,
      loadingCustomsAssignedAt: body.loading_customs_assigned_at ?? body.loadingCustomsAssignedAt ?? null,
      receivingCustomsRequired: body.receiving_customs_required ?? body.receivingCustomsRequired ?? true,
      receivingCustomsName: body.receiving_customs_name ?? body.receivingCustomsName ?? null,
      receivingCustomsPortBorder: body.receiving_customs_port_border ?? body.receivingCustomsPortBorder ?? null,
      receivingCustomsHandledBy: body.receiving_customs_handled_by ?? body.receivingCustomsHandledBy ?? "our_branch",
      receivingCustomsBranchId: body.receiving_customs_branch_id ?? body.receivingCustomsBranchId ?? null,
      receivingCustomsBranchName: body.receiving_customs_branch_name ?? body.receivingCustomsBranchName ?? null,
      receivingCustomsUserId: body.receiving_customs_user_id ?? body.receivingCustomsUserId ?? null,
      receivingCustomsUserName: body.receiving_customs_user_name ?? body.receivingCustomsUserName ?? null,
      receivingCustomsAgentAccountId: body.receiving_customs_agent_account_id ?? body.receivingCustomsAgentAccountId ?? null,
      receivingCustomsAgentAccountName: body.receiving_customs_agent_account_name ?? body.receivingCustomsAgentAccountName ?? null,
      receivingCustomsInstructions: body.receiving_customs_instructions ?? body.receivingCustomsInstructions ?? null,
      receivingCustomsAssignedAt: body.receiving_customs_assigned_at ?? body.receivingCustomsAssignedAt ?? null,
      finalDestinationCountryId: body.final_destination_country_id ?? body.finalDestinationCountryId ?? null,
      finalDestinationCountryName: body.final_destination_country_name ?? body.finalDestinationCountryName ?? null,
      finalDestinationState: body.final_destination_state ?? body.finalDestinationState ?? null,
      finalDestinationCity: body.final_destination_city ?? body.finalDestinationCity ?? null,
      finalDestinationStateProvinceId: body.final_destination_state_province_id ?? body.finalDestinationStateProvinceId ?? null,
      finalDestinationDistrictId: body.final_destination_district_id ?? body.finalDestinationDistrictId ?? null,
      finalDestinationCityId: body.final_destination_city_id ?? body.finalDestinationCityId ?? null,
      finalDestinationAddress: body.final_destination_address ?? body.finalDestinationAddress ?? null,
      cargoDetails: body.cargo_details ?? body.cargoDetails ?? null,
      expectedLoadingDate: body.expected_loading_date ?? body.expectedLoadingDate ?? null,
      remarks: body.remarks ?? null,
      status: body.status ?? "pending",
      partyLinks: body.party_links ?? body.partyLinks ?? undefined,
      legs: body.legs ?? undefined,
      loadingAllocations: body.loading_allocations ?? body.loadingAllocations ?? undefined,
      originalLanguage: requestLanguage,
      // Scope columns are never re-writable via PATCH by a non-super-admin — a
      // scoped user editing their own order keeps its existing scope untouched;
      // only super admin can re-tag an order to a different country/branch/agent.
      countryId: session.isSuperAdmin ? (body.country_id ?? body.countryId ?? existing.country_id) : existing.country_id,
      countryBranchId: session.isSuperAdmin ? (body.country_branch_id ?? body.countryBranchId ?? existing.country_branch_id) : existing.country_branch_id,
      cityBranchId: session.isSuperAdmin ? (body.city_branch_id ?? body.cityBranchId ?? existing.city_branch_id) : existing.city_branch_id,
      clearingAgentId: session.isSuperAdmin ? (body.clearing_agent_id ?? body.clearingAgentId ?? existing.clearing_agent_id) : existing.clearing_agent_id,
      truckId: body.truck_id ?? body.truckId ?? null,
      truckRegistrationType: body.truck_registration_type ?? body.truckRegistrationType ?? null,
      truckNumber: body.truck_number ?? body.truckNumber ?? null,
      truckDriverName: body.truck_driver_name ?? body.truckDriverName ?? null,
      truckDriverMobile: body.truck_driver_mobile ?? body.truckDriverMobile ?? null,
      truckOwnerName: body.truck_owner_name ?? body.truckOwnerName ?? null,
      truckTransportCompany: body.truck_transport_company ?? body.truckTransportCompany ?? null,
      truckDetails: collectTruckDetailsFromBody(body),
      goodsItems: Array.isArray(body.goods_items ?? body.goodsItems) ? (body.goods_items ?? body.goodsItems) : undefined,
      loadType: body.load_type ?? body.loadType ?? null,
      importScenario: body.import_scenario ?? body.importScenario ?? null,
      loadingStateProvinceId: body.loading_state_province_id ?? body.loadingStateProvinceId ?? null,
      loadingDistrictId: body.loading_district_id ?? body.loadingDistrictId ?? null,
      loadingCityId: body.loading_city_id ?? body.loadingCityId ?? null,
      loadingAreaId: body.loading_area_id ?? body.loadingAreaId ?? null,
      receivingStateProvinceId: body.receiving_state_province_id ?? body.receivingStateProvinceId ?? null,
      receivingDistrictId: body.receiving_district_id ?? body.receivingDistrictId ?? null,
      receivingCityId: body.receiving_city_id ?? body.receivingCityId ?? null,
      receivingAreaId: body.receiving_area_id ?? body.receivingAreaId ?? null,
      loadingSourceWarehouseId: body.loading_source_warehouse_id ?? body.loadingSourceWarehouseId ?? null,
      loadingSourceContainerRef: body.loading_source_container_ref ?? body.loadingSourceContainerRef ?? null,
      goodsQuantity: body.goods_quantity ?? body.goodsQuantity ?? null,
      goodsUnit: body.goods_unit ?? body.goodsUnit ?? null,
      goodsBagsCartons: body.goods_bags_cartons ?? body.goodsBagsCartons ?? null,
      goodsGrossWeight: body.goods_gross_weight ?? body.goodsGrossWeight ?? null,
      goodsEmptyWeight: body.goods_empty_weight ?? body.goodsEmptyWeight ?? null,
      goodsNetWeight: body.goods_net_weight ?? body.goodsNetWeight ?? null,
      flow: flowFromBody(body),
      flowOrder: body
    });



    return NextResponse.json({ success: true, data: result.order, party_links: result.partyLinks, legs: result.legs, loading_allocations: result.loadingAllocations });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    const invalidId = await invalidIdErrorOf(error);
    if (invalidId) return NextResponse.json({ success: false, error: invalidId.message, code: invalidId.code }, { status: invalidId.status });
    if (error instanceof RouteContinuityError) {
      return NextResponse.json({ success: false, error: error.message, code: "ROUTE_NOT_CONTINUOUS" }, { status: 400 });
    }
    if (isCrossBorderTruckViolation(error)) {
      return NextResponse.json({ success: false, error: CROSS_BORDER_TRUCK_MESSAGE, code: "CROSS_BORDER_TRUCK_RULE" }, { status: 422 });
    }
    return NextResponse.json({ success: false, error: error.message, ...(typeof error.code === "string" && /^[A-Z_]+$/.test(error.code) ? { code: error.code, fields: error.fields } : {}) }, { status: httpStatusOfError(error) });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "delete" });
    const id = await resolveOrderId(req, params);
    if (!id) {
      return NextResponse.json({ success: false, error: "Customer order id is required" }, { status: 400 });
    }
    const existing = await getCustomerOrderById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Customer order not found" }, { status: 404 });
    }
    if (!canAccessOrder(session, existing)) {
      return NextResponse.json({ success: false, error: "Not authorized to delete this order" }, { status: 403 });
    }
    const deleted = await deleteCustomerOrder(id);
    return NextResponse.json({ success: true, data: deleted });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    const invalidId = await invalidIdErrorOf(error);
    if (invalidId) return NextResponse.json({ success: false, error: invalidId.message, code: invalidId.code }, { status: invalidId.status });
    return NextResponse.json({ success: false, error: error.message, ...(typeof error.code === "string" && /^[A-Z_]+$/.test(error.code) ? { code: error.code, fields: error.fields } : {}) }, { status: httpStatusOfError(error) });
  }
}
