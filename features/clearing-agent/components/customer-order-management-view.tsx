"use client";

import { DemoBigFigure, DemoCard as KitCard, DemoCards, DemoTile, DemoTileRow, DemoTopBar, DEMO_CARD_COLORS, demoGhostBtn, demoNewBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { printScreen } from "@/lib/reports/print-dom-fragment";
import { LocationHierarchySelect } from "@/features/locations/components/location-hierarchy-select";
import { LiveReportCardMenu } from "@/features/clearing-agent/components/live-report-card-menu";
import { pl } from "@/lib/reports/print-label";
import React, { Fragment, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  BadgeInfo,
  Building2,
  BarChart3,
  ShoppingCart,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Container,
  Download,
  Eye,
  FileText,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  Repeat2,
  Route,
  Save,
  Search,
  Truck,
  Users,
  Warehouse,
  Wallet,
  CreditCard,
  Ship,
  Globe2,
  Filter,
  MoreVertical,
  MoreHorizontal,
  Calendar,
  Layers,
  Scale,
  Sparkles,
  ChevronDown,
  Trash2,
  X,
  Hash,
  Train,
  User,
  ArrowRightLeft,
  Clock,
  RotateCcw,
  Activity,
  AlertTriangle,
  Copy,
  Check,
  ShieldCheck,
  UserCheck,
  Phone,
  Mail,
  FileDown,
  PenTool,
  MessageCircle,
  Flag,
  Upload,
  Info
} from "lucide-react";

import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { CustomerAccountCard } from "@/components/erp/customer-account-card";
import { SimpleModal } from "@/components/ui/simple-modal";
import { Th } from "@/components/ui/translated-th";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { SmartSearchFilter, type SmartFilterState } from "@/components/ui/smart-search-filter";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import type { ClearingCustomerOrderRow, PartyLinkInput, PartyRoleKey } from "@/lib/services/clearing-customer-order-service";
import { TruckEntryPicker, type TruckEntryValue } from "@/features/clearing-agent/components/truck-entry-picker";
import { GoodsPicker, type GoodsPickerValue } from "@/features/goods-master/components/goods-picker";
import { WarehousePicker } from "@/features/warehouses/components/warehouse-picker";
import { ClearingAgentPicker } from "@/features/shipping/components/clearing-agent-picker";
import { ShippingLinePicker } from "@/features/shipping/components/shipping-line-picker";
import { LocationPicker, GatePicker, CustomsOfficePicker } from "@/features/location-master/components/location-picker";
import { useBranchUserContext, type BranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { DocumentAttachmentIcon } from "@/components/documents/document-attachment-icon";
import { VoiceDictateButton } from "@/components/voice-dictate-button";
import { invalidateLocationCache, listCities } from "@/features/locations/location-api";
import { useSetActiveRecord } from "@/lib/support/active-record-context";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import {
  BranchScopeDropdown,
  type BranchScopeValue,
  type BranchScopeCountry,
  type BranchScopeCountryBranch,
  type BranchScopeCityBranch
} from "@/features/purchases/components/branch-scope-dropdown";
import { CustomerOrderActivityTimelineModal } from "@/features/clearing-agent/components/customer-order-activity-timeline-modal";
import { CustomerOrderReturnCorrectionModal } from "@/features/clearing-agent/components/customer-order-return-correction-modal";
import {
  CustomerOrderBranchAssignmentModal,
  type BranchAssignmentUser
} from "./customer-order-branch-assignment-modal";
import type { LocationMasterStart } from "@/features/location-master/components/location-master-view";
import { CustomerOrderTransitCard, type TransitStage } from "@/features/clearing-agent/components/customer-order-transit-card";
import { CustomerOrderBillChoice } from "@/features/clearing-agent/components/customer-order-bill-choice";
import { CustomerOrderMyTask } from "@/features/clearing-agent/components/customer-order-my-task";
import type { Office, OfficeChoice, OfficeLists } from "@/features/clearing-agent/components/customer-order-office-fields";
import { CustomerOrderOfficeMessages, type OfficeNote } from "@/features/clearing-agent/components/customer-order-office-messages";
import { CustomerOrderTransportPlan, partName } from "@/features/clearing-agent/components/customer-order-transport-plan";
import { mainPartKey, partsWithoutTruck, transportPlan, type Carrier } from "@/lib/clearing/transport-plan";
import { formOf, usualForm, type CustomsForm } from "@/lib/clearing/customs-entries";
import { CustomsFormSelect } from "@/features/clearing-agent/components/customs-form-select";
import { missingOffices, officeChoiceMark, officeChosen, officePlaces, ownOfficeWork, type OfficeTask } from "@/lib/clearing/office-work";
import { CustomerOrderGoodsMaster } from "@/features/clearing-agent/components/customer-order-goods-master";
import { apiPost } from "@/lib/api/client";
import { CustomerOrderCustomsRow } from "@/features/clearing-agent/components/customer-order-customs-row";
import { CustomerOrderSendPanel, type SendStage, type SendTarget, type SentRecord } from "@/features/clearing-agent/components/customer-order-send-panel";
import { openCustomerOrderPrint } from "@/lib/reports/customer-order-print";
import { CustomerOrderReportTop } from "@/features/clearing-agent/components/customer-order-report-top";
import { CustomerOrderTypeSelect } from "@/features/clearing-agent/components/customer-order-type-select";
import { CustomerOrderStepStrip, type OrderStep } from "@/features/clearing-agent/components/customer-order-step-strip";
import { ShipTypeField } from "@/components/forms/ship-type-field";
import { SHIP_ROUTES, mainMode, routeOf, type ShipRoute, type ShipType } from "@/lib/purchases/booking-steps";
import { ORDER_MODE, missingRoutePoints, operationFlow, withLegOffices, orderShipForm, orderShipRouteLabel, orderShipTypeLabel, scenarioRule, shipTypeFits } from "@/lib/clearing/customer-order-flows";
import { CustomerOrderTempTruckModal } from "@/features/clearing-agent/components/customer-order-temp-truck-modal";
import { CustomerOrderAssignmentCard } from "@/features/clearing-agent/components/customer-order-assignment-card";
import { CustomerOrderPartnerBillsPanel } from "@/features/clearing-agent/components/customer-order-partner-bills-panel";
import { CustomerOrderInsurancePanel } from "@/features/clearing-agent/components/customer-order-insurance-panel";
import { CustomerOrderRegistryFiltersPopover, type CustomerOrderFilterValues } from "@/features/clearing-agent/components/customer-order-registry-filters-popover";
import { CustomerOrderMovementModal } from "@/features/clearing-agent/components/customer-order-movement-modal";
import { CustomerOrderMovementSpecs } from "@/features/clearing-agent/components/customer-order-movement-specs";
import { CustomerOrderShipmentTypeModal } from "@/features/clearing-agent/components/customer-order-shipment-type-modal";
import { CustomerOrderOperationTypeModal } from "@/features/clearing-agent/components/customer-order-operation-type-modal";
import { CustomerOrderCorridorModal } from "@/features/clearing-agent/components/customer-order-corridor-modal";
import { CustomerOrderFleetPickerModal } from "@/features/clearing-agent/components/customer-order-fleet-picker-modal";
import { CustomerOrderExternalTruckDialog, type ExternalTruckFormData } from "@/features/clearing-agent/components/customer-order-external-truck-dialog";
import { CustomerOrderReviewSubmitView } from "@/features/clearing-agent/components/customer-order-review-submit-view";
import { CustomerOrderCrossStuffingDialog } from "@/features/clearing-agent/components/customer-order-cross-stuffing-dialog";
import { billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { CustomerOrderOtherDetails } from "@/features/clearing-agent/components/customer-order-other-details";
import { useTruckTypes } from "@/features/clearing-agent/components/truck-type-select";
import { blankVehicle, stuffingLabel, stuffingMissing, type CrossStuffing } from "@/lib/clearing/cross-stuffing";
import { orderBills, warehouseSlot, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { CustomerOrderWarehouseModal } from "@/features/clearing-agent/components/customer-order-warehouse-modal";
import { CustomerOrderFullDetailsView } from "@/features/clearing-agent/components/customer-order-full-details-view";
import {
  isTruckPlaceholder,
  legTruckRegistrationType,
  parseJsonArray,
  parseJsonObject,
  stage1bMissing,
  temporaryTruckProblems,
  validateGoodsItems,
  violatesCrossBorderTruckRule
} from "@/lib/services/clearing-customer-order-workflow-rules";

type TransportMode = "by_sea" | "by_road" | "by_air" | "by_rail";
type MovementType = "import" | "export" | "re_export" | "transit" | "up_transit" | "down_transit" | "domestic";
type GoodsPlaceKind = "company_warehouse" | "customer_warehouse" | "other" | "cross_stuffing";
type LoadingSource = "shipping_warehouse" | "customer_warehouse" | "container" | "port_terminal" | "border_yard" | "other";
type LoadType = "full_truck" | "partial_load" | "container_haulage";
type LegTransportMode = "by_sea" | "by_road" | "by_air" | "by_rail";
type ClearanceType = "import" | "export" | "transit" | "re_export";
type DutyTreatment = "duty_payable" | "no_duty_exempt" | "transit_bonded" | "pending";
type LegCustomsStatus = "not_applicable" | "pending" | "submitted" | "cleared" | "held" | "rejected";

// One goods line, sourced from more than one warehouse/location — the order's own
// goods_id/goods_name/goods_quantity remains the single order-level total; this is
// only the breakdown of WHERE that total quantity is being picked up from.
type LoadingAllocation = {
  id?: string;
  rowSerial: number;
  warehouseId: string;
  warehouseName: string;
  sourceLocationText: string;
  quantity: string;
  unit: string;
  remarks: string;
};

function emptyLoadingAllocation(rowSerial: number): LoadingAllocation {
  return { rowSerial, warehouseId: "", warehouseName: "", sourceLocationText: "", quantity: "", unit: "", remarks: "" };
}

function getCanonicalOrderSerials(order: any, countryName?: string, branchName?: string) {
  const rawNo = order?.order_no || `CL-ORD-202609-${order?.id?.slice(0, 4) || "0001"}`;
  const match = rawNo.match(/(?:ORD-)?(\d{6})-(\d+)/);
  const period = match ? match[1] : (order?.created_at ? new Date(order.created_at).toISOString().slice(0, 7).replace("-", "") : "202609");
  const seq = match ? match[2] : (order?.id ? order.id.slice(0, 4).toUpperCase() : "0001");

  const cName = order?.country_name || countryName || order?.loading_country_name || "UAE";
  let countryCode = "AE";
  const cLower = String(cName).toLowerCase();
  if (cLower.includes("pak")) countryCode = "PK";
  else if (cLower.includes("afg")) countryCode = "AF";
  else if (cLower.includes("iran")) countryCode = "IR";
  else if (cLower.includes("uzb")) countryCode = "UZ";
  else if (cLower.includes("ind")) countryCode = "IN";
  else if (cLower.includes("uae") || cLower.includes("emirates")) countryCode = "AE";

  const bName = order?.branch_name || branchName || "Main";
  let branchCode = "BR";
  const bLower = String(bName).toLowerCase();
  if (bLower.includes("karachi") || bLower.includes("khi")) branchCode = "KHI";
  else if (bLower.includes("lahore") || bLower.includes("lhe")) branchCode = "LHE";
  else if (bLower.includes("dubai") || bLower.includes("dxb")) branchCode = "DXB";
  else if (bLower.includes("kabul") || bLower.includes("kbl")) branchCode = "KBL";
  else branchCode = (String(bName).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()) || "HQ";

  return {
    superAdminSerial: `SA-ORD-${period}-${seq}`,
    countrySerial: `${countryCode}-ORD-${period}-${seq}`,
    branchSerial: `${branchCode}-ORD-${period}-${seq}`,
    entrySerial: rawNo
  };
}

type RouteLeg = {
  id?: string;
  legNo: number;
  fromCountryId: string;
  fromCountryName: string;
  toCountryId: string;
  toCountryName: string;
  fromLocationText: string;
  toLocationText: string;
  fromLocationId: string;
  toLocationId: string;
  fromGateId?: string;
  fromGateName?: string;
  toGateId?: string;
  toGateName?: string;
  customsOfficeId?: string;
  customsOfficeName?: string;
  customsTreatment?: string;
  transportMode: LegTransportMode | "";
  responsibleCountryBranchId: string;
  responsibleCityBranchId: string;
  responsibleClearingAgentId: string;
  truckId: string;
  truckRegistrationType: "registered" | "temporary" | "";
  truckNumber: string;
  truckDriverName: string;
  truckDriverMobile: string;
  shippingLineId: string;
  vesselName: string;
  voyageNumber: string;
  containerNumber: string;
  sealNumber: string;
  blNumber: string;
  portOfLoading: string;
  portOfDischarge: string;
  etd: string;
  eta: string;
  customsCountryId: string;
  customsPointText: string;
  customsClearingAgentId: string;
  clearanceType: ClearanceType | "";
  dutyTreatment: DutyTreatment | "";
  dutyAmount: string;
  dutyCurrency: string;
  dutyPayer: string;
  customsReceiptRef: string;
  customsClearanceDate: string;
  plannedDeparture: string;
  actualDeparture: string;
  plannedArrival: string;
  actualArrival: string;
  status: string;
  handoverId: string;
  remarks: string;
  responsibleUserId: string;
  billOfEntryNo: string;
  pgmNumber: string;
  declarationReference: string;
  taxAmount: string;
  otherCharges: string;
  customsStatus: LegCustomsStatus | "";
  estimatedExpenseAmount: string;
  actualExpenseAmount: string;
  expenseCurrency: string;
  currentTaskId?: string | null;
  airlineName: string;
  flightNumber: string;
  airwayBillNo: string;
  railwayOperator: string;
  wagonNumber: string;
  railContainerNumber: string;
  handlerType?: "our_branch" | "external_partner" | "";
  branchCountryId?: string;
  branchCountryName?: string;
  branchId?: string;
  branchName?: string;
  assignedUserId?: string;
  assignedUserName?: string;
  exitBorderPortName?: string;
  partnerType?: string;
  partnerName?: string;
  partnerAccountId?: string;
  partnerAccountNumber?: string;
  partnerCountryName?: string;
  insuranceRequired?: boolean;
  insurance_required?: boolean;
};

function emptyLeg(legNo: number, transportMode: LegTransportMode | "" = ""): RouteLeg {
  return {
    legNo, fromCountryId: "", fromCountryName: "", toCountryId: "", toCountryName: "",
    fromLocationText: "", toLocationText: "", fromLocationId: "", toLocationId: "",
    fromGateId: "", fromGateName: "", toGateId: "", toGateName: "", customsOfficeId: "", customsOfficeName: "", transportMode,
    responsibleCountryBranchId: "", responsibleCityBranchId: "", responsibleClearingAgentId: "",
    truckId: "", truckRegistrationType: "", truckNumber: "", truckDriverName: "", truckDriverMobile: "",
    shippingLineId: "", vesselName: "", voyageNumber: "", containerNumber: "", sealNumber: "", blNumber: "",
    portOfLoading: "", portOfDischarge: "", etd: "", eta: "",
    customsCountryId: "", customsPointText: "", customsClearingAgentId: "", clearanceType: "", dutyTreatment: "",
    dutyAmount: "", dutyCurrency: "", dutyPayer: "", customsReceiptRef: "", customsClearanceDate: "",
    plannedDeparture: "", actualDeparture: "", plannedArrival: "", actualArrival: "",
    status: "pending", handoverId: "", remarks: "",
    responsibleUserId: "", billOfEntryNo: "", pgmNumber: "", declarationReference: "",
    taxAmount: "", otherCharges: "", customsStatus: "not_applicable",
    estimatedExpenseAmount: "", actualExpenseAmount: "", expenseCurrency: "", currentTaskId: null,
    airlineName: "", flightNumber: "", airwayBillNo: "",
    railwayOperator: "", wagonNumber: "", railContainerNumber: "",
    handlerType: "our_branch", partnerType: "", partnerName: "",
    partnerAccountId: "", partnerAccountNumber: "", partnerCountryName: ""
  };
}

type AccountRow = {
  id: string;
  code: string;
  name: string;
  kind?: string | null;
  currency?: string | null;
  status?: string | null;
  current_balance?: string | number | null;
  opening_balance?: string | number | null;
  customer_id?: string | null;
  company_id?: string | null;
  country_id?: string | null;
  country_branch_id?: string | null;
  city_branch_id?: string | null;
  account_number?: string | null;
  manual_reference_number?: string | null;
};

type CustomerRow = {
  id: string;
  customer_name: string;
  name?: string;
  company_name: string | null;
  contact_person: string | null;
  mobile: string | null;
  phone?: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  country_id?: string | null;
  person_code?: string | null;
  country_name?: string | null;
  city_name?: string | null;
  tax_number?: string | null;
  trn?: string | null;
};

type CityRow = { id: string; name: string };
type ClearingAgentRow = { id: string; name: string };
type ShippingLineRow = { id: string; name: string };

type CompanyRow = {
  id: string;
  name: string;
  legal_name: string | null;
  owner_name?: string | null;
  address?: string | null;
  country_id?: string | null;
  city_name?: string | null;
};

type CountryRow = { id: string; name: string };
type PortRow = { id: string; port_name: string; country_id?: string | null; transport_type?: string | null };

type PartySelection = {
  customerId: string;
  customerName: string;
  companyId: string;
  companyName: string;
  addressText: string;
  addressSource: string;
};

export type CustomerOrderGoodsItem = {
  id?: string;
  goodsId: string;
  goodsName: string;
  goodsChsCode?: string;
  goodsVariationId?: string;
  goodsVariationLabel?: string;
  size?: string;
  brandQuality?: string;
  originCountry?: string;
  unit: string;
  quantity: string;
  kgPerQty: string;
  totalKg: string;
  grossWeight?: string;
  emptyWeight?: string;
  netWeight?: string;
  currency?: string;
  rate?: string;
  finalAmount?: string;
  qualityReport?: string;
  /** Lot name, quality/inspection reference and PER-UNIT tare (total tare stays in emptyWeight). */
  lotName?: string;
  qualityRef?: string;
  emptyKgPerUnit?: string;
  warehouseSourceType: "same" | "company_warehouse" | "customer_warehouse" | "other" | "cross_stuffing";
  crossStuffing?: CrossStuffing | null;
  warehouseType?: "company" | "customer" | "other" | string;
  warehouseId: string;
  warehouseAccountId?: string;
  warehouseName: string;
  warehouseAddressText: string;
  /** delivery / facility location ids from the Location Management master */
  facilityCountryId?: string;
  facilityStateProvinceId?: string;
  facilityCityId?: string;
  facilityPostalCode?: string;
  facilityAddressDetail?: string;
  contactPerson?: string;
  contactPhone?: string;
  photoUrl?: string;
  photoName?: string;
  remarks?: string;

  allotName?: string;
  wAcc?: string;
  priceType?: string;
  divideType?: string;
  currency1?: string;
  rate1?: string;
  op?: string;
  currency2?: string;
  rate2?: string;

  // Compatibility fields for Live Report & UI
  goods_name?: string;
  qty_unit?: string;
  kg_per_qty?: string;
  total_weight_kg?: string;
  packaging_type?: string;
  bags_cartons?: string;
  warehouse_source?: string;
  warehouse_name?: string;
};

// ── Enum → localized label helpers ─────────────────────────────────────────────
// Raw enum values ("by_sea", "import", "truck_confirmed", "shipping_warehouse") are data, not UI.
// Every place that shows one must go through these so the screen follows the active language.
const comT = (lang: string, key: string, fallback: string) => t(lang as never, ("com." + key) as never, fallback);

function transportModeLabel(lang: string, mode: string | null | undefined): string {
  const m = String(mode || "by_sea").toLowerCase();
  const k = m.includes("air") ? "by_air" : m.includes("road") ? "by_road" : m.includes("rail") || m.includes("train") ? "by_rail" : "by_sea";
  const fb: Record<string, string> = { by_sea: "By Sea", by_road: "By Road", by_air: "By Air", by_rail: "By Train" };
  return comT(lang, "mode_" + k, fb[k]);
}

function transportModeDescLabel(lang: string, mode: string | null | undefined): string {
  const m = String(mode || "by_sea").toLowerCase();
  if (m.includes("air")) return comT(lang, "mode_desc_air", "Air Cargo");
  if (m.includes("road")) return comT(lang, "mode_desc_road", "Land / Trucking");
  if (m.includes("rail") || m.includes("train")) return comT(lang, "mode_desc_rail", "Rail Freight");
  return comT(lang, "mode_desc_sea", "Ocean Vessel");
}

function movementTypeLabel(lang: string, movement: string | null | undefined): string {
  const m = String(movement || "import").toLowerCase();
  const fb: Record<string, string> = { import: "Import", export: "Export", re_export: "Re-export", up_transit: "Up Transit", down_transit: "Down Transit", transit: "Transit", domestic: "Domestic" };
  return comT(lang, "mv_" + (fb[m] ? m : "import"), fb[m] || "Import");
}

function movementFlowLabel(lang: string, movement: string | null | undefined): string {
  const m = String(movement || "import").toLowerCase();
  if (m === "export") return comT(lang, "mv_flow_export", "Local → Foreign");
  if (m === "re_export") return comT(lang, "mv_flow_re_export", "Foreign → Foreign");
  if (m.includes("transit")) return comT(lang, "mv_flow_transit", "Cross-Border");
  return comT(lang, "mv_flow_import", "Foreign → Local");
}

function truckRegTypeLabel(lang: string, value: string | null | undefined): string {
  const v = String(value || "").toLowerCase();
  if (v === "temporary" || v === "hired") return comT(lang, "reg_temporary", "Temporary (Hired)");
  if (v === "permanent") return comT(lang, "reg_permanent", "Permanent");
  if (v === "registered") return comT(lang, "reg_registered", "Registered");
  return value ? String(value) : "—";
}

function orderStatusLabel(lang: string, status: string | null | undefined): string {
  const s = String(status || "").toLowerCase();
  const map: Record<string, [string, string]> = {
    pending: ["pending", "Pending"],
    draft: ["status_draft", "Draft"],
    booking_confirmed: ["ord_booking_confirmed", "Booking Confirmed"],
    truck_confirmed: ["ord_truck_confirmed", "Truck Confirmed"],
    completed: ["status_completed", "Completed"],
    approved: ["ord_approved", "Approved"],
    returned_for_correction: ["ord_returned", "Returned for Correction"],
    rejected: ["ord_rejected", "Rejected"]
  };
  const hit = map[s];
  if (hit) return comT(lang, hit[0], hit[1]);
  return s ? s.replace(/_/g, " ") : comT(lang, "ord_pending_confirmation", "Pending Confirmation");
}

function partyRoleLabel(lang: string, roleKey: string | null | undefined): string {
  const k = String(roleKey || "");
  return k ? comT(lang, "role_" + k, k.replace(/_/g, " ")) : "";
}

/** Index of the ROAD leg the truck is assigned to (-1 when the route has no road leg). */
function resolveTruckLegIndex(legs: any[], truckLegNo?: string | number | null): number {
  const road = (legs || []).map((l, i) => ({ l, i })).filter((x) => x.l?.transportMode === "by_road");
  if (!road.length) return -1;
  const byNo = truckLegNo ? road.find((x) => String(x.l.legNo) === String(truckLegNo)) : undefined;
  if (byNo) return byNo.i;
  const withTruck = road.find((x) => x.l.truckNumber && !isTruckPlaceholder(x.l.truckNumber));
  return (withTruck ?? road[0]).i;
}

/** Gross, TOTAL tare and net (= gross − total tare) of one goods row — the single source for every screen. */
function goodsWeights(g: Partial<CustomerOrderGoodsItem>) {
  const qty = Number(g.quantity) || 0;
  const gross = Number(g.grossWeight || g.totalKg) || 0;
  const tare = Number(g.emptyWeight) || (Number(g.emptyKgPerUnit) || 0) * qty;
  return { qty, gross, tare, net: Math.max(0, gross - tare) };
}
/** Truck Registration links the driver and transporter as persons; the order needs their name and mobile written. */
const truckWithPeople = (k: any) => ({
  ...k, driver_name: k.driver_name || k.driver_display_name || "", driver_mobile: k.driver_mobile || k.driver_display_mobile || "",
  transport_company: k.transport_company || k.transporter_display_name || k.company_display_name || "", owner_name: k.owner_name || k.owner_display_name || ""
});
const roundKg = (n: number, digits = 3) => Number(n.toFixed(digits));

function roundPrecision(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

function calculateGoodsItemFinancials(g: Partial<CustomerOrderGoodsItem>) {
  const qtyNo = Number(g.quantity) || 0;
  const kgPerQty = Number(g.kgPerQty) || 0;
  const rawGross = Number(g.grossWeight || g.totalKg) || 0;
  const totalGrossWeight = rawGross > 0 ? rawGross : (qtyNo > 0 && kgPerQty > 0 ? qtyNo * kgPerQty : 0);

  const emptyKgs = Number(g.emptyKgPerUnit) || 0;
  const rawTare = Number(g.emptyWeight) || 0;
  const totalEmptyWeight = rawTare > 0 ? rawTare : (qtyNo > 0 && emptyKgs > 0 ? qtyNo * emptyKgs : 0);

  const netWeight = Math.max(0, totalGrossWeight - totalEmptyWeight);
  const tons = netWeight > 0 ? Number((netWeight / 1000).toFixed(3)) : 0;

  const rate1 = Math.max(0, Number(g.rate1 || g.rate) || 0);
  const rate2 = Math.max(0, Number(g.rate2) || 0);
  const op = g.op === "/" ? "/" : "*";
  const priceType = g.priceType || "P/KGs";
  const divideType = g.divideType || "D/KGs";

  let primaryAmount = 0;
  if (priceType === "P/TON") {
    primaryAmount = tons * rate1;
  } else if (priceType === "P/BAG" || priceType === "P/ITEM") {
    primaryAmount = qtyNo * rate1;
  } else {
    if (divideType === "D/TON") {
      primaryAmount = tons * rate1;
    } else {
      primaryAmount = netWeight * rate1;
    }
  }

  let finalAmount = 0;
  if (rate2 > 0) {
    if (op === "/") {
      finalAmount = primaryAmount / rate2;
    } else {
      finalAmount = primaryAmount * rate2;
    }
  } else {
    finalAmount = primaryAmount;
  }

  return {
    totalGrossWeight: roundPrecision(totalGrossWeight, 2),
    totalEmptyWeight: roundPrecision(totalEmptyWeight, 2),
    netWeight: roundPrecision(netWeight, 2),
    tons: roundPrecision(tons, 3),
    primaryAmount: roundPrecision(primaryAmount, 2),
    finalAmount: roundPrecision(finalAmount, 2)
  };
}

/** Customs wording follows the customs operation — an import is never labelled "In-Transit". */
function customsStageLabel(lang: string, movement: string | null | undefined): string {
  const m = String(movement || "import").toLowerCase();
  if (m === "export") return comT(lang, "export_clearance_badge", "Export Clearance");
  if (m === "re_export") return comT(lang, "reexport_clearance_badge", "Re-export Clearance");
  if (m.includes("transit")) return comT(lang, "cust_badge_transit", "Transit Customs");
  return comT(lang, "import_clearance_badge", "Import Clearance");
}

/** Port-master transport kind a route point must have for a given transport mode. */
function portKindForMode(mode: string | null | undefined): string {
  const m = String(mode || "");
  return m === "by_road" ? "road" : m === "by_air" ? "air" : m === "by_sea" ? "sea" : "";
}

/** "Port" for Sea, "Border / loading point" for Road, "Airport" for Air, "Rail terminal" for Train. */
function locationRoleLabel(lang: string, role: "loading" | "entry" | "exit" | "discharge", mode: string | null | undefined): string {
  const kind = String(mode || "by_sea").replace("by_", "") || "sea";
  const fb: Record<string, Record<string, string>> = {
    loading: { sea: "Port of Loading", road: "Loading Point / Border", air: "Airport of Departure", rail: "Loading Rail Terminal" },
    entry: { sea: "Entry Seaport", road: "Entry Border", air: "Entry Airport", rail: "Entry Rail Terminal" },
    exit: { sea: "Exit Port", road: "Exit Border", air: "Exit Airport", rail: "Exit Rail Terminal" },
    discharge: { sea: "Port of Discharge", road: "Discharge Point / Border", air: "Airport of Arrival", rail: "Discharge Rail Terminal" }
  };
  const k = fb[role][kind] ? kind : "sea";
  return comT(lang, `loc_${role}_${k}`, fb[role][k]);
}

function loadingSourceLabel(lang: string, source: string | null | undefined): string {
  const s = String(source || "");
  if (!s) return "—";
  return t(lang as never, ("comv.ls_" + s) as never, s.replace(/_/g, " "));
}

export function defaultGoodsItem(): CustomerOrderGoodsItem {
  return {
    goodsId: "",
    goodsName: "",
    goodsChsCode: "",
    goodsVariationId: "",
    goodsVariationLabel: "",
    size: "",
    brandQuality: "",
    originCountry: "",
    unit: "Bags",
    quantity: "",
    kgPerQty: "",
    totalKg: "",
    grossWeight: "",
    emptyWeight: "",
    emptyKgPerUnit: "0.10",
    lotName: "",
    qualityRef: "",
    netWeight: "",
    currency: "USD",
    rate: "",
    finalAmount: "",
    qualityReport: "",
    allotName: "",
    wAcc: "",
    priceType: "P/KGs",
    divideType: "D/KGs",
    currency1: "USD",
    rate1: "",
    op: "*",
    currency2: "PKR",
    rate2: "",
    warehouseSourceType: "company_warehouse",
    warehouseId: "",
    warehouseName: "",
    warehouseAddressText: "",
    photoUrl: "",
    photoName: "",
    remarks: "",
    goods_name: "",
    qty_unit: "Bags",
    kg_per_qty: "",
    total_weight_kg: "",
    packaging_type: "Bags",
    bags_cartons: "",
    warehouse_source: "company",
    warehouse_name: ""
  };
}

export function getRouteCountryFlag(name: string): string {
  const n = (name || "").toLowerCase();
  if (n.includes("dubai") || n.includes("uae") || n.includes("emirates") || n.includes("jebel") || n.includes("sharjah") || n.includes("abu dhabi")) return "🇦🇪";
  if (n.includes("iran") || n.includes("bandar") || n.includes("chabahar") || n.includes("tehran")) return "🇮🇷";
  if (n.includes("afghanistan") || n.includes("kabul") || n.includes("kandahar") || n.includes("herat") || n.includes("torkham") || n.includes("chaman") || n.includes("spin boldak") || n.includes("jalalabad") || n.includes("islam qala")) return "🇦🇫";
  if (n.includes("pakistan") || n.includes("karachi") || n.includes("lahore") || n.includes("peshawar") || n.includes("gwadar") || n.includes("qasim")) return "🇵🇰";
  if (n.includes("uzbekistan") || n.includes("tashkent") || n.includes("termez") || n.includes("samarkand")) return "🇺🇿";
  if (n.includes("india") || n.includes("mumbai") || n.includes("nhava") || n.includes("delhi")) return "🇮🇳";
  if (n.includes("china") || n.includes("yiwu") || n.includes("guangzhou") || n.includes("urumqi")) return "🇨🇳";
  if (n.includes("tajikistan") || n.includes("dushanbe")) return "🇹🇯";
  if (n.includes("turkmenistan") || n.includes("ashgabat")) return "🇹🇲";
  if (n.includes("turkey") || n.includes("istanbul") || n.includes("mersin")) return "🇹🇷";
  if (n.includes("oman") || n.includes("muscat") || n.includes("sohar")) return "🇴🇲";
  if (n.includes("saudi") || n.includes("riyadh") || n.includes("jeddah")) return "🇸🇦";
  return "📍";
}

export function parseRouteStops(routeStr: string): string[] {
  if (!routeStr) return [];
  return routeStr.split(/➔|->|→|\s+via\s+|,/i).map((s) => s.trim()).filter(Boolean);
}

const EMPTY_FORM = {
  // Serials & Timestamps
  order_date: "",
  order_time: "",
  super_admin_serial: "",
  global_serial: "",
  country_serial: "",
  branch_serial: "",
  entry_serial: "",
  order_no: "",
  status: "pending",

  // 1A Customer & Basics
  customer_id: "",
  customer_name: "",
  shipment_type: "FCL",
  transport_mode: "by_road" as TransportMode,
  shipment_mode: "by_road" as TransportMode,
  movement_type: "import" as MovementType,
  import_scenario: "collect_from_origin" as "collect_from_origin" | "arrived_at_entry",
  operation_type: "import",
  // way of travel chosen from Settings → Loading Types; transport_mode keeps the way the goods start with
  ship_route: "",
  ship_modes: [] as string[],
  // empty until the order type is chosen: the rest of the first step opens then
  movement_scenario: "",
  service_type: "standard",
  cargo_type: "general_cargo",
  incoterms: "CIF",

  // Booking details
  booking_country_name: "",
  booking_branch_name: "",
  booking_branch_address: "",
  entered_by_name: "",

  // 1A Loading & Exit (Origin)
  loading_date: new Date().toISOString().split("T")[0],
  loading_place: "",
  loading_customs_required: true,
  loading_customs_name: "",
  loading_customs_port_border: "",
  loading_customs_handled_by: "our_branch" as "our_branch" | "external_agent",
  loading_customs_branch_id: "",
  loading_customs_branch_name: "",
  loading_customs_user_id: "",
  loading_customs_user_name: "",
  loading_customs_agent_account_id: "",
  loading_customs_agent_account_name: "",
  loading_customs_agent_account_code: "",
  loading_customs_instructions: "",
  loading_customs_assigned_at: "",

  // 1A Receiving & Entry (Destination)
  receiving_date: new Date(Date.now() + 86400000).toISOString().split("T")[0],
  receiving_place: "",
  receiving_customs_required: true,
  receiving_customs_name: "",
  receiving_customs_port_border: "",
  receiving_customs_handled_by: "our_branch" as "our_branch" | "external_agent",
  receiving_customs_agent_account_id: "",
  receiving_customs_agent_account_name: "",
  receiving_customs_agent_account_code: "",
  receiving_customs_branch_id: "",
  receiving_customs_branch_name: "",
  receiving_customs_user_id: "",
  receiving_customs_user_name: "",
  receiving_customs_instructions: "",
  receiving_customs_assigned_at: "",

  // 1A Final Destination
  final_destination_country_id: "",
  final_destination_country_name: "",
  final_destination_state: "",
  final_destination_city: "",
  final_destination_address: "",
  final_destination_state_province_id: "",
  final_destination_district_id: "",
  final_destination_city_id: "",
  final_destination_city_code: "",

  // 1B Truck & Pre-Carriage
  truck_assignment_mode: "permanent" as "permanent" | "hired" | "later",
  truck_leg_no: "" as string,
  truck_mode: "permanent" as "permanent" | "hired" | "later",
  truck_registration_type: "registered" as "registered" | "temporary",
  truck_id: "",
  truck_number: "",
  truck_driver_name: "",
  truck_driver_mobile: "",
  truck_owner_name: "",
  truck_transport_company: "",
  truck_po_ref: "",
  // Human-readable description of the picked fleet truck (display only). The stored
  // truck_details column is a JSON object owned by the 1B confirmation, built at save time.
  truck_description: "",
  truck_vehicle_type: "Container Trailer",
  truck_arrival_time: "",
  truck_loading_location: "",
  truck_status: "Pending",
  truck_photo_url: "",
  truck_photo_name: "",
  current_stage: "1A",

  // 1B Dates
  planned_pickup_date: "",
  actual_pickup_date: "",
  planned_dispatch_date: "",
  actual_dispatch_date: "",

  // 1B Multi-Goods
  goods_items: [defaultGoodsItem()] as CustomerOrderGoodsItem[],

  // 1B Loading Details
  load_type: "" as LoadType | "",
  loading_source: "shipping_warehouse" as LoadingSource,
  loading_source_name: "",
  loading_source_warehouse_id: "",
  loading_source_container_ref: "",
  cargo_details: "",
  expected_loading_date: new Date().toISOString().split("T")[0],

  // 1C Dynamic Route Fields (Mode-specific)
  // By Road
  exit_border_port_id: "",
  exit_border_port_name: "",
  planned_border_exit_date: "",
  entry_border_port_id: "",
  entry_border_port_name: "",
  border_entry_date: "",
  destination_state_province: "",
  destination_city: "",
  final_delivery_location: "",

  // Dynamic Route Aliases for Live Report
  route_origin_warehouse: "",
  route_exit_border: "",
  route_planned_exit_date: "",
  route_entry_border: "",
  route_entry_date: "",
  route_dest_state_city: "",
  route_final_delivery_location: "",

  // By Sea
  loading_port_id: "",
  loading_port_name: "",
  destination_port_id: "",
  destination_port_name: "",

  // By Air
  origin_airport_id: "",
  origin_airport_name: "",
  destination_airport_id: "",
  destination_airport_name: "",
  route_origin_airport: "",
  route_dest_airport: "",

  // By Train
  origin_rail_station: "",
  destination_rail_station: "",
  route_origin_station: "",
  route_dest_station: "",

  // 1C Operational Tracking Dates
  planned_departure_date: "",
  actual_departure_date: "",
  planned_arrival_date: "",
  actual_arrival_date: "",

  // Locations / Countries
  loading_country_id: "",
  loading_country_name: "",
  loading_state_province_id: "",
  loading_district_id: "",
  loading_city_id: "",
  loading_city_name: "",
  loading_area_id: "",
  loading_gate_id: "",
  loading_gate_name: "",
  loading_customs_office_id: "",
  receiving_country_id: "",
  receiving_country_name: "",
  receiving_state_province_id: "",
  receiving_district_id: "",
  receiving_city_id: "",
  receiving_city_name: "",
  receiving_area_id: "",
  receiving_gate_id: "",
  receiving_gate_name: "",
  receiving_customs_office_id: "",
  route_name: "",
  customs_point_text: "",
  customs_clearance_office: "",

  // Legacy single-goods and parties fields for full backward compatibility
  goods_id: "",
  goods_variation_id: "",
  goods_name: "",
  goods_chs_code: "",
  goods_variation_label: "",
  goods_brand: "",
  goods_size: "",
  goods_category: "",
  goods_variety: "",
  goods_origin_country_id: "",
  goods_origin_country_name: "",
  goods_quantity: "",
  goods_unit: "",
  goods_bags_cartons: "",
  goods_gross_weight: "",
  goods_empty_weight: "",
  goods_net_weight: "",
  exporter_name: "",
  importer_name: "",
  notify_party_required: false,
  notify_party_name: "",
  buyer_name: "",
  consignee_name: "",
  remarks: "",
  // who each next piece of work was sent to: truck, goods, review
  sent_to: {} as Partial<Record<SendStage, SentRecord>>,
  expense_bills: [] as OrderExpenseBill[],
  bill_choices: {} as Record<string, boolean>,
  customs_forms: {} as Record<string, CustomsForm>,
  office_notes: {} as Record<string, OfficeNote>,
  carriers: {} as Record<string, Carrier>,
  other_bills: [] as Array<{ id: string; title: string }>,
  office_tasks: {} as Record<string, OfficeTask>,
  cargo_insurance: false,
  step1b_assignee_id: "",
  step1b_assignee_name: "",
  step1b_handover_notes: "",
  step1c_assignee_id: "",
  step1c_assignee_name: "",
  step1c_handover_notes: "",
  exit_point_type: "border" as "border" | "port",
  entry_point_type: "border" as "border" | "port",
  routing_mode: "direct" as "direct" | "transit",
  intermediate_stages: [] as TransitStage[],
  legs: [] as RouteLeg[],
  loadingAllocations: [] as LoadingAllocation[]
};

type FormDataState = typeof EMPTY_FORM;
type SetFormData = Dispatch<SetStateAction<FormDataState>>;

function emptyPartySelection(): PartySelection {
  return {
    customerId: "",
    customerName: "",
    companyId: "",
    companyName: "",
    addressText: "",
    addressSource: ""
  };
}

function emptyPartyState(): Record<PartyRoleKey, PartySelection> {
  return {
    supplier: emptyPartySelection(),
    importer: emptyPartySelection(),
    exporter: emptyPartySelection(),
    notify_party: emptyPartySelection(),
    buyer: emptyPartySelection(),
    consignee: emptyPartySelection()
  };
}

function normalize(value: string | null | undefined) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function optionLabelFromCustomer(row: CustomerRow) {
  return row.company_name ? `${row.customer_name} (${row.company_name})` : row.customer_name;
}

function optionLabelFromCompany(row: CompanyRow) {
  return row.legal_name ? `${row.name} (${row.legal_name})` : row.name;
}

function guessAddressOptions(
  selection: PartySelection,
  customers: CustomerRow[],
  companies: CompanyRow[],
  orderLinks: ClearingCustomerOrderRow[]
) {
  const options = new Map<string, SearchSelectOption>();
  const customer = customers.find((item) => item.id === selection.customerId);
  const company = companies.find((item) => item.id === selection.companyId);

  const addOption = (source: string, text?: string | null) => {
    const value = String(text || "").trim();
    if (!value) return;
    if (options.has(value)) return;
    options.set(value, {
      value,
      label: source ? `${value} • ${source}` : value,
      keywords: [value, source].filter(Boolean).join(" ")
    });
  };

  addOption("Customer master", customer?.address);
  addOption("Company master", company?.address);
  for (const order of orderLinks) {
    for (const link of order.party_links ?? []) {
      if (link.party_customer_id === selection.customerId && link.party_company_id === selection.companyId) {
        addOption(`Saved in ${order.order_no}`, link.selected_address_text);
      }
    }
  }

  if (selection.addressText) {
    addOption(selection.addressSource || "Selected", selection.addressText);
  }

  return Array.from(options.values());
}

function deriveLinkedCompanies(
  roleKey: PartyRoleKey,
  selection: PartySelection,
  customers: CustomerRow[],
  companies: CompanyRow[],
  orders: ClearingCustomerOrderRow[]
) {
  const linked = new Map<string, SearchSelectOption>();
  const customer = customers.find((item) => item.id === selection.customerId);
  const partyNeedle = normalize(customer?.customer_name || selection.customerName);
  const companyNeedle = normalize(customer?.company_name || selection.companyName);
  const rowNeedles = [partyNeedle, companyNeedle, normalize(customer?.contact_person), normalize(customer?.mobile), normalize(customer?.email)]
    .filter(Boolean);

  const addCompany = (company: CompanyRow | { id: string; name: string; legal_name?: string | null; owner_name?: string | null; address?: string | null }) => {
    const label = optionLabelFromCompany(company as CompanyRow);
    if (linked.has(company.id)) return;
    linked.set(company.id, {
      value: company.id,
      label,
      keywords: [company.name, (company as any).legal_name, (company as any).owner_name, (company as any).address, label].filter(Boolean).join(" ")
    });
  };

  for (const order of orders) {
    for (const link of order.party_links ?? []) {
      if (link.role_key !== roleKey) continue;
      if (link.party_customer_id && link.party_customer_id !== selection.customerId) continue;
      if (link.party_company_id) {
        const company = companies.find((item) => item.id === link.party_company_id);
        addCompany(company || { id: link.party_company_id, name: link.party_company_name || "Company" });
      }
    }
  }

  for (const company of companies) {
    const haystack = normalize([company.name, company.legal_name, company.owner_name, company.address].filter(Boolean).join(" "));
    if (!rowNeedles.length || rowNeedles.some((needle) => needle && haystack.includes(needle))) {
      addCompany(company);
    }
    if (partyNeedle && haystack.includes(partyNeedle)) addCompany(company);
    if (companyNeedle && haystack.includes(companyNeedle)) addCompany(company);
  }

  if (selection.companyId) {
    const current = companies.find((item) => item.id === selection.companyId);
    if (current) addCompany(current);
  }

  return Array.from(linked.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function summaryValue(value?: string | null) {
  return value && value.trim().length > 0 ? value : "-";
}

function getOrderProgress(order: ClearingCustomerOrderRow) {
  const hasGoods = Boolean(order.goods_id || order.goods_name);
  const hasSupplier = Boolean(order.customer_name);
  const hasShipping = Boolean(order.importer_name || order.exporter_name);
  const hasLogistics = Boolean(order.loading_country_id || order.receiving_country_id || order.loading_port_id || order.route_name);

  // Fallback text lives at the tt() call site (see prog.labelKey usage below), not
  // here, so a real English literal is never duplicated outside a translation call
  // (i18n-ui-guard's hardcoded-string check flags literals it can't trace through
  // a returned object). The `com.progress_*` keys below are already fully translated.
  if (hasGoods && hasSupplier && hasShipping && hasLogistics) {
    return { step: 4, labelKey: "progress_complete", color: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800" };
  }
  if (hasGoods && hasSupplier && hasShipping) {
    return { step: 3, labelKey: "progress_step3", color: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800" };
  }
  if (hasGoods && hasSupplier) {
    return { step: 2, labelKey: "progress_step2", color: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800" };
  }
  return { step: 1, labelKey: "progress_step1", color: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" };
}

function PartyRolePanel({
  roleKey,
  label,
  required = false,
  selection,
  onChange,
  customers,
  companies,
  customerOptions,
  companyOptions,
  orders,
  disabled = false,
  lang,
  onCreateNew
}: {
  roleKey: PartyRoleKey;
  label: string;
  required?: boolean;
  selection: PartySelection;
  onChange: (next: PartySelection) => void;
  customers: CustomerRow[];
  companies: CompanyRow[];
  customerOptions: SearchSelectOption[];
  companyOptions: SearchSelectOption[];
  orders: ClearingCustomerOrderRow[];
  disabled?: boolean;
  lang: string;
  onCreateNew?: () => void;
}) {
  const tt = (k: string, f: string) => t(lang as never, ("com." + k) as never, f);
  const selectedCustomer = customers.find((item) => item.id === selection.customerId);
  const selectedCompany = companies.find((item) => item.id === selection.companyId);
  const effectiveCompanyName = selection.companyName || selectedCompany?.name || "";
  const effectiveAddress = selection.addressText || selectedCompany?.address || selectedCustomer?.address || "";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
        <div className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-blue-600" />
          <span>{label}</span>
          {required ? <span className="text-rose-500 font-bold">*</span> : null}
        </div>
        {selection.customerId ? (
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap">
            ✓ {selection.customerName}
          </span>
        ) : null}
      </div>

      {/* 1. Customer / Person / Ledger Select */}
      <div>
        <SearchSelect
          label={`${t(lang, "comv.customer_person_name", "Customer / Person Name")} *`}
          value={selection.customerId}
          placeholder={disabled ? t(lang as never, "common.loading" as never, "Loading...") : `${t(lang, "comv.select_customer_account", "Select Customer Account")} — ${label}`}
          options={customerOptions}
          createButtonPlacement={onCreateNew ? "inside" : undefined}
          createLabel={onCreateNew ? t(lang, "customers.add_new_customer", "+ Add New Customer") : undefined}
          onCreateNew={onCreateNew}
          onValueChange={(customerId) => {
            const customer = customers.find((item) => item.id === customerId);
            const guessedCompany = companies.find((comp) => {
              const haystack = normalize([comp.name, comp.legal_name, comp.owner_name, comp.address].filter(Boolean).join(" "));
              const needles = [
                normalize(customer?.company_name),
                normalize(customer?.customer_name),
                normalize(customer?.contact_person),
                normalize(customer?.mobile),
                normalize(customer?.whatsapp),
                normalize(customer?.email)
              ].filter(Boolean);
              return needles.some((needle) => needle && haystack.includes(needle));
            });

            onChange({
              ...selection,
              customerId,
              customerName: customer?.customer_name || selection.customerName,
              companyId: selection.companyId || guessedCompany?.id || "",
              companyName: selection.companyName || guessedCompany?.name || customer?.company_name || "",
              addressText: selection.addressText || guessedCompany?.address || customer?.address || "",
              addressSource: selection.addressSource || (guessedCompany?.address ? "Company master" : customer?.address ? "Customer master" : "Direct input")
            });
          }}
          disabled={disabled}
          searchPlaceholder={tt("search_customer_ph", "Search by customer name, company, contact...")}
          emptyLabel={tt("no_customers", "No matching customers found")}
        />
      </div>

      {/* 2. Company / Business Direct Dropdown */}
      <div>
        <SearchSelect
          label={t(lang, "comv.company_business_name", "Company / Business Name")}
          value={selection.companyId}
          placeholder={t(lang, "comv.select_company_optional", "Select Company (Optional)...")}
          options={companyOptions}
          onValueChange={(companyId) => {
            const comp = companies.find((item) => item.id === companyId);
            onChange({
              ...selection,
              companyId,
              companyName: comp?.name || "",
              addressText: selection.addressText || comp?.address || "",
              addressSource: comp?.address ? "Company master" : selection.addressSource
            });
          }}
          disabled={disabled}
          searchPlaceholder={t(lang, "comv.search_company_name_ph", "Search company name...")}
          emptyLabel={t(lang, "comv.no_matching_companies", "No matching companies found")}
        />
      </div>

      {/* 3. Direct Address Field */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300">
          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
          <span>{t(lang, "comv.address_billing_shipping", "Address / Billing / Shipping")}</span>
        </label>
        <input
          type="text"
          value={selection.addressText}
          onChange={(e) =>
            onChange({
              ...selection,
              addressText: e.target.value,
              addressSource: "Direct input"
            })
          }
          placeholder={t(lang, "comv.enter_address_ph", "Enter address or select from master...")}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

      {/* Summary Box */}
      {(selection.customerName || effectiveCompanyName || effectiveAddress) ? (
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-[11px] space-y-1 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex justify-between">
            <span className="text-slate-500 font-semibold">{t(lang, "comv.party_colon", "Party:")}</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">{selection.customerName || "-"}</span>
          </div>
          {effectiveCompanyName ? (
            <div className="flex justify-between">
              <span className="text-slate-500 font-semibold">{t(lang, "comv.company_colon", "Company:")}</span>
              <span className="font-bold text-blue-700 dark:text-blue-300">{effectiveCompanyName}</span>
            </div>
          ) : null}
          {effectiveAddress ? (
            <div className="flex justify-between text-slate-600 dark:text-slate-400 whitespace-normal break-words">
              <span className="text-slate-500 font-semibold">{t(lang, "comv.address_colon", "Address:")}</span>
              <span className="whitespace-normal break-words max-w-[240px]">{effectiveAddress}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function formatOrderCompleteRoute(order: any): string {
  if (!order) return "—";
  if (Array.isArray(order.intermediate_stages) && order.intermediate_stages.length > 0) {
    const origin = order.loading_country_name || order.loading_place || "Origin";
    const originLoc = order.loading_place && order.loading_place !== origin ? ` (${order.loading_place})` : "";
    const dest = order.receiving_country_name || order.receiving_place || order.destination_city || "Destination";
    const destLoc = order.receiving_place && order.receiving_place !== dest ? ` (${order.receiving_place})` : "";
    const stages = order.intermediate_stages.map((s: any) => {
      const c = s.countryName || s.countryId || "Stage";
      const branchOrOp = [s.branchName, s.operation ? String(s.operation).toUpperCase() : ""].filter(Boolean).join(" • ");
      return branchOrOp ? `${c} [${branchOrOp}]` : c;
    });
    return `${origin}${originLoc} ➔ ${stages.join(" ➔ ")} ➔ ${dest}${destLoc}`;
  }

  if (Array.isArray(order.legs) && order.legs.length > 1) {
    const parts: string[] = [];
    order.legs.forEach((leg: any, idx: number) => {
      if (idx === 0) {
        const origin = leg.fromCountryName || leg.fromLocationText || order.loading_country_name || "Origin";
        const originLoc = leg.fromLocationText && leg.fromLocationText !== origin ? ` (${leg.fromLocationText})` : "";
        parts.push(`${origin}${originLoc}`);
      }
      const dest = leg.toCountryName || leg.toLocationText || "Stop";
      const branchOrOp = [leg.branchName, leg.customsTreatment ? String(leg.customsTreatment).toUpperCase() : ""].filter(Boolean).join(" • ");
      const extra = branchOrOp ? ` [${branchOrOp}]` : "";
      parts.push(`${dest}${extra}`);
    });
    return parts.join(" ➔ ");
  }

  if (order.route_name && String(order.route_name).trim()) {
    return order.route_name;
  }

  const origin = order.loading_country_name || order.loading_location_name || order.loading_place || "Origin";
  const dest = order.receiving_country_name || order.receiving_location_name || order.receiving_place || "Destination";
  return `${origin} ➔ ${dest}`;
}

export function checkStepAccess(
  userCtx: { context: BranchUserContext | null } | null | undefined,
  stepKey: "1a" | "1b" | "1c"
): { canView: boolean; canEdit: boolean } {
  if (!userCtx?.context) return { canView: true, canEdit: true };
  if (userCtx.context.isSuperAdmin) return { canView: true, canEdit: true };

  const perms = userCtx.context.permissions || [];
  if (perms.includes("*")) return { canView: true, canEdit: true };

  const stepPermKey = `customer_orders:step_${stepKey}`;
  const hasStepWildcard =
    perms.includes(`${stepPermKey}:*`) ||
    perms.includes("customer_orders:*") ||
    perms.includes("clearing_agent:*");

  if (hasStepWildcard) return { canView: true, canEdit: true };

  const canView =
    perms.includes(`${stepPermKey}:read`) ||
    perms.includes(`${stepPermKey}:view`) ||
    perms.includes(`${stepPermKey}:create`) ||
    perms.includes(`${stepPermKey}:update`) ||
    perms.includes(`${stepPermKey}:edit`);

  const canEdit =
    perms.includes(`${stepPermKey}:create`) ||
    perms.includes(`${stepPermKey}:update`) ||
    perms.includes(`${stepPermKey}:edit`);

  const hasAnyStepSpecificPerm = perms.some((p) => p.startsWith("customer_orders:step_"));
  if (!hasAnyStepSpecificPerm) {
    const hasGeneralOrderView =
      perms.includes("customer_orders:view") ||
      perms.includes("customer_orders:read") ||
      perms.includes("clearing_agent:view") ||
      perms.includes("clearing_agent:read");
    const hasGeneralOrderEdit =
      perms.includes("customer_orders:create") ||
      perms.includes("customer_orders:edit") ||
      perms.includes("customer_orders:update") ||
      perms.includes("clearing_agent:create") ||
      perms.includes("clearing_agent:edit");
    return {
      canView: hasGeneralOrderView || perms.length === 0,
      canEdit: hasGeneralOrderEdit || perms.length === 0
    };
  }

  return { canView, canEdit };
}

/** Settings → Loading & Receiving master, opened over the order. Loaded only when it is opened. */
const RouteMasterWindow = React.lazy(() => import("@/features/location-master/components/route-master-window"));
/** Settings → Loading Types: By Sea, By Road, with transit, and the types the users named themselves. */
const LoadingTypesManager = React.lazy(() => import("@/features/settings/components/loading-types-manager").then((m) => ({ default: m.LoadingTypesManager })));
/** Settings → Locations: countries, states, cities and their codes. */
const LocationManagementWizard = React.lazy(() => import("@/features/locations/components/location-management-wizard").then((m) => ({ default: m.LocationManagementWizard })));
const MASTER_PLACE = { by_sea: "seaport", by_road: "land_border", by_air: "airport", by_rail: "railway_terminal" } as const;

export function CustomerOrderManagementView() {
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const userContext = useBranchUserContext();
  const searchParams = useSearchParams();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [step1SubStep, setStep1SubStep] = useState<"1A" | "1B" | "1C">("1A");
  const [e1SubSection, setE1SubSection] = useState<1 | 2>(1);
  const [showLiveReport, setShowLiveReport] = useState<boolean>(true);
  const [orders, setOrders] = useState<ClearingCustomerOrderRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [ports, setPorts] = useState<PortRow[]>([]);
  const [clearingAgents, setClearingAgents] = useState<ClearingAgentRow[]>([]);
  const [shippingLines, setShippingLines] = useState<ShippingLineRow[]>([]);
  const [countryBranches, setCountryBranches] = useState<{ id: string; name: string; countryId: string; code?: string | null }[]>([]);
  const [cityBranches, setCityBranches] = useState<{ id: string; name: string; countryBranchId: string; code?: string | null }[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<BranchAssignmentUser[]>([]);
  const [branchAssignmentModal, setBranchAssignmentModal] = useState<{
    isOpen: boolean;
    type: "loading" | "receiving";
    branchId: string;
    branchName: string;
    initialUserId?: string;
    initialInstructions?: string;
  }>({
    isOpen: false,
    type: "loading",
    branchId: "",
    branchName: "",
    initialUserId: "",
    initialInstructions: ""
  });

  const handleOpenBranchAssignmentModal = (
    type: "loading" | "receiving",
    branchId: string,
    branchName: string
  ) => {
    const initialUserId =
      type === "loading" ? formData.loading_customs_user_id : formData.receiving_customs_user_id;
    const initialInstructions =
      (type === "loading"
        ? formData.loading_customs_instructions
        : formData.receiving_customs_instructions) ||
      (type === "loading"
        ? `Please handle origin export customs formalities, seal inspection, and dispatch clearance for Order ${formData.order_no || "Draft"}.`
        : `Please coordinate import clearance, customs release, and destination delivery formalities for Order ${formData.order_no || "Draft"}.`);

    setBranchAssignmentModal({
      isOpen: true,
      type,
      branchId,
      branchName,
      initialUserId: initialUserId || "",
      initialInstructions
    });
  };

  const handleConfirmBranchAssignment = async (
    userId: string,
    userName: string,
    instructions: string
  ) => {
    const isLoad = branchAssignmentModal.type === "loading";
    setFormData((prev) => ({
      ...prev,
      ...(isLoad
        ? {
            loading_customs_branch_id: branchAssignmentModal.branchId,
            loading_customs_branch_name: branchAssignmentModal.branchName,
            loading_customs_user_id: userId,
            loading_customs_user_name: userName,
            loading_customs_instructions: instructions,
            loading_customs_assigned_at: new Date().toISOString()
          }
        : {
            receiving_customs_branch_id: branchAssignmentModal.branchId,
            receiving_customs_branch_name: branchAssignmentModal.branchName,
            receiving_customs_user_id: userId,
            receiving_customs_user_name: userName,
            receiving_customs_instructions: instructions,
            receiving_customs_assigned_at: new Date().toISOString()
          })
    }));

    if (userId) {
      void fetch("/api/erp/user-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${isLoad ? "Export" : "Import"} Customs Task - ${formData.order_no || "Order"}`,
          instructions,
          assignedTo: userId,
          countryBranchId: branchAssignmentModal.branchId,
          relatedModule: "clearing_agent",
          relatedRecordTable: "clearing_customer_orders",
          relatedRecordId: editingOrderId || undefined,
          relatedRecordLabel: formData.order_no || "Customer Order",
          priority: "normal"
        })
      }).catch((err) => console.error("Error creating user assignment task:", err));
    }

    setBranchAssignmentModal((prev) => ({ ...prev, isOpen: false }));
  };
  const [loadingCities, setLoadingCities] = useState<CityRow[]>([]);
  const [receivingCities, setReceivingCities] = useState<CityRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState("");
  // Step 4 final confirm: instead of resetting immediately, offer "Continue Myself"
  // vs. "Assign to Another User" (reuses the canonical TaskHandoverModal / Transfer
  // Center — same order, no duplicate record) before clearing the wizard.
  const [justCompletedOrder, setJustCompletedOrder] = useState<{ id: string; orderNo: string; countryId: string | null; customerName: string | null } | null>(null);
  const [stageHandoverPrompt, setStageHandoverPrompt] = useState<{
    orderId: string;
    orderNo: string;
    currentStepNum: number;
    currentStepTitle: string;
    nextStepNum: number;
    nextStepTitle: string;
    nextSubStep: "1A" | "1B" | "1C";
    defaultTask: string;
    transferType: "truck_task" | "goods_verification" | "shipping_handover" | "other";
  } | null>(null);
  const [handoffModalOpen, setHandoffModalOpen] = useState(false);
  const [approvalActionOrderId, setApprovalActionOrderId] = useState<string | null>(null);
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState<{ id: string; top: number; bottom: number; right: number } | null>(null);
  const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);

  // Master data lists for 1B & 1C
  const [trucksList, setTrucksList] = useState<any[]>([]);
  const [warehousesList, setWarehousesList] = useState<any[]>([]);
  const [goodsMasterList, setGoodsMasterList] = useState<any[]>([]);

  // Enterprise Branch Scope Hierarchy
  const [branchScope, setBranchScope] = useState<BranchScopeValue>({
    countryId: "",
    countryBranchId: "",
    cityBranchId: ""
  });

  // Scope Tabs: Super Admin (Global), Country Admin, Branch Admin
  const [scopeMode, setScopeMode] = useState<"super_admin" | "country" | "branch">("super_admin");
  const [selectedCountryScopeId, setSelectedCountryScopeId] = useState<string>("");
  const [selectedBranchScopeId, setSelectedBranchScopeId] = useState<string>("");

  // 4 Canonical Serials Modal State
  const [selectedOrderForSerials, setSelectedOrderForSerials] = useState<any | null>(null);
  const [copiedSerialKey, setCopiedSerialKey] = useState<string | null>(null);

  // User Queues
  const [queueTab, setQueueTab] = useState<
    "all" | "assigned_to_me" | "pending_with_me" | "completed_by_me" | "sent_to_another" | "returned"
  >("all");

  // Activity Timeline Modal State
  const [timelineModalOpen, setTimelineModalOpen] = useState(false);
  const [timelineOrder, setTimelineOrder] = useState<{ id: string; orderNo: string } | null>(null);

  // Return For Correction Modal State
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnOrderInfo, setReturnOrderInfo] = useState<{ id: string; orderNo: string; stage: "1B" | "1C" } | null>(null);

  // Live Report View States
  const [showBillMoreDetails, setShowBillMoreDetails] = useState(true);
  const [showRouteMapModal, setShowRouteMapModal] = useState(false);
  const [showVehicleMoreDetails, setShowVehicleMoreDetails] = useState(false);

  // Stage Assignment Modal State (1A -> 1B or 1B -> 1C)

  // Table filters
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [movementFilter, setMovementFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isRegistryFiltersOpen, setIsRegistryFiltersOpen] = useState<boolean>(false);
  const [registryFilters, setRegistryFilters] = useState<CustomerOrderFilterValues>({
    status: "all",
    movementType: "all",
    countryId: "all",
    branchId: "all",
    fromDate: "",
    toDate: ""
  });

  const [filterState, setFilterState] = useState<SmartFilterState>({
    query: "",
    country: "all",
    branch: "all",
    mainBranch: "all",
    status: "all"
  });
  const [viewOrder, setViewOrder] = useState<ClearingCustomerOrderRow | null>(null);
  const [partySelections, setPartySelections] = useState<Record<PartyRoleKey, PartySelection>>(emptyPartyState());
  const [formData, setFormData] = useState({ ...EMPTY_FORM });
  const [draftGoodsItem, setDraftGoodsItem] = useState<CustomerOrderGoodsItem>(defaultGoodsItem());
  const [editingGoodsIdx, setEditingGoodsIdx] = useState<number | null>(null);

  const handleEditGoodsRow = (idx: number) => {
    const item = formData.goods_items?.[idx];
    if (!item) return;
    setDraftGoodsItem({ ...item });
    setEditingGoodsIdx(idx);
    setStep1SubStep("1C");
    setCurrentStep(3);
  };

  const tt = (k: string, f: string) => t(lang, ("com." + k) as never, f);
  // Live Customer Order Report — one ⋮ menu per card (View · Edit · Report (A4) · Bill)
  const liveMenuLabels = {
    more: tt("card_more_options", "More options"),
    view: tt("card_menu_view", "View"),
    edit: tt("card_menu_edit", "Edit"),
    report: tt("card_menu_report_a4", "Report (A4)"),
    bill: tt("card_menu_bill", "Bill"),
  };
  const goToOrderStep = (n: 1 | 2 | 3 | 4) => void orderSteps[n - 1]?.go();
  /** Bills are saved by their own form; the open order only shows them again. */
  const keepBills = (expense_bills: OrderExpenseBill[]) => setFormData((c) => ({ ...c, expense_bills }));
  /** The open order in the ERP's print templates: print or PDF from the shared preview. */
  const printOrder = () => void openCustomerOrderPrint({
    lang, order: formData as Record<string, any>,
    customer: customers.find((c) => c.id === formData.customer_id), account: accounts.find((a) => a.customer_id === formData.customer_id || a.id === formData.customer_id)
  });
  const liveCardMenu = (onEdit: () => void, onView?: () => void) => (
    <LiveReportCardMenu
      labels={liveMenuLabels}
      onView={onView ?? (() => setCurrentStep(4))}
      onEdit={onEdit}
      onReport={printOrder}
      onBill={() => window.location.assign("/dashboard/clearing-agent/customer-bill")}
    />
  );
  const refreshLabel = t(lang, "common.refresh", "Refresh");

  const setActiveRecord = useSetActiveRecord();
  useEffect(() => {
    setActiveRecord(
      viewOrder?.id
        ? {
            table: "clearing_customer_orders",
            id: viewOrder.id,
            label: viewOrder.manual_bill_no || viewOrder.entry_serial || viewOrder.customer_name || undefined
          }
        : null
    );
    return () => setActiveRecord(null);
  }, [viewOrder, setActiveRecord]);

  useEffect(() => {
    void fetchInitialData();
  }, []);

  // Check URL query parameters for ?create=true, ?orderId=, ?id=, ?view=
  useEffect(() => {
    if (searchParams?.get("create") === "true") {
      setFormData({ ...EMPTY_FORM });
      setPartySelections(emptyPartyState());
      setEditingOrderId(null);
      setCurrentStep(1);
      setStep1SubStep("1A");
      setIsFormOpen(true);
      return;
    }

    const id = searchParams?.get("id") || searchParams?.get("orderId");
    const view = searchParams?.get("view");
    if (view === "report" || view === "final" || view === "details") {
      if (orders.length > 0) {
        const found = orders.find(
          (o) => o.id === id || o.order_no === id || (o as any).manual_bill_no === id
        );
        if (found) {
          setViewOrder(found);
          return;
        }
      }
    }
  }, [searchParams, orders]);

  // Listen for click-outside to close active action dropups
  useEffect(() => {
    const handleClickOutside = () => {
      setActiveActionMenuId(null);
      setActionMenuAnchor(null);
      setIsMoreActionsOpen(false);
    };
    const handleScroll = () => {
      if (activeActionMenuId) {
        setActiveActionMenuId(null);
        setActionMenuAnchor(null);
      }
    };
    window.addEventListener("click", handleClickOutside);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("click", handleClickOutside);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [activeActionMenuId]);

  // Auto-initialize branchScope once branch user context loads
  useEffect(() => {
    if (!userContext.loading && userContext.context?.branchId && !branchScope.countryBranchId) {
      setBranchScope({
        countryId: "",
        countryBranchId: userContext.context.branchId || "",
        cityBranchId: ""
      });
    }
  }, [userContext.loading, userContext.context]);

  /**
   * Re-read ONLY the orders register (one request). Saves and stage actions use this so the
   * wizard never waits on — or is frozen by — the 14-request bulk reload: a single slow or hung
   * lookup request (ports, accounts, ...) used to keep `saving` true forever and leave every
   * step button disabled.
   */
  const refreshOrders = async () => {
    try {
      const res = await fetch("/api/erp/clearing-agent/customer-order", { signal: AbortSignal.timeout(30000) });
      const json = await res.json().catch(() => null);
      if (res.ok && Array.isArray(json?.data)) setOrders(json.data);
    } catch {
      /* the next full load will correct the list */
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    setLoadError(null);
    // Every lookup request gets a deadline so one hung request cannot hold the page in "loading".
    const timed = (url: string) => fetch(url, { signal: AbortSignal.timeout(45000) });
    try {
      // Every fetch below is individually guarded: one slow/reset connection
      // (transient network blip, not a scope or data bug) must not blank the
      // whole page's orders list — it previously did, because a single failed
      // fetch inside this Promise.all rejected the whole batch, leaving
      // `orders` at its initial [] with no visible error ("0 Orders" that
      // looked like an empty register instead of a failed load).
      const [orderRes, customerRes, companyRes, countryRes, portRes, agentRes, lineRes, countryBranchRes, cityBranchRes, assigneeRes, accountRes, truckRes, warehouseRes, goodsRes] = await Promise.all([
        timed("/api/erp/clearing-agent/customer-order").catch(() => null),
        timed("/api/erp/customers?limit=250").catch(() => null),
        timed("/api/erp/companies?limit=250").catch(() => null),
        timed("/api/erp/locations/countries").catch(() => null),
        timed("/api/erp/ports?forOrder=1").catch(() => null),
        timed("/api/erp/clearing-agents?limit=200").catch(() => null),
        timed("/api/erp/shipping-lines?limit=200").catch(() => null),
        timed("/api/branch-management/country-branches").catch(() => null),
        timed("/api/branch-management/city-branches").catch(() => null),
        timed("/api/erp/user-tasks/assignees").catch(() => null),
        timed("/api/erp/accounting/accounts?limit=1000").catch(() => null),
        timed("/api/erp/master-data/trucks?selectable=true&limit=250").catch(() => null),
        timed("/api/erp/master-data/warehouses?limit=250").catch(() => null),
        timed("/api/erp/goods?limit=250").catch(() => null)
      ]);

      const [orderJson, customerJson, companyJson, countryJson, portJson, agentJson, lineJson, countryBranchJson, cityBranchJson, assigneeJson, accountJson, truckJson, warehouseJson, goodsJson] = await Promise.all([
        orderRes ? orderRes.json().catch(() => null) : null,
        customerRes ? customerRes.json().catch(() => null) : null,
        companyRes ? companyRes.json().catch(() => null) : null,
        countryRes ? countryRes.json().catch(() => null) : null,
        portRes ? portRes.json().catch(() => null) : null,
        agentRes ? agentRes.json().catch(() => null) : null,
        lineRes ? lineRes.json().catch(() => null) : null,
        countryBranchRes ? countryBranchRes.json().catch(() => null) : null,
        cityBranchRes ? cityBranchRes.json().catch(() => null) : null,
        assigneeRes ? assigneeRes.json().catch(() => null) : null,
        accountRes ? accountRes.json().catch(() => null) : null,
        truckRes ? truckRes.json().catch(() => null) : null,
        warehouseRes ? warehouseRes.json().catch(() => null) : null,
        goodsRes ? goodsRes.json().catch(() => null) : null
      ]);

      // The orders list is the one piece of data this whole page exists to
      // show — if it genuinely failed to load (network reset, non-200, bad
      // JSON), say so instead of rendering a silent, empty-looking "0 Orders"
      // register that a real orders shortage would look identical to.
      if (!orderRes || !orderRes.ok || !orderJson) {
        setLoadError(tt("orders_load_error", "Could not load the orders register. Check your connection and try again."));
      }

      const extractArray = (json: any, keys: string[]) => {
        if (!json) return [];
        if (Array.isArray(json)) return json;
        if (Array.isArray(json.data)) return json.data;
        if (json.data && typeof json.data === "object") {
          for (const key of keys) {
            if (Array.isArray(json.data[key])) return json.data[key];
          }
        }
        for (const key of keys) {
          if (Array.isArray(json[key])) return json[key];
        }
        return [];
      };

      setOrders(extractArray(orderJson, ["data", "orders", "entries"]));
      setCustomers(extractArray(customerJson, ["customers", "data"]));
      setAccounts(extractArray(accountJson, ["accounts", "data"]));
      setCompanies(extractArray(companyJson, ["companies", "data"]));
      setCountries(extractArray(countryJson, ["countries", "data"]));
      setPorts(extractArray(portJson, ["ports", "data"]));
      setClearingAgents(extractArray(agentJson, ["clearingAgents", "data"]));
      setShippingLines(extractArray(lineJson, ["shippingLines", "data"]));
      setTrucksList(extractArray(truckJson, ["trucks", "data"]).map(truckWithPeople));
      setWarehousesList(extractArray(warehouseJson, ["warehouses", "data"]));
      setGoodsMasterList(extractArray(goodsJson, ["goods", "data"]));
      setCountryBranches(
        extractArray(countryBranchJson, ["countryBranches", "data"]).map((b: any) => ({
          id: b.id,
          name: b.name,
          countryId: b.country_id || b.countryId,
          code: b.code || null
        }))
      );
      setCityBranches(
        extractArray(cityBranchJson, ["cityBranches", "data"]).map((b: any) => ({
          id: b.id,
          name: b.name,
          countryBranchId: b.country_branch_id || b.countryBranchId,
          code: b.code || null
        }))
      );
      setAssignableUsers(
        extractArray(assigneeJson, ["users", "data"]).map((u: any) => ({
          id: u.userId || u.id,
          name: u.fullName || u.full_name || u.name || u.email || u.id,
          login: u.username || u.userCode || u.email || null,
          countryBranchId: u.countryBranchId || u.country_branch_id || null,
          cityBranchId: u.cityBranchId || u.city_branch_id || null,
          countryId: u.countryId || u.country_id || null,
          role: u.role || null
        }))
      );
    } catch (error) {
      console.error("Error loading customer-order data:", error);
      setLoadError(tt("orders_load_error", "Could not load the orders register. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  };

  const handlePartyChange = (roleKey: PartyRoleKey, next: PartySelection) => {
    setPartySelections((current) => ({ ...current, [roleKey]: next }));
  };

  const handleLoadingCountryChange = (countryId: string) => {
    const row = countries.find((item) => item.id === countryId);
    setFormData((current) => ({
      ...current,
      loading_country_id: countryId,
      loading_country_name: row?.name || "",
      loading_city_id: ""
    }));
  };

  const handleReceivingCountryChange = (countryId: string) => {
    const row = countries.find((item) => item.id === countryId);
    setFormData((current) => ({
      ...current,
      receiving_country_id: countryId,
      receiving_country_name: row?.name || "",
      receiving_city_id: ""
    }));
  };

  useEffect(() => {
    let cancelled = false;
    if (!formData.loading_country_id) {
      setLoadingCities([]);
      return;
    }
    listCities({ countryId: formData.loading_country_id })
      .then((rows) => {
        if (!cancelled) setLoadingCities(rows as unknown as CityRow[]);
      })
      .catch(() => {
        if (!cancelled) setLoadingCities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [formData.loading_country_id]);

  useEffect(() => {
    let cancelled = false;
    if (!formData.receiving_country_id) {
      setReceivingCities([]);
      return;
    }
    listCities({ countryId: formData.receiving_country_id })
      .then((rows) => {
        if (!cancelled) setReceivingCities(rows as unknown as CityRow[]);
      })
      .catch(() => {
        if (!cancelled) setReceivingCities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [formData.receiving_country_id]);

  const handleLoadingPortChange = (portId: string) => {
    const row = ports.find((item) => item.id === portId);
    setFormData((current) => ({
      ...current,
      loading_port_id: portId,
      loading_port_name: row?.port_name || ""
    }));
  };

  const handleDestinationPortChange = (portId: string) => {
    const row = ports.find((item) => item.id === portId);
    setFormData((current) => ({
      ...current,
      destination_port_id: portId,
      destination_port_name: row?.port_name || ""
    }));
  };

  const customerOptions = useMemo(() => {
    const accountByCustomerId = new Map<string, AccountRow>();
    for (const acc of accounts) {
      if (acc.customer_id) accountByCustomerId.set(acc.customer_id, acc);
    }

    const items: SearchSelectOption[] = [];
    const seenIds = new Set<string>();

    for (const row of customers) {
      seenIds.add(row.id);
      const acc = accountByCustomerId.get(row.id);
      const parts = [row.customer_name];
      if (row.company_name) parts.push(`(${row.company_name})`);
      if (acc?.code) parts.push(`• [${acc.code}]`);
      else if (row.person_code) parts.push(`• [${row.person_code}]`);
      if (acc?.current_balance != null && Number(acc.current_balance) !== 0) {
        parts.push(`• ${comT(lang, "bal_short", "Bal:")} ${acc.currency || ""} ${Number(acc.current_balance).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
      }

      items.push({
        value: row.id,
        label: parts.join(" "),
        primaryText: row.customer_name,
        code: acc?.code || row.person_code || undefined,
        companyName: row.company_name || undefined,
        category: (acc as any)?.category || "Customer Account",
        phone: row.mobile || row.whatsapp || undefined,
        email: row.email || undefined,
        address: row.address || undefined,
        city: (row as any).city_name || undefined,
        country: (row as any).country_name || undefined,
        status: (row as any).is_active === false ? "Inactive" : "Active",
        isAccountCard: true,
        keywords: [
          row.customer_name,
          row.company_name,
          row.contact_person,
          row.mobile,
          row.whatsapp,
          row.email,
          row.address,
          row.person_code,
          acc?.code,
          acc?.name,
          acc?.currency
        ]
          .filter(Boolean)
          .join(" ")
      });
    }

    for (const acc of accounts) {
      if (!acc.id || seenIds.has(acc.id) || (acc.customer_id && seenIds.has(acc.customer_id))) continue;
      items.push({
        value: acc.id,
        label: `${acc.name} • [${acc.code}]${acc.current_balance != null ? ` • ${comT(lang, "bal_short", "Bal:")} ${acc.currency || ""} ${Number(acc.current_balance).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : ""}`,
        primaryText: acc.name,
        code: acc.code,
        category: (acc as any)?.category || "General Ledger Account",
        status: acc.status === "inactive" ? "Inactive" : "Active",
        isAccountCard: true,
        keywords: [acc.name, acc.code, acc.currency, acc.account_number, acc.manual_reference_number]
          .filter(Boolean)
          .join(" ")
      });
    }

    return items;
  }, [customers, accounts]);

  const companyOptions = useMemo(
    () =>
      companies.map((row) => ({
        value: row.id,
        label: optionLabelFromCompany(row),
        keywords: [row.name, row.legal_name, row.owner_name, row.address, row.city_name]
          .filter(Boolean)
          .join(" ")
      })),
    [companies]
  );

  const handleGoodsSelect = (value: GoodsPickerValue) => {
    const originCountry = countries.find((country) => country.id === value.originCountryId);
    setFormData((current) => ({
      ...current,
      goods_id: value.goodsId,
      goods_variation_id: value.goodsVariationId || "",
      goods_name: value.goodsName,
      goods_chs_code: value.goodsChsCode,
      goods_variation_label: value.variationLabel || "",
      goods_brand: value.brand || "",
      goods_size: value.size || "",
      goods_category: value.category || "",
      goods_variety: value.variety || "",
      goods_origin_country_id: value.originCountryId || "",
      goods_origin_country_name: originCountry?.name || ""
    }));
  };

  const updateLeg = (index: number, patch: Partial<RouteLeg>) => {
    setFormData((current) => {
      const legs = current.legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg));
      return { ...current, legs };
    });
  };

  const addLeg = (transportMode: LegTransportMode | "" = "") => {
    setFormData((current) => ({
      ...current,
      legs: [...current.legs, emptyLeg(current.legs.length + 1, transportMode)]
    }));
  };

  const removeLeg = (index: number) => {
    setFormData((current) => ({
      ...current,
      legs: current.legs.filter((_, i) => i !== index).map((leg, i) => ({ ...leg, legNo: i + 1 }))
    }));
  };

  const seedLegsForSeaWithPreCarriage = () => {
    setFormData((current) => {
      if (current.legs.length > 0) return current;
      const roadLeg = emptyLeg(1, "by_road");
      roadLeg.fromLocationText = current.loading_source_name || "";
      roadLeg.fromCountryId = current.loading_country_id;
      roadLeg.fromCountryName = current.loading_country_name;
      roadLeg.toLocationText = current.loading_port_name || "";
      roadLeg.toCountryId = current.loading_country_id;
      roadLeg.toCountryName = current.loading_country_name;
      const seaLeg = emptyLeg(2, "by_sea");
      seaLeg.fromLocationText = current.loading_port_name || "";
      seaLeg.fromCountryId = current.loading_country_id;
      seaLeg.fromCountryName = current.loading_country_name;
      seaLeg.toLocationText = current.destination_port_name || "";
      seaLeg.toCountryId = current.receiving_country_id;
      seaLeg.toCountryName = current.receiving_country_name;
      seaLeg.portOfLoading = current.loading_port_name || "";
      seaLeg.portOfDischarge = current.destination_port_name || "";
      return { ...current, legs: [roadLeg, seaLeg] };
    });
  };



  // 1. Scoped Orders: applying enterprise permission scope, branchScope hierarchy, registry filters (country, branch, date), and search query
  const scopedOrders = useMemo(() => {
    if (orders.length === 0) {
      return [] as ClearingCustomerOrderRow[];
    }
    let list = orders;

    // Enterprise Multi-Tier Scope Filtering (Super Admin / Country Admin / Branch Admin)
    if (scopeMode === "country" && selectedCountryScopeId) {
      list = list.filter((o: any) =>
        o.country_id === selectedCountryScopeId ||
        o.countryId === selectedCountryScopeId ||
        o.loading_country_id === selectedCountryScopeId ||
        o.country_branch_id === selectedCountryScopeId
      );
    } else if (scopeMode === "branch" && selectedBranchScopeId) {
      list = list.filter((o: any) =>
        o.city_branch_id === selectedBranchScopeId ||
        o.cityBranchId === selectedBranchScopeId ||
        o.branch_id === selectedBranchScopeId ||
        o.country_branch_id === selectedBranchScopeId
      );
    } else if (scopeMode === "super_admin") {
      // Super Admin sees all orders across all branches
    } else {
      // Fallback to branchScope hierarchy if set
      if (branchScope.cityBranchId) {
        list = list.filter((o: any) => o.city_branch_id === branchScope.cityBranchId || o.cityBranchId === branchScope.cityBranchId);
      } else if (branchScope.countryBranchId) {
        list = list.filter((o: any) => o.country_branch_id === branchScope.countryBranchId || o.countryBranchId === branchScope.countryBranchId);
      } else if (branchScope.countryId) {
        list = list.filter((o: any) => o.country_id === branchScope.countryId || o.countryId === branchScope.countryId || o.loading_country_id === branchScope.countryId);
      }
    }

    // Registry Filter: Country
    if (registryFilters.countryId && registryFilters.countryId !== "all") {
      list = list.filter((o: any) =>
        o.country_id === registryFilters.countryId ||
        o.countryId === registryFilters.countryId ||
        o.loading_country_id === registryFilters.countryId ||
        o.receiving_country_id === registryFilters.countryId
      );
    }

    // Registry Filter: Branch
    if (registryFilters.branchId && registryFilters.branchId !== "all") {
      list = list.filter((o: any) =>
        o.city_branch_id === registryFilters.branchId ||
        o.country_branch_id === registryFilters.branchId ||
        o.branch_id === registryFilters.branchId
      );
    }

    // Registry Filter: Dates
    if (registryFilters.fromDate) {
      list = list.filter((o: any) => !o.created_at || new Date(o.created_at) >= new Date(registryFilters.fromDate!));
    }
    if (registryFilters.toDate) {
      list = list.filter((o: any) => !o.created_at || new Date(o.created_at) <= new Date(registryFilters.toDate! + "T23:59:59"));
    }

    // Search query
    const query = normalize(searchQuery || filterState.query);
    if (query) {
      list = list.filter((order) => {
        const haystack = [
          order.order_no,
          order.customer_name,
          order.goods_name,
          order.goods_chs_code,
          order.goods_variation_label,
          order.goods_brand,
          order.goods_size,
          order.goods_origin_country_name,
          order.exporter_name,
          order.importer_name,
          order.notify_party_name,
          order.buyer_name,
          order.loading_source_name,
          order.loading_country_name,
          order.receiving_country_name,
          order.loading_port_name,
          order.destination_port_name,
          order.route_name,
          order.cargo_details,
          ...(order.party_links ?? []).map((link) => [link.party_customer_name, link.party_company_name, link.selected_address_text].filter(Boolean).join(" "))
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });
    }

    return list;
  }, [orders, scopeMode, selectedCountryScopeId, selectedBranchScopeId, branchScope, searchQuery, filterState, registryFilters]);

  // 2. Visible Orders: scoped orders further filtered by queue tab, status filter, and transport/movement filters
  const visibleOrders = useMemo(() => {
    let list = scopedOrders;

    // Queue filter
    const currentUserId = userContext.context?.userId;
    if (queueTab === "assigned_to_me") {
      list = list.filter(
        (o: any) =>
          (o.latest_handover?.receiver_user_id === currentUserId && (o.latest_handover?.status === "pending" || o.latest_handover?.status === "accepted")) ||
          (o.responsible_user_id === currentUserId && o.status !== "completed")
      );
    } else if (queueTab === "pending_with_me") {
      list = list.filter(
        (o: any) =>
          (o.latest_handover?.receiver_user_id === currentUserId && (o.latest_handover?.status === "pending" || o.latest_handover?.status === "accepted")) ||
          (o.created_by === currentUserId && (o.current_stage === "returned_for_correction" || o.status === "draft" || o.current_stage === "1a_draft"))
      );
    } else if (queueTab === "completed_by_me") {
      list = list.filter(
        (o: any) =>
          (o.created_by === currentUserId && (o.status === "completed" || o.current_stage === "goods_completed" || o.current_stage === "completed")) ||
          (o.latest_handover?.receiver_user_id === currentUserId && o.latest_handover?.status === "completed")
      );
    } else if (queueTab === "sent_to_another") {
      list = list.filter(
        (o: any) =>
          o.latest_handover?.sender_user_id === currentUserId &&
          o.latest_handover?.receiver_user_id !== currentUserId &&
          o.latest_handover?.status === "pending"
      );
    } else if (queueTab === "returned") {
      list = list.filter(
        (o: any) =>
          o.current_stage === "returned_for_correction" ||
          o.status === "returned" ||
          o.latest_handover?.status === "returned"
      );
    }

    // Status filter
    if (statusFilter && statusFilter !== "all") {
      if (statusFilter === "draft") {
        list = list.filter((o) => !o.status || o.status === "draft" || o.status === "pending" || o.status === "pending_approval");
      } else if (statusFilter === "in_transit") {
        list = list.filter((o) => o.status === "in_transit" || o.status === "loaded" || o.status === "customs_pending");
      } else if (statusFilter === "completed") {
        list = list.filter((o) => o.status === "cleared" || o.status === "completed");
      } else {
        list = list.filter((o) => (o.status || "pending").toLowerCase() === statusFilter.toLowerCase());
      }
    }
    if (registryFilters.status && registryFilters.status !== "all") {
      list = list.filter((o) => (o.status || "pending").toLowerCase() === registryFilters.status.toLowerCase());
    }

    // Transport mode filter
    if (modeFilter && modeFilter !== "all") {
      list = list.filter((o) => (o.transport_mode || "").toLowerCase() === modeFilter.toLowerCase());
    }

    // Movement type filter
    if (movementFilter && movementFilter !== "all") {
      list = list.filter((o) => (o.movement_type || "").toLowerCase() === movementFilter.toLowerCase());
    }
    if (registryFilters.movementType && registryFilters.movementType !== "all") {
      list = list.filter((o) => (o.movement_type || "").toLowerCase() === registryFilters.movementType.toLowerCase());
    }

    return list;
  }, [scopedOrders, queueTab, userContext.context?.userId, statusFilter, registryFilters.status, modeFilter, movementFilter, registryFilters.movementType]);

  // Client pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [totalPages, currentPage]);

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return visibleOrders.slice(start, start + pageSize);
  }, [visibleOrders, currentPage, pageSize]);

  const queueCounts = useMemo(() => {
    const currentUserId = userContext.context?.userId;
    const assignedToMe = scopedOrders.filter(
      (o: any) =>
        (o.latest_handover?.receiver_user_id === currentUserId && (o.latest_handover?.status === "pending" || o.latest_handover?.status === "accepted")) ||
        (o.responsible_user_id === currentUserId && o.status !== "completed")
    ).length;
    const pendingWithMe = scopedOrders.filter(
      (o: any) =>
        (o.latest_handover?.receiver_user_id === currentUserId && (o.latest_handover?.status === "pending" || o.latest_handover?.status === "accepted")) ||
        (o.created_by === currentUserId && (o.current_stage === "returned_for_correction" || o.status === "draft" || o.current_stage === "1a_draft"))
    ).length;
    const completedByMe = scopedOrders.filter(
      (o: any) =>
        (o.created_by === currentUserId && (o.status === "completed" || o.current_stage === "goods_completed" || o.current_stage === "completed")) ||
        (o.latest_handover?.receiver_user_id === currentUserId && o.latest_handover?.status === "completed")
    ).length;
    const sentToAnother = scopedOrders.filter(
      (o: any) =>
        o.latest_handover?.sender_user_id === currentUserId &&
        o.latest_handover?.receiver_user_id !== currentUserId &&
        o.latest_handover?.status === "pending"
    ).length;
    const returned = scopedOrders.filter(
      (o: any) =>
        o.current_stage === "returned_for_correction" ||
        o.status === "returned" ||
        o.latest_handover?.status === "returned"
    ).length;
    const all = scopedOrders.length;

    return { assignedToMe, pendingWithMe, completedByMe, sentToAnother, returned, all };
  }, [scopedOrders, userContext.context?.userId]);

  const orderCounts = useMemo(() => {
    const total = scopedOrders.length;
    const draft = scopedOrders.filter((o) => !o.status || o.status === "draft" || o.status === "pending" || o.status === "pending_approval").length;
    const confirmed = scopedOrders.filter((o) => o.status === "booking_confirmed" || o.status === "confirmed" || o.status === "accepted" || o.status === "in_progress").length;
    const inTransit = scopedOrders.filter((o) => o.status === "in_transit" || o.status === "loaded" || o.status === "customs_pending").length;
    const cleared = scopedOrders.filter((o) => o.status === "cleared" || o.status === "completed").length;
    const totalVolume = scopedOrders.reduce((sum, o) => sum + (Number(o.goods_quantity) || 0), 0);
    const uniqueRoutes = new Set(scopedOrders.map((o) => o.route_name || `${o.loading_country_name || ""}-${o.receiving_country_name || ""}`).filter(Boolean)).size;

    return {
      total,
      draft,
      confirmed,
      inTransit,
      cleared,
      totalVolume,
      uniqueRoutes,
      import: scopedOrders.filter((order) => String(order.movement_type || "").toLowerCase() === "import").length,
      export: scopedOrders.filter((order) => String(order.movement_type || "").toLowerCase() === "export").length,
      domestic: scopedOrders.filter((order) => String(order.movement_type || "").toLowerCase() === "domestic").length,
      transit: scopedOrders.filter((order) => String(order.movement_type || "").toLowerCase() === "up_transit" || String(order.movement_type || "").toLowerCase() === "transit").length
    };
  }, [scopedOrders]);

  const transportModeCounts = useMemo(() => {
    const road = scopedOrders.filter((o) => (o.transport_mode || "").toLowerCase().includes("road")).length;
    const sea = scopedOrders.filter((o) => (o.transport_mode || "").toLowerCase().includes("sea")).length;
    const air = scopedOrders.filter((o) => (o.transport_mode || "").toLowerCase().includes("air")).length;
    const train = scopedOrders.filter((o) => (o.transport_mode || "").toLowerCase().includes("rail") || (o.transport_mode || "").toLowerCase().includes("train")).length;
    return { road, sea, air, train };
  }, [scopedOrders]);

  const countryReportCounts = useMemo(() => {
    const pkOrders = scopedOrders.filter((o: any) =>
      (o.country_name || o.loading_country_name || "").toLowerCase().includes("pakistan") ||
      (o.country_id && countries.find((c) => c.id === o.country_id)?.name?.toLowerCase().includes("pakistan"))
    ).length;
    const uaeOrders = scopedOrders.filter((o: any) =>
      (o.country_name || o.loading_country_name || "").toLowerCase().includes("uae") ||
      (o.country_name || o.loading_country_name || "").toLowerCase().includes("emirates") ||
      (o.country_id && countries.find((c) => c.id === o.country_id)?.name?.toLowerCase().includes("emirates"))
    ).length;
    return [
      { id: "pk", name: tt("country_pakistan", "Pakistan"), flag: "🇵🇰", count: pkOrders },
      { id: "ae", name: tt("country_uae", "United Arab Emirates"), flag: "🇦🇪", count: uaeOrders }
    ];
  }, [scopedOrders, countries, lang]);

  const isSeaMode = formData.transport_mode === "by_sea";
  const isRoadMode = formData.transport_mode === "by_road";

  const generateSerials = () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");

    const today = `${yyyy}-${mm}-${dd}`;
    const nowTime = `${hh}:${min}`;
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const seqNum = String((orders.length || 0) + 1).padStart(4, "0");

    const globalSerial = `CL-ORD-${yyyy}${mm}-${randNum}`;
    const countryPrefix = (userContext.context as any)?.countryCode || (userContext.context as any)?.countryId || "INTL";
    const branchPrefix = (userContext.context as any)?.branchCode || userContext.context?.branchId || "HQ";
    const countrySerial = `${countryPrefix}-ORD-${seqNum}`;
    const branchSerial = `${branchPrefix}-ORD-${seqNum}`;
    const entrySerial = `ENT-${seqNum}`;

    return { globalSerial, countrySerial, branchSerial, entrySerial, today, nowTime };
  };

  const resetForm = () => {
    const s = generateSerials();
    setFormData({
      ...EMPTY_FORM,
      order_no: s.globalSerial,
      super_admin_serial: s.globalSerial,
      global_serial: s.globalSerial,
      country_serial: s.countrySerial,
      branch_serial: s.branchSerial,
      entry_serial: s.entrySerial,
      order_date: s.today,
      order_time: s.nowTime,
      expected_loading_date: s.today,
      planned_pickup_date: s.today,
      planned_dispatch_date: s.today,
      planned_departure_date: s.today,
      goods_items: [defaultGoodsItem()]
    });
    setPartySelections(emptyPartyState());
    setEditingOrderId(null);
    setDraftGoodsItem(defaultGoodsItem());
    setEditingGoodsIdx(null);
    setCurrentStep(1);
    setStep1SubStep("1A");
    setE1SubSection(1);
  };

  const handleStartNewOrder = () => {
    resetForm();
    setE1SubSection(1);
    setIsFormOpen(true);
  };

  const loadEditOrder = (order: ClearingCustomerOrderRow) => {
    const o = order as Record<string, any>;
    setEditingOrderId(order.id);
    setDraftGoodsItem(defaultGoodsItem());
    setEditingGoodsIdx(null);
    // The stored values are the DB's current_stage CHECK list (booking / truck_assignment /
    // goods_verification / ... / completed) plus the status the workflow API writes
    // (booking_confirmed / truck_confirmed / completed) — resume exactly where the order is.
    const currentStageVal = String(o.current_stage || "booking");
    const statusVal = String(o.status || "");
    const resumeStep: 1 | 2 | 3 | 4 =
      statusVal === "completed" || currentStageVal === "completed"
        ? 4
        : currentStageVal === "goods_verification" || statusVal === "truck_confirmed"
        ? 3
        : currentStageVal === "truck_assignment" || statusVal === "booking_confirmed"
        ? 2
        : 1;
    setStep1SubStep(resumeStep === 3 ? "1C" : resumeStep === 2 ? "1B" : resumeStep === 4 ? "1C" : "1A");
    setCurrentStep(resumeStep);
    setIsFormOpen(true);

    // Reconstruct goods items. Preferred source: the full manifest saved from step 1C
    // (goods_items jsonb); legacy orders fall back to the allocation rows.
    const savedGoodsItems = parseJsonArray<CustomerOrderGoodsItem>(o.goods_items).filter((g) => g && typeof g === "object");
    const loadedGoodsItems: CustomerOrderGoodsItem[] =
      savedGoodsItems.length > 0
        ? savedGoodsItems.map((g) => ({ ...defaultGoodsItem(), ...g }))
        : Array.isArray(order.loading_allocations) && order.loading_allocations.length > 0
        ? order.loading_allocations.map((row: Record<string, any>, idx: number) => {
            const parsedKgMatch = row.remarks?.match(/\(([\d.]+)\s*kg\//i)?.[1];
            const q = row.quantity != null ? String(row.quantity) : "";
            const k = parsedKgMatch || (idx === 0 && order.goods_quantity && order.goods_gross_weight ? String(roundKg(Number(order.goods_gross_weight) / Math.max(1, Number(order.goods_quantity)))) : "");
            const tot = String((Number(q) || 0) * (Number(k) || 0));
            return {
              id: row.id,
              goodsId: idx === 0 ? (order.goods_id || "") : "",
              goodsName: idx === 0 ? (order.goods_name || "") : (row.remarks?.split(" (")[0] || order.goods_name || ""),
              goodsChsCode: idx === 0 ? (order.goods_chs_code || "") : "",
              goodsVariationId: idx === 0 ? (order.goods_variation_id || "") : "",
              goodsVariationLabel: idx === 0 ? (order.goods_variation_label || "") : "",
              size: row.size || "",
              brandQuality: row.brand_quality || row.brandQuality || "",
              originCountry: row.origin_country || row.originCountry || "",
              unit: row.unit || order.goods_unit || "Bags",
              quantity: q,
              kgPerQty: k,
              totalKg: tot,
              grossWeight: row.gross_weight != null ? String(row.gross_weight) : tot,
              emptyWeight: row.empty_weight != null ? String(row.empty_weight) : "",
              netWeight: row.net_weight != null ? String(row.net_weight) : tot,
              currency: row.currency || "",
              rate: row.rate != null ? String(row.rate) : "",
              finalAmount: row.final_amount != null ? String(row.final_amount) : "",
              qualityReport: row.quality_report || "",
              warehouseSourceType: (row.warehouse_id ? "company_warehouse" : "other") as any,
              warehouseId: row.warehouse_id || "",
              warehouseName: row.warehouse_name || "",
              warehouseAddressText: row.source_location_text || "",
              facilityCountryId: row.facility_country_id || "",
              facilityStateProvinceId: row.facility_state_province_id || "",
              facilityCityId: row.facility_city_id || "",
              facilityPostalCode: row.facility_postal_code || "",
              facilityAddressDetail: row.facility_address_detail ?? undefined,
              remarks: row.remarks || ""
            };
          })
        : [
            {
              goodsId: order.goods_id || "",
              goodsName: order.goods_name || "",
              goodsChsCode: order.goods_chs_code || "",
              goodsVariationId: order.goods_variation_id || "",
              goodsVariationLabel: order.goods_variation_label || "",
              unit: order.goods_unit || "Bags",
              quantity: order.goods_quantity != null ? String(order.goods_quantity) : "",
              kgPerQty: order.goods_quantity && order.goods_gross_weight ? String(roundKg(Number(order.goods_gross_weight) / Math.max(1, Number(order.goods_quantity)))) : "",
              totalKg: order.goods_gross_weight != null ? String(order.goods_gross_weight) : "",
              warehouseSourceType: order.loading_source === "customer_warehouse" ? "customer_warehouse" : "company_warehouse",
              warehouseId: o.loading_source_warehouse_id || "",
              warehouseName: order.loading_source_name || "",
              warehouseAddressText: "",
              remarks: ""
            }
          ];

    setFormData({
      ...EMPTY_FORM,
      customer_id: order.customer_id || "",
      customer_name: order.customer_name || "",
      order_date: o.order_date || (order.created_at ? order.created_at.split("T")[0] : ""),
      order_time: o.order_time || (order.created_at && order.created_at.includes("T") ? order.created_at.split("T")[1]?.slice(0, 5) : ""),
      goods_id: order.goods_id || "",
      goods_variation_id: order.goods_variation_id || "",
      goods_name: order.goods_name || "",
      goods_chs_code: order.goods_chs_code || "",
      goods_variation_label: order.goods_variation_label || "",
      goods_brand: order.goods_brand || "",
      goods_size: order.goods_size || "",
      goods_category: o.goods_category || "",
      goods_variety: o.goods_variety || "",
      goods_origin_country_id: o.goods_origin_country_id || "",
      goods_origin_country_name: order.goods_origin_country_name || "",
      goods_quantity: o.goods_quantity != null ? String(o.goods_quantity) : "",
      goods_unit: o.goods_unit || "",
      goods_bags_cartons: o.goods_bags_cartons != null ? String(o.goods_bags_cartons) : "",
      goods_gross_weight: o.goods_gross_weight != null ? String(o.goods_gross_weight) : "",
      goods_empty_weight: o.goods_empty_weight != null ? String(o.goods_empty_weight) : "",
      goods_net_weight: o.goods_net_weight != null ? String(o.goods_net_weight) : "",
      route_name: order.route_name || "",
      shipment_type: order.shipment_type || "FCL",
      transport_mode: (order.transport_mode || "by_sea") as TransportMode,
      movement_type: (order.movement_type || "import") as MovementType,
      import_scenario: (o.import_scenario === "arrived_at_entry" ? "arrived_at_entry" : "collect_from_origin") as "collect_from_origin" | "arrived_at_entry",
      load_type: (o.load_type as LoadType) || "",
      loading_source: (order.loading_source || "shipping_warehouse") as LoadingSource,
      loading_source_name: order.loading_source_name || "",
      loading_source_warehouse_id: o.loading_source_warehouse_id || "",
      loading_source_container_ref: o.loading_source_container_ref || "",
      exporter_name: order.exporter_name || "",
      importer_name: order.importer_name || "",
      notify_party_required: Boolean(order.notify_party_required),
      notify_party_name: order.notify_party_name || "",
      buyer_name: order.buyer_name || "",
      consignee_name: order.consignee_name || "",
      loading_country_id: order.loading_country_id || "",
      loading_country_name: order.loading_country_name || "",
      loading_state_province_id: o.loading_state_province_id || "",
      loading_district_id: o.loading_district_id || "",
      loading_city_id: o.loading_city_id || "",
      loading_area_id: o.loading_area_id || "",
      receiving_country_id: order.receiving_country_id || "",
      receiving_country_name: order.receiving_country_name || "",
      receiving_state_province_id: o.receiving_state_province_id || "",
      receiving_district_id: o.receiving_district_id || "",
      receiving_city_id: o.receiving_city_id || "",
      receiving_area_id: o.receiving_area_id || "",
      // the picker works with the location; loading_port_id is only its port
      loading_port_id: o.exit_border_port_id || order.loading_port_id || "",
      loading_port_name: order.loading_port_name || "",
      destination_port_id: o.entry_border_port_id || order.destination_port_id || "",
      destination_port_name: order.destination_port_name || "",
      cargo_details: order.cargo_details || "",
      expected_loading_date: order.expected_loading_date ? order.expected_loading_date.split("T")[0] : new Date().toISOString().split("T")[0],
      remarks: order.remarks || "",
      order_no: order.order_no || "",
      status: o.status || "pending",
      super_admin_serial: o.super_admin_serial || "",
      country_serial: o.country_serial || "",
      branch_serial: o.branch_serial || "",
      entry_serial: o.entry_serial || "",
      current_stage: currentStageVal,
      truck_assignment_mode: (o.truck_id ? (parseJsonObject(o.truck_details).assignmentMode === "hired" ? "hired" : "permanent") : o.truck_number === "TO BE ASSIGNED" ? "later" : o.truck_number ? "hired" : "permanent") as any,
      truck_registration_type: (o.truck_registration_type as "registered" | "temporary") || "registered",
      truck_id: o.truck_id || "",
      truck_number: o.truck_number || "",
      truck_driver_name: o.truck_driver_name || "",
      truck_driver_mobile: o.truck_driver_mobile || "",
      truck_owner_name: o.truck_owner_name || "",
      truck_transport_company: o.truck_transport_company || "",
      // truck_details is a jsonb object owned by the 1B step (older rows hold it as JSON text — parseJsonObject accepts both)
      truck_vehicle_type: o.truck_vehicle_type || parseJsonObject(o.truck_details).vehicleType || "Container Trailer",
      truck_arrival_time: o.truck_arrival_time || parseJsonObject(o.truck_details).arrivalTime || "",
      truck_loading_location: o.truck_loading_location || parseJsonObject(o.truck_details).loadingLocation || "",
      truck_status: o.truck_status || parseJsonObject(o.truck_details).truckStatus || "Pending",
      truck_photo_url: o.truck_photo_url || (Array.isArray(parseJsonObject(o.truck_details).truckPhotos) ? parseJsonObject(o.truck_details).truckPhotos[0] : "") || "",
      truck_photo_name: o.truck_photo_name || parseJsonObject(o.truck_details).truckPhotoName || "",
      truck_po_ref: o.truck_po_ref || parseJsonObject(o.truck_details).poRef || "",
      truck_description: parseJsonObject(o.truck_details).description || "",
      planned_pickup_date: o.planned_pickup_date || (o.expected_loading_date ? o.expected_loading_date.split("T")[0] : ""),
      actual_pickup_date: o.actual_pickup_date || "",
      planned_dispatch_date: o.planned_dispatch_date || "",
      actual_dispatch_date: o.actual_dispatch_date || "",
      goods_items: loadedGoodsItems,
      loading_place: o.loading_place || o.loading_source_name || "",
      receiving_place: o.receiving_place || o.destination_city || "",
      loading_customs_required: o.loading_customs_required !== false,
      loading_customs_name: o.loading_customs_name || "",
      loading_customs_port_border: o.loading_customs_port_border || "",
      loading_customs_handled_by: (o.loading_customs_handled_by as "our_branch" | "external_agent") || "our_branch",
      loading_customs_branch_id: o.loading_customs_branch_id || "",
      loading_customs_branch_name: o.loading_customs_branch_name || "",
      loading_customs_user_id: o.loading_customs_user_id || "",
      loading_customs_user_name: o.loading_customs_user_name || "",
      loading_customs_agent_account_id: o.loading_customs_agent_account_id || "",
      loading_customs_agent_account_name: o.loading_customs_agent_account_name || "",
      loading_customs_agent_account_code: o.loading_customs_agent_account_code || "",
      loading_customs_instructions: o.loading_customs_instructions || "",
      loading_customs_assigned_at: o.loading_customs_assigned_at || "",
      receiving_customs_required: o.receiving_customs_required !== false,
      receiving_customs_name: o.receiving_customs_name || "",
      receiving_customs_port_border: o.receiving_customs_port_border || "",
      receiving_customs_handled_by: (o.receiving_customs_handled_by as "our_branch" | "external_agent") || "our_branch",
      receiving_customs_branch_id: o.receiving_customs_branch_id || "",
      receiving_customs_branch_name: o.receiving_customs_branch_name || "",
      receiving_customs_user_id: o.receiving_customs_user_id || "",
      receiving_customs_user_name: o.receiving_customs_user_name || "",
      receiving_customs_agent_account_id: o.receiving_customs_agent_account_id || "",
      receiving_customs_agent_account_name: o.receiving_customs_agent_account_name || "",
      receiving_customs_agent_account_code: o.receiving_customs_agent_account_code || "",
      receiving_customs_instructions: o.receiving_customs_instructions || "",
      receiving_customs_assigned_at: o.receiving_customs_assigned_at || "",
      final_destination_country_id: o.final_destination_country_id || "",
      final_destination_country_name: o.final_destination_country_name || "",
      final_destination_state: o.final_destination_state || "",
      final_destination_city: o.final_destination_city || o.destination_city || "",
      final_destination_address: o.final_destination_address || "",
      final_destination_state_province_id: o.final_destination_state_province_id || "",
      final_destination_district_id: o.final_destination_district_id || "",
      final_destination_city_id: o.final_destination_city_id || "",
      exit_point_type: (o.exit_point_type as "border" | "port") || (o.loading_port_id && !o.exit_border_port_id ? "port" : "border"),
      entry_point_type: (o.entry_point_type as "border" | "port") || (o.destination_port_id && !o.entry_border_port_id ? "port" : "border"),
      exit_border_port_id: o.exit_border_port_id || "",
      exit_border_port_name: o.exit_border_port_name || o.loading_port_name || "",
      planned_border_exit_date: o.planned_border_exit_date || "",
      entry_border_port_id: o.entry_border_port_id || "",
      entry_border_port_name: o.entry_border_port_name || o.destination_port_name || "",
      border_entry_date: o.border_entry_date || "",
      destination_state_province: o.destination_state_province || "",
      destination_city: o.destination_city || "",
      final_delivery_location: o.final_delivery_location || "",
      origin_airport_id: o.origin_airport_id || "",
      origin_airport_name: o.origin_airport_name || "",
      destination_airport_id: o.destination_airport_id || "",
      destination_airport_name: o.destination_airport_name || "",
      origin_rail_station: o.origin_rail_station || "",
      destination_rail_station: o.destination_rail_station || "",
      planned_departure_date: o.planned_departure_date || "",
      actual_departure_date: o.actual_departure_date || "",
      planned_arrival_date: o.planned_arrival_date || "",
      actual_arrival_date: o.actual_arrival_date || "",
      // first step as it was entered: order type, way of travel, countries in between, gates and who has the work
      operation_type: o.operation_type || (/transit/.test(String(o.movement_type || "")) ? "transit" : o.movement_type) || "import",
      movement_scenario: o.movement_scenario || "",
      ship_route: o.ship_route || "",
      ship_modes: Array.isArray(o.ship_modes) ? o.ship_modes : [],
      routing_mode: Array.isArray(o.intermediate_stages) && o.intermediate_stages.length ? "transit" : "direct",
      intermediate_stages: Array.isArray(o.intermediate_stages) ? o.intermediate_stages : [],
      loading_date: o.loading_date ? String(o.loading_date).split("T")[0] : "",
      receiving_date: o.receiving_date ? String(o.receiving_date).split("T")[0] : "",
      loading_gate_id: o.loading_gate_id || "",
      loading_gate_name: o.loading_gate_name || "",
      receiving_gate_id: o.receiving_gate_id || "",
      receiving_gate_name: o.receiving_gate_name || "",
      loading_customs_office_id: o.loading_customs_office_id || "",
      receiving_customs_office_id: o.receiving_customs_office_id || "",
      final_destination_city_code: o.final_destination_city_code || "",
      cargo_insurance: Boolean(o.cargo_insurance),
      sent_to: o.sent_to && typeof o.sent_to === "object" ? o.sent_to : {},
      expense_bills: parseJsonArray<OrderExpenseBill>(o.expense_bills),
      customs_forms: o.customs_forms && typeof o.customs_forms === "object" ? o.customs_forms : {},
      bill_choices: o.bill_choices && typeof o.bill_choices === "object" ? o.bill_choices : {},
      office_notes: o.office_notes && typeof o.office_notes === "object" ? o.office_notes : {},
      carriers: o.carriers && typeof o.carriers === "object" ? o.carriers : {},
      other_bills: parseJsonArray<{ id: string; title: string }>(o.other_bills),
      office_tasks: o.office_tasks && typeof o.office_tasks === "object" ? o.office_tasks : {},
      legs: Array.isArray(o.legs)
        ? o.legs.map((leg: Record<string, any>, idx: number) => ({
            id: leg.id,
            legNo: leg.leg_no ?? idx + 1,
            fromCountryId: leg.from_country_id || "",
            fromCountryName: leg.from_country_name || "",
            toCountryId: leg.to_country_id || "",
            toCountryName: leg.to_country_name || "",
            fromLocationText: leg.from_location_text || "",
            toLocationText: leg.to_location_text || "",
            fromLocationId: leg.from_location_id || "",
            toLocationId: leg.to_location_id || "",
            fromGateId: leg.from_gate_id || "",
            toGateId: leg.to_gate_id || "",
            customsOfficeId: leg.customs_office_id || "",
            transportMode: (leg.transport_mode as LegTransportMode) || "",
            responsibleCountryBranchId: leg.responsible_country_branch_id || "",
            responsibleCityBranchId: leg.responsible_city_branch_id || "",
            responsibleClearingAgentId: leg.responsible_clearing_agent_id || "",
            truckId: leg.truck_id || "",
            truckRegistrationType: (leg.truck_registration_type as "registered" | "temporary") || "",
            truckNumber: leg.truck_number || "",
            truckDriverName: leg.truck_driver_name || "",
            truckDriverMobile: leg.truck_driver_mobile || "",
            shippingLineId: leg.shipping_line_id || "",
            vesselName: leg.vessel_name || "",
            voyageNumber: leg.voyage_number || "",
            containerNumber: leg.container_number || "",
            sealNumber: leg.seal_number || "",
            blNumber: leg.bl_number || "",
            portOfLoading: leg.port_of_loading || "",
            portOfDischarge: leg.port_of_discharge || "",
            etd: leg.etd ? String(leg.etd).split("T")[0] : "",
            eta: leg.eta ? String(leg.eta).split("T")[0] : "",
            customsCountryId: leg.customs_country_id || "",
            customsPointText: leg.customs_point_text || "",
            customsClearingAgentId: leg.customs_clearing_agent_id || "",
            clearanceType: (leg.clearance_type as ClearanceType) || "",
            dutyTreatment: (leg.duty_treatment as DutyTreatment) || "",
            dutyAmount: leg.duty_amount != null ? String(leg.duty_amount) : "",
            dutyCurrency: leg.duty_currency || "",
            dutyPayer: leg.duty_payer || "",
            customsReceiptRef: leg.customs_receipt_ref || "",
            customsClearanceDate: leg.customs_clearance_date ? String(leg.customs_clearance_date).split("T")[0] : "",
            plannedDeparture: leg.planned_departure ? String(leg.planned_departure).split("T")[0] : "",
            actualDeparture: leg.actual_departure ? String(leg.actual_departure).split("T")[0] : "",
            plannedArrival: leg.planned_arrival ? String(leg.planned_arrival).split("T")[0] : "",
            actualArrival: leg.actual_arrival ? String(leg.actual_arrival).split("T")[0] : "",
            status: leg.status || "pending",
            handoverId: leg.handover_id || "",
            remarks: leg.remarks || "",
            responsibleUserId: leg.responsible_user_id || "",
            billOfEntryNo: leg.bill_of_entry_no || "",
            pgmNumber: leg.pgm_number || "",
            declarationReference: leg.declaration_reference || "",
            taxAmount: leg.tax_amount != null ? String(leg.tax_amount) : "",
            otherCharges: leg.other_charges != null ? String(leg.other_charges) : "",
            customsStatus: (leg.customs_status as LegCustomsStatus) || "not_applicable",
            estimatedExpenseAmount: leg.estimated_expense_amount != null ? String(leg.estimated_expense_amount) : "",
            actualExpenseAmount: leg.actual_expense_amount != null ? String(leg.actual_expense_amount) : "",
            expenseCurrency: leg.expense_currency || "",
            currentTaskId: leg.current_task_id || null,
            handlerType: leg.handler_type || (leg.partner_name || leg.partner_account_id ? "external_partner" : "our_branch"),
            partnerType: leg.partner_type || "",
            partnerName: leg.partner_name || "",
            partnerAccountId: leg.partner_account_id || "",
            partnerAccountNumber: leg.partner_account_number || "",
            partnerCountryName: leg.partner_country_name || "",
            airlineName: leg.airline_name || "",
            flightNumber: leg.flight_number || "",
            airwayBillNo: leg.airway_bill_no || "",
            railwayOperator: leg.railway_operator || "",
            wagonNumber: leg.wagon_number || "",
            railContainerNumber: leg.rail_container_number || "",
            insuranceRequired: Boolean(leg.insurance_required)
          }))
        : [],
      loadingAllocations: Array.isArray(order.loading_allocations)
        ? order.loading_allocations.map((row: Record<string, any>, idx: number) => ({
            id: row.id,
            rowSerial: row.row_serial ?? idx + 1,
            warehouseId: row.warehouse_id || "",
            warehouseName: row.warehouse_name || "",
            sourceLocationText: row.source_location_text || "",
            quantity: row.quantity != null ? String(row.quantity) : "",
            unit: row.unit || "",
            remarks: row.remarks || ""
          }))
        : []
    });

    const nextState = emptyPartyState();
    for (const link of order.party_links ?? []) {
      if (nextState[link.role_key]) {
        nextState[link.role_key] = {
          customerId: link.party_customer_id || "",
          customerName: link.party_customer_name || "",
          companyId: link.party_company_id || "",
          companyName: link.party_company_name || "",
          addressText: link.selected_address_text || "",
          addressSource: link.selected_address_source || ""
        };
      }
    }
    if (!nextState.supplier.customerName && order.customer_name) {
      nextState.supplier.customerName = order.customer_name;
      nextState.supplier.customerId = order.customer_id || "";
    }
    setPartySelections(nextState);

    // (Resume step was already derived from the order's real stage/status above — a field-
    // completeness guess must not override it.)
  };

  const openedLink = useRef("");
  // Deep-link support: a Handover Inbox "Open Linked Form" click lands here with
  // ?id=<orderId> — auto-open the SAME order (never a fresh blank form) once the
  // orders list has loaded far enough to find it.
  useEffect(() => {
    const targetId = searchParams?.get("id");
    if (isFormOpen || !targetId || orders.length === 0 || openedLink.current === searchParams?.toString()) return;
    const target = orders.find((o) => o.id === targetId);
    if (target) { openedLink.current = searchParams?.toString() ?? ""; loadEditOrder(target); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, orders, isFormOpen]);

  const handleExportCsv = () => {
    if (!orders.length) return;
    const headers = [
      tt("th_order_no", "Order No"),
      tt("th_party", "Party"),
      tt("th_goods", "Goods"),
      tt("csv_chs_code", "CHS Code"),
      tt("th_movement", "Movement"),
      tt("csv_transport", "Transport"),
      tt("csv_shipment", "Shipment"),
      tt("csv_loading_source", "Loading Source"),
      tt("th_route", "Route"),
      tt("csv_supplier", "Supplier"),
      tt("csv_importer", "Importer"),
      tt("csv_exporter", "Exporter"),
      tt("csv_buyer", "Buyer"),
      tt("csv_created_date", "Created Date")
    ];
    const rows = orders.map((o) => [
      o.order_no || "-",
      o.customer_name || "-",
      o.goods_name || "-",
      o.goods_chs_code || "-",
      o.movement_type ? movementTypeLabel(lang, o.movement_type) : "-",
      o.transport_mode ? transportModeLabel(lang, o.transport_mode) : "-",
      o.shipment_type || "-",
      o.loading_source_name || o.loading_source || "-",
      formatOrderCompleteRoute(o) || "-",
      o.customer_name || "-",
      o.importer_name || "-",
      o.exporter_name || "-",
      o.buyer_name || "-",
      o.created_at ? new Date(o.created_at).toLocaleDateString() : "-"
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `customer_orders_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintOrder = (order: ClearingCustomerOrderRow) => {
    const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
    const align = isRtl ? "right" : "left";
    const fullRouteStr = formatOrderCompleteRoute(order);
    const hasIntermediate = (Array.isArray((order as any).intermediate_stages) && (order as any).intermediate_stages.length > 0) || (Array.isArray(order.legs) && order.legs.length > 1);

    const html = `
      <html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}"><head><title>${order.order_no || tt("title", "Customer Order")}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;}
        h1{margin:0 0 10px 0;}
        table{width:100%;border-collapse:collapse;margin-top:16px;}
        th,td{border:1px solid #cbd5e1;padding:8px;text-align:${align};font-size:12px;}
        th{background:#f1f5f9;}
        .corridor-box{margin-top:16px;padding:12px;border:1px solid #93c5fd;border-radius:8px;background:#f0f9ff;}
      </style></head><body>
      <h1>${order.order_no || tt("title", "Customer Order")}</h1>
      <p><strong>${tt("party", "Party")}:</strong> ${order.customer_name || "-"}</p>
      <p><strong>${tt("print_goods", "Goods")}:</strong> ${[order.goods_name, order.goods_chs_code ? `CHS ${order.goods_chs_code}` : "", order.goods_variation_label, order.goods_origin_country_name].filter(Boolean).join(" • ") || "-"}</p>
      <p><strong>${tt("print_route", "Route")}:</strong> ${fullRouteStr || "-"}</p>
      <p><strong>${tt("print_movement", "Movement")}:</strong> ${order.movement_type ? movementTypeLabel(lang, order.movement_type) : "-"}</p>
      ${hasIntermediate ? `
        <div class="corridor-box">
          <h3 style="margin:0 0 8px 0;font-size:13px;color:#1e40af;">${t(lang, "clearing.print_route_transit_details", "Route & Multi-Stage Transit Details")}</h3>
          <p style="margin:0 0 8px 0;font-size:12px;"><strong>Progression:</strong> ${fullRouteStr}</p>
          <table>
            <thead>
              <tr>
                <th>${t(lang, "clearing.col_stage", "Stage")}</th>
                <th>${t(lang, "clearing.col_country", "Country")}</th>
                <th>${t(lang, "clearing.col_branch_location", "Branch / Location")}</th>
                <th>${t(lang, "clearing.col_operation", "Operation")}</th>
                <th>${t(lang, "clearing.col_entry_exit_details", "Entry / Exit Details")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${t(lang, "clearing.print_origin", "Origin")}</td>
                <td>${order.loading_country_name || "-"}</td>
                <td>${order.loading_location_name || order.loading_place || "-"}</td>
                <td>${t(lang, "clearing.print_export_clearance", "Export Clearance")}</td>
                <td>Exit: ${order.exit_border_port_name || "-"}</td>
              </tr>
              ${((order as any).intermediate_stages || []).map((stg: any, i: number) => `
                <tr>
                  <td>Intermediate ${i + 1}</td>
                  <td>${stg.countryName || "-"}</td>
                  <td>${stg.branchName || "-"}</td>
                  <td style="text-transform:uppercase;">${stg.operation || "Transit"}</td>
                  <td>${[stg.entryPoint ? `Entry: ${stg.entryPoint}` : "", stg.exitPoint ? `Exit: ${stg.exitPoint}` : ""].filter(Boolean).join(" • ") || "-"}</td>
                </tr>
              `).join("")}
              <tr>
                <td>${t(lang, "clearing.print_destination", "Destination")}</td>
                <td>${order.receiving_country_name || "-"}</td>
                <td>${order.receiving_location_name || order.receiving_place || order.destination_city || "-"}</td>
                <td>${t(lang, "clearing.print_import_clearance", "Import Clearance")}</td>
                <td>Entry: ${order.entry_border_port_name || "-"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ` : ""}
      <table>
        <thead><tr><th>${tt("print_role", "Role")}</th><th>${tt("party", "Party")}</th><th>${tt("print_company", "Company")}</th><th>${tt("print_address", "Address")}</th></tr></thead>
        <tbody>
          ${(order.party_links || []).map((link) => `
            <tr>
              <td>${partyRoleLabel(lang, link.role_key)}</td>
              <td>${link.party_customer_name || "-"}</td>
              <td>${link.party_company_name || "-"}</td>
              <td>${link.selected_address_text || "-"}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
      </body></html>`;
    import("@/lib/store/print-store").then(({ printStore }) => {
      printStore.openPrint(html, tt("print_title", "Clearing Order"));
    });
  };

  const handleSaveProgress = async (advanceStep: boolean = false) => {
    // Re-entrancy guard: some step-transition buttons aren't individually
    // disabled while saving, so a double-click under high API latency could
    // otherwise fire two overlapping saves — creating a duplicate draft order
    // and double-advancing currentStep when both responses resolve.
    if (saving) return;

    // Cross-border road rule: a real registered truck (Truck Master) is required
    // once the leg actually crosses a country border; a temporary one-time truck
    // is only for local/short transfers (warehouse<->port, yard<->warehouse, etc).
    // Judged on the registration type each leg will ACTUALLY be saved with (the 1B assignment
    // mode decides it) — checking only the stale per-leg value let a "Hired" truck through to the
    // database CHECK constraint, which then rejected the whole 1B/1C save with a raw SQL error.
    const effectiveLegRegType = (leg: any) =>
      legTruckRegistrationType({
        legValue: leg.truckRegistrationType,
        assignmentMode: formData.truck_id ? "permanent" : formData.truck_assignment_mode,
        orderRegistrationType: formData.truck_registration_type
      });
    // every way between two countries has its own truck or container; the order's first truck is in the truck_* fields
    const plan = transportPlan(formData);
    const mainKey = mainPartKey(formData);
    const truckLegIdx = plan.find((p) => p.key === mainKey)?.leg ?? -1;
    const carrierOf = (i: number): Carrier => plan.find((p) => p.leg === i)?.carrier ?? {};
    const invalidCrossBorderLeg = formData.legs.find((leg: any, i: number) =>
      i === truckLegIdx && violatesCrossBorderTruckRule({ ...leg, truckRegistrationType: effectiveLegRegType(leg) })
    );
    if (invalidCrossBorderLeg) {
      alert(
        tt(
          "err_cross_border_truck",
          `Leg #${invalidCrossBorderLeg.legNo} crosses a country border by road and must use a registered truck from the Truck Master, not a temporary one-time truck.`
        )
      );
      return;
    }

    setSaving(true);
    setSuccessMessage("");
    try {
      const supplier = partySelections.supplier;
      const isFinalConfirm = advanceStep && (currentStep === 4 || currentStep === 3);

      // Only rows the user actually filled in count as goods. The empty default row used to be saved
      // as a phantom "Goods / 1 bag / 50 kg" allocation on every 1A save.
      const goodsItems = (formData.goods_items || []).filter((g) => g.goodsName || g.goodsId);
      const firstGoods = goodsItems[0] ?? defaultGoodsItem();
      const totalQuantity = goodsItems.reduce((acc, g) => acc + (Number(g.quantity) || 0), 0);
      const totalGrossKg = goodsItems.reduce((acc, g) => acc + (Number(g.totalKg) || 0), 0);
      // Real per-row weights: gross, tare and NET are three different numbers. The aggregate net
      // used to be written from the gross total, so a 1C Save Draft stored gross in `goods_net_weight`.
      const sumKg = (pick: (g: CustomerOrderGoodsItem) => unknown) => goodsItems.reduce((acc, g) => acc + (Number(pick(g)) || 0), 0);
      const aggGrossKg = sumKg((g) => g.grossWeight || g.totalKg);
      const aggEmptyKg = goodsItems.reduce((acc, g) => acc + goodsWeights(g).tare, 0);
      const aggNetKg = goodsItems.reduce((acc, g) => acc + goodsWeights(g).net, 0);
      const aggregatedGoodsNames = goodsItems.map((g) => g.goodsName).filter(Boolean).join(", ") || formData.goods_name || null;

      // Determine effective truck values based on truck_assignment_mode
      let effTruckId = formData.truck_id || null;
      let effTruckNumber = formData.truck_number || null;
      let effDriverName = formData.truck_driver_name || null;
      let effDriverMobile = formData.truck_driver_mobile || null;
      let effTransportCo = formData.truck_transport_company || null;

      if (formData.truck_assignment_mode === "later") {
        effTruckId = null;
        effTruckNumber = "TO BE ASSIGNED";
        effDriverName = null;
        effDriverMobile = null;
        effTransportCo = null;
      }

      // Map multi-goods to loading allocations
      const effectiveAllocations = goodsItems.map((g, idx) => ({
        id: g.id || undefined,
        rowSerial: idx + 1,
        warehouseId: g.warehouseId || formData.loading_source_warehouse_id || null,
        warehouseName: g.warehouseName || (g.warehouseSourceType === "customer_warehouse" ? "Customer Warehouse" : "Company Warehouse"),
        sourceLocationText: g.warehouseAddressText || g.warehouseName || formData.loading_source_name || null,
        facilityCountryId: g.warehouseSourceType === "company_warehouse" ? null : g.facilityCountryId || null,
        facilityStateProvinceId: g.warehouseSourceType === "company_warehouse" ? null : g.facilityStateProvinceId || null,
        facilityCityId: g.warehouseSourceType === "company_warehouse" ? null : g.facilityCityId || null,
        facilityPostalCode: g.warehouseSourceType === "company_warehouse" ? null : g.facilityPostalCode || null,
        facilityAddressDetail: g.warehouseSourceType === "company_warehouse" ? null : g.facilityAddressDetail ?? null,
        quantity: Number(g.quantity) || 0,
        unit: g.unit || "Bags",
        remarks: `${g.goodsName || 'Goods'}${g.kgPerQty ? ` (${g.kgPerQty} kg/${g.unit || 'unit'})` : ""} • Total: ${g.totalKg || 0} kg`
      }));

      // Route legs
      const legsToSave =
        formData.legs && formData.legs.length > 0
          ? formData.legs.map((leg, legIdx) => ({
              id: leg.id,
              legNo: leg.legNo,
              fromCountryId: leg.fromCountryId || null,
              fromCountryName: leg.fromCountryName || null,
              toCountryId: leg.toCountryId || null,
              toCountryName: leg.toCountryName || null,
              fromLocationText: leg.fromLocationText || null,
              toLocationText: leg.toLocationText || null,
              fromLocationId: leg.fromLocationId || null,
              toLocationId: leg.toLocationId || null,
              fromGateId: leg.fromGateId || null,
              toGateId: leg.toGateId || null,
              customsOfficeId: leg.customsOfficeId || null,
              customsTreatment: leg.customsTreatment || leg.dutyTreatment || null,
              transportMode: leg.transportMode || null,
              responsibleCountryBranchId: leg.responsibleCountryBranchId || null,
              responsibleCityBranchId: leg.responsibleCityBranchId || null,
              responsibleClearingAgentId: leg.responsibleClearingAgentId || null,
              // The truck belongs to ONE road leg — never to the whole multi-modal journey.
              truckId: legIdx === truckLegIdx ? effTruckId : carrierOf(legIdx).truckId || null,
              truckRegistrationType: legIdx === truckLegIdx ? effectiveLegRegType(leg) : carrierOf(legIdx).truckId ? "registered" : null,
              truckNumber: legIdx === truckLegIdx ? effTruckNumber : carrierOf(legIdx).truckNumber || null,
              truckDriverName: legIdx === truckLegIdx ? effDriverName : carrierOf(legIdx).driverName || null,
              truckDriverMobile: legIdx === truckLegIdx ? effDriverMobile : carrierOf(legIdx).driverMobile || null,
              shippingLineId: leg.shippingLineId || null,
              vesselName: carrierOf(legIdx).vessel || leg.vesselName || null,
              voyageNumber: leg.voyageNumber || null,
              containerNumber: carrierOf(legIdx).containerNo || leg.containerNumber || null,
              sealNumber: carrierOf(legIdx).sealNo || leg.sealNumber || null,
              blNumber: carrierOf(legIdx).blNo || leg.blNumber || null,
              portOfLoading: leg.portOfLoading || formData.loading_port_name || null,
              portOfDischarge: leg.portOfDischarge || formData.destination_port_name || null,
              etd: leg.etd || null,
              eta: leg.eta || null,
              customsCountryId: leg.customsCountryId || null,
              customsPointText: leg.customsPointText || null,
              customsClearingAgentId: leg.customsClearingAgentId || null,
              clearanceType: leg.clearanceType || null,
              dutyTreatment: leg.dutyTreatment || null,
              dutyAmount: leg.dutyAmount ? Number(leg.dutyAmount) : null,
              dutyCurrency: leg.dutyCurrency || null,
              dutyPayer: leg.dutyPayer || null,
              customsReceiptRef: leg.customsReceiptRef || null,
              customsClearanceDate: leg.customsClearanceDate || null,
              plannedDeparture: leg.plannedDeparture || formData.planned_departure_date || null,
              actualDeparture: leg.actualDeparture || formData.actual_departure_date || null,
              plannedArrival: leg.plannedArrival || formData.planned_arrival_date || null,
              actualArrival: leg.actualArrival || formData.actual_arrival_date || null,
              status: leg.status || "pending",
              handoverId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leg.handoverId) ? leg.handoverId : null,
              remarks: leg.remarks || null,
              responsibleUserId: leg.responsibleUserId || null,
              billOfEntryNo: leg.billOfEntryNo || null,
              pgmNumber: leg.pgmNumber || null,
              declarationReference: leg.declarationReference || null,
              taxAmount: leg.taxAmount ? Number(leg.taxAmount) : null,
              otherCharges: leg.otherCharges ? Number(leg.otherCharges) : null,
              customsStatus: leg.customsStatus || "not_applicable",
              estimatedExpenseAmount: leg.estimatedExpenseAmount ? Number(leg.estimatedExpenseAmount) : null,
              actualExpenseAmount: leg.actualExpenseAmount ? Number(leg.actualExpenseAmount) : null,
              expenseCurrency: leg.expenseCurrency || null,
              handlerType: leg.handlerType || "our_branch",
              partnerType: leg.partnerType || null,
              partnerName: leg.partnerName || null,
              partnerAccountId: leg.partnerAccountId || null,
              partnerAccountNumber: leg.partnerAccountNumber || null,
              partnerCountryName: leg.partnerCountryName || null,
              insuranceRequired: Boolean(leg.insuranceRequired ?? leg.insurance_required),
              insurance_required: Boolean(leg.insuranceRequired ?? leg.insurance_required)
            }))
          : [
              {
                legNo: 1,
                transportMode: formData.transport_mode || "by_sea",
                fromCountryId: formData.loading_country_id || null,
                fromCountryName: formData.loading_country_name || null,
                toCountryId: formData.receiving_country_id || null,
                toCountryName: formData.receiving_country_name || null,
                fromLocationText: formData.loading_place || formData.loading_source_name || firstGoods.warehouseName || null,
                toLocationText: formData.receiving_place || formData.final_delivery_location || formData.destination_port_name || null,
                portOfLoading: formData.exit_border_port_name || formData.loading_port_name || null,
                portOfDischarge: formData.entry_border_port_name || formData.destination_port_name || null,
                truckId: formData.transport_mode === "by_road" ? effTruckId : null,
                truckRegistrationType: formData.transport_mode === "by_road" ? legTruckRegistrationType({ assignmentMode: formData.truck_id ? "permanent" : formData.truck_assignment_mode, orderRegistrationType: formData.truck_registration_type }) : null,
                truckNumber: formData.transport_mode === "by_road" ? effTruckNumber : null,
                truckDriverName: formData.transport_mode === "by_road" ? effDriverName : null,
                truckDriverMobile: formData.transport_mode === "by_road" ? effDriverMobile : null,
                status: "pending",
                plannedDeparture: formData.planned_departure_date || null,
                actualDeparture: formData.actual_departure_date || null,
                plannedArrival: formData.planned_arrival_date || null,
                actualArrival: formData.actual_arrival_date || null,
                insuranceRequired: Boolean((formData.legs?.[0] as any)?.insuranceRequired ?? (formData.legs?.[0] as any)?.insurance_required),
                insurance_required: Boolean((formData.legs?.[0] as any)?.insuranceRequired ?? (formData.legs?.[0] as any)?.insurance_required)
              }
            ];

      const payload = {
        ...formData,
        status: isFinalConfirm ? "booking_confirmed" : formData.status || "pending",
        customer_id: supplier.customerId || formData.customer_id || null,
        customer_name: supplier.customerName || formData.customer_name || null,
        goods_id: firstGoods.goodsId || formData.goods_id || null,
        goods_variation_id: firstGoods.goodsVariationId || formData.goods_variation_id || null,
        goods_name: aggregatedGoodsNames,
        goods_chs_code: firstGoods.goodsChsCode || formData.goods_chs_code || null,
        goods_variation_label: firstGoods.goodsVariationLabel || formData.goods_variation_label || null,
        goods_brand: firstGoods.brandQuality || formData.goods_brand || null,
        goods_size: firstGoods.size || formData.goods_size || null,
        goods_origin_country_name: firstGoods.originCountry || formData.goods_origin_country_name || null,
        goods_quantity: totalQuantity || (formData.goods_quantity ? Number(formData.goods_quantity) : null),
        goods_unit: firstGoods.unit || formData.goods_unit || "Bags",
        goods_bags_cartons: totalQuantity || (formData.goods_bags_cartons ? Number(formData.goods_bags_cartons) : null),
        goods_gross_weight: aggGrossKg || (formData.goods_gross_weight ? Number(formData.goods_gross_weight) : null),
        goods_empty_weight: goodsItems.length ? aggEmptyKg : (formData.goods_empty_weight ? Number(formData.goods_empty_weight) : null),
        goods_net_weight: aggNetKg || (formData.goods_net_weight ? Number(formData.goods_net_weight) : null),
        truck_id: effTruckId,
        truck_number: effTruckNumber,
        truck_driver_name: effDriverName,
        truck_driver_mobile: effDriverMobile,
        truck_transport_company: effTransportCo,
        exporter_name: partySelections.exporter.customerName || formData.exporter_name || null,
        importer_name: partySelections.importer.customerName || formData.importer_name || null,
        buyer_name: partySelections.buyer.customerName || formData.buyer_name || null,
        consignee_name: partySelections.consignee.customerName || formData.consignee_name || null,
        notify_party_name: partySelections.notify_party.customerName || formData.notify_party_name || null,
        party_links: Object.entries(partySelections)
          .filter(([, s]) => Boolean(s.customerName || s.companyName || s.addressText))
          .map(([roleKey, selection]) => ({
            roleKey: roleKey as PartyRoleKey,
            partyCustomerId: selection.customerId || null,
            partyCustomerName: selection.customerName || null,
            partyCompanyId: selection.companyId || null,
            partyCompanyName: selection.companyName || null,
            selectedAddressText: selection.addressText || null,
            selectedAddressSource: selection.addressSource || null
          } satisfies PartyLinkInput)),
        // 1B fleet fields live in the truck_details jsonb object (the server merges it so the
        // confirmation marker written by "Confirm Truck" can never be erased by a later draft save).
        truck_details: {
          vehicleType: formData.truck_vehicle_type || null,
          arrivalTime: formData.truck_arrival_time || null,
          loadingLocation: formData.truck_loading_location || null,
          truckStatus: formData.truck_status || null,
          truckPhotos: formData.truck_photo_url ? [formData.truck_photo_url] : undefined,
          truckPhotoName: formData.truck_photo_name || null,
          poRef: formData.truck_po_ref || null,
          description: formData.truck_description || null,
          assignmentMode: formData.truck_assignment_mode || null
        },
        // Every office that works on the route and the truck get their expense bill by themselves (the server numbers them).
        expense_bills: orderBills({ ...formData, truck_number: effTruckNumber }),
        // The complete 1C manifest (every field the user entered), restored on reopen.
        goods_items: goodsItems.filter((g) => g.goodsName || g.goodsId),
        legs: legsToSave,
        loadingAllocations: effectiveAllocations
      };

      const response = await fetch(
        editingOrderId ? `/api/erp/clearing-agent/customer-order/${editingOrderId}` : "/api/erp/clearing-agent/customer-order",
        {
          method: editingOrderId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );

      const result = await response.json();
      if (!result.success) throw new Error(result.error || tt("save_failed", "Failed to save order"));

      const savedOrder = result.data;
      if (!editingOrderId && savedOrder?.id) {
        setEditingOrderId(savedOrder.id);
      }
      // Take the server's authoritative identity + workflow state back into the form. Without
      // this the form kept the stale "pending"/blank values it loaded, so the Live Report showed
      // "Draft" after saving and every later draft-save re-sent an outdated status.
      if (savedOrder) {
        setFormData((c) => ({
          ...c,
          order_no: savedOrder.order_no || c.order_no,
          super_admin_serial: savedOrder.super_admin_serial || c.super_admin_serial,
          country_serial: savedOrder.country_serial || c.country_serial,
          branch_serial: savedOrder.branch_serial || c.branch_serial,
          entry_serial: savedOrder.entry_serial || c.entry_serial,
          status: savedOrder.status || c.status,
          current_stage: savedOrder.current_stage || c.current_stage,
          expense_bills: Array.isArray(savedOrder.expense_bills) ? savedOrder.expense_bills : c.expense_bills
        }));
      }

      setSuccessMessage(
        advanceStep && currentStep === 4
          ? tt("order_completed_successfully", "Order {orderNo} completed successfully!").replace("{orderNo}", savedOrder?.order_no || "")
          : tt("order_saved_short", "Order {orderNo} saved.").replace("{orderNo}", savedOrder?.order_no || formData.order_no || "")
      );

      void refreshOrders();

      if (advanceStep && currentStep < 4) {
        const nextStep = (currentStep + 1) as 1 | 2 | 3 | 4;
        const nextSub: "1A" | "1B" | "1C" = nextStep === 2 ? "1B" : nextStep === 3 ? "1C" : "1C";
        setStageHandoverPrompt({
          orderId: savedOrder?.id || editingOrderId || "",
          orderNo: savedOrder?.order_no || formData.order_no || "Draft",
          currentStepNum: currentStep,
          currentStepTitle: stepsList[currentStep - 1]?.title || `Step ${currentStep}`,
          nextStepNum: nextStep,
          nextStepTitle: stepsList[nextStep - 1]?.title || `Step ${nextStep}`,
          nextSubStep: nextSub,
          defaultTask: currentStep === 1
            ? tt("task_truck_transport", "Please assign and enter Truck & Transport fleet details for Order {orderNo}.").replace("{orderNo}", savedOrder?.order_no || formData.order_no || "")
            : currentStep === 2
            ? tt("task_goods_manifest", "Please enter Goods manifest and warehouse breakdown for Order {orderNo}.").replace("{orderNo}", savedOrder?.order_no || formData.order_no || "")
            : tt("task_expenses_review", "Please review expenses, Shipping Line Admin and Customs clearance for Order {orderNo}.").replace("{orderNo}", savedOrder?.order_no || formData.order_no || ""),
          transferType: currentStep === 1 ? "truck_task" : currentStep === 2 ? "goods_verification" : "shipping_handover"
        });
      } else if (advanceStep && currentStep === 4) {
        // Offer the handover choice before clearing the wizard — resetForm() runs
        // only after the user picks "Continue Myself" or finishes an assignment.
        setJustCompletedOrder({
          id: savedOrder?.id,
          orderNo: savedOrder?.order_no || "",
          countryId: formData.loading_country_id || formData.receiving_country_id || null,
          customerName: partySelections.supplier.customerName || formData.customer_name || null
        });
      }
      return savedOrder;
    } catch (error: any) {
      alert(`${tt("err_save_failed", "Save failed")}: ${error?.message || error}`);
    } finally {
      setSaving(false);
    }
  };

  const handleOrderApprovalAction = async (orderId: string, action: "submit" | "approve" | "reject") => {
    if (action === "reject") {
      const reason = window.prompt(tt("reject_reason_prompt", "Reason for rejection (optional):") ?? "") ?? "";
      return handleOrderApprovalActionWithReason(orderId, action, reason);
    }
    return handleOrderApprovalActionWithReason(orderId, action, null);
  };

  const handleOrderApprovalActionWithReason = async (orderId: string, action: "submit" | "approve" | "reject", reason: string | null) => {
    setApprovalActionOrderId(orderId);
    try {
      const response = await fetch(`/api/erp/clearing-agent/customer-order/${orderId}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: reason || undefined })
      });
      const result = await response.json();
      if (!result.success) throw new Error(result.error || tt("approval_action_failed", "Action failed"));
      await fetchInitialData();
    } catch (error: any) {
      alert(`${tt("approval_action_failed", "Action failed")}: ${error?.message || error}`);
    } finally {
      setApprovalActionOrderId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!confirm(tt("confirm_delete", "Are you sure you want to delete this customer order?"))) return;
    try {
      const res = await fetch(`/api/erp/clearing-agent/customer-order/${orderId}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || tt("err_delete_order_failed", "Failed to delete order"));
        return;
      }
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      setSuccessMessage(tt("order_deleted", "Customer order deleted successfully"));
      setTimeout(() => setSuccessMessage(""), 4000);
    } catch (error) {
      console.error("Failed to delete order", error);
    }
  };

  const activeOrderStep = currentStep === 1 ? e1SubSection - 1 : currentStep;
  // each step starts at its top, also when the button pressed was at the bottom of a long one
  const orderTopRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (isFormOpen) orderTopRef.current?.scrollIntoView({ block: "start" }); }, [activeOrderStep, isFormOpen]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(""), 6000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  // every order opens on its first section
  useEffect(() => { if (isFormOpen) setE1SubSection(1); }, [isFormOpen]);

  const selectedCustomerInfo = useMemo(() => {
    return customers.find((c) => c.id === formData.customer_id);
  }, [customers, formData.customer_id]);

  const selectedAccountInfo = useMemo(() => {
    return accounts.find(
      (a) =>
        (formData.customer_id && a.customer_id === formData.customer_id) ||
        a.id === formData.customer_id ||
        (selectedCustomerInfo && a.id === (selectedCustomerInfo as any).account_id)
    );
  }, [accounts, formData.customer_id, selectedCustomerInfo]);

  const selectedSupplierInfo = useMemo(() => {
    const sId = partySelections.supplier?.customerId || partySelections.exporter?.customerId;
    return customers.find((c) => c.id === sId);
  }, [customers, partySelections]);

  const selectedBuyerInfo = useMemo(() => {
    const bId = partySelections.buyer?.customerId || partySelections.importer?.customerId;
    return customers.find((c) => c.id === bId);
  }, [customers, partySelections]);

  const handleDirectCustomerChange = (customerId: string) => {
    const cust = customers.find((c) => c.id === customerId);
    const acc = accounts.find((a) => (a.customer_id && a.customer_id === customerId) || a.id === customerId);
    const effectiveCustName = cust?.customer_name || acc?.name || "";
    setFormData((current) => ({
      ...current,
      customer_id: customerId,
      customer_name: effectiveCustName
    }));
    handlePartyChange("supplier", {
      customerId,
      customerName: effectiveCustName,
      companyId: (cust as any)?.company_id || (cust as any)?.companyId || "",
      companyName: (cust as any)?.company_name || "",
      addressText: cust?.address || "",
      addressSource: "customer"
    });
  };

  // Unified Operational Stage Workflow Handlers (1A -> 1B -> 1C)
  //
  // Every handler first PERSISTS the step the user is on (handleSaveProgress returns the saved
  // order, or undefined after it already told the user why it failed) and aborts if that failed —
  // the previous code carried on to the stage action even when the save had been rejected, then
  // reported "Failed to ..." for actions the server had in fact committed.

  /** 1A is complete enough to hand over / continue: a customer and a route are required. */
  const validateStage1A = (): string | null => {
    if (!partySelections.supplier.customerName && !formData.customer_name && !formData.customer_id) {
      return tt("err_1a_customer_required", "Please select the Customer Account in Stage 1A before continuing.");
    }
    if (!formData.legs?.length && !formData.loading_country_id && !formData.receiving_country_id) {
      return tt("err_1a_route_required", "Please set the route (origin and destination country) in Stage 1A before continuing.");
    }
    const missing = missingRoutePoints(lang, formData);
    if (missing.length) return `${tt("err_1a_points_required", "Please choose from the Loading & Receiving master")}:\n• ${missing.join("\n• ")}`;
    const offices = missingOffices(lang, formData);
    if (offices.length) return `${tt("err_offices_required", "Please choose who does the customs work")}:\n• ${offices.join("\n• ")}`;
    return null;
  };

  /** Pull the server's workflow state (status / stage / confirmed truck) back into the open form. */
  const syncWorkflowState = (patch: Record<string, any>) => {
    setFormData((c) => ({ ...c, ...patch }));
  };

  const postWorkflow = async (orderId: string, body: Record<string, any>, failMessage: string) => {
    const res = await fetch(`/api/erp/clearing-agent/customer-order/${orderId}/workflow`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      const detail = typeof json?.error === "string" ? json.error : json?.error?.message;
      throw new Error(detail || failMessage);
    }
    return json;
  };

  /** The stage assigned to the current user, if they still have to ACCEPT it before working on it. */
  const needsAcceptance = (stage: "1B" | "1C"): boolean => {
    const row = editingOrderId ? orders.find((o) => o.id === editingOrderId) : null;
    const h: any = (row as any)?.latest_handover;
    const wanted = stage === "1B" ? "truck_task" : "goods_verification";
    return Boolean(h && h.transfer_type === wanted && h.status === "pending" && h.receiver_user_id && h.receiver_user_id === userContext.context?.userId);
  };

  const handleAcceptStage = async () => {
    if (saving || !editingOrderId) return;
    setSaving(true);
    try {
      await postWorkflow(editingOrderId, { action: "accept_stage" }, tt("err_accept_stage", "Could not accept the assignment"));
      setSuccessMessage(tt("asg_accepted_msg", "Assignment accepted."));
      await refreshOrders();
    } catch (err: any) {
      alert(err.message || tt("err_accept_stage", "Could not accept the assignment"));
    } finally {
      setSaving(false);
    }
  };

  /** Our offices on the route get their customs work in the Transfer & Handover Center: one task per place, given again when the user changes. */
  const sendOfficeWork = async (orderId: string, orderNo: string, only?: string): Promise<boolean> => {
    try {
      const sent = await apiPost<{ office_tasks: Record<string, OfficeTask>; office_notes: Record<string, OfficeNote>; names: string[]; failed: string }>(`/api/erp/clearing-agent/customer-order/${orderId}/office-work`, { action: "send", only: only ?? null });
      setFormData((c) => ({ ...c, office_tasks: sent.office_tasks, office_notes: sent.office_notes }));
      if (sent.failed) throw new Error(sent.failed);
      if (sent.names.length) setSuccessMessage(tt("order_saved_sent", "Order {orderNo} saved. Customs work sent to {names}.").replace("{orderNo}", orderNo).replace("{names}", sent.names.join(", ")));
      return true;
    } catch (err: any) {
      alert(`${tt("err_office_task", "The order is saved, but the work was not sent to the office user")}: ${err?.message || ""}`);
      return false;
    }
  };

  /** Save beside one office: keeps the order, makes that place's bill and gives our user the work at once. */
  const saveOffice = async (key: string) => {
    if (saving) return;
    if (!formData.movement_scenario || !(formData.customer_id || formData.customer_name)) { alert(tt("office_needs_order", "Choose the order type and the customer first.")); return; }
    const saved = await handleSaveProgress(false);
    if (saved?.id) await sendOfficeWork(saved.id, saved.order_no || formData.order_no, key);
  };

  /** Send the next piece of work to a user: the server keeps the hand-over and puts it in that user's tasks. */
  const handleSend = async (stage: SendStage, target: SendTarget) => {
    if (saving) return;
    const problem = stage === "truck" ? validateStage1A() : stage === "goods" ? truckProblem() : null;
    if (problem) { alert(problem); return; }
    const where = { instructions: target.note || undefined, dueDate: target.dueDate || null };
    if (stage === "review") {
      const done = await handleCompleteGoodsEntry(true);
      if (!done) return;
    }
    const saved = await handleSaveProgress(false);
    if (!saved?.id) return;
    setSaving(true);
    try {
      await postWorkflow(saved.id, stage === "truck"
        ? { action: "handover_1a", toUserId: target.userId, toCountryId: target.countryId || null, toCountryBranchId: target.countryBranchId || null, toCityBranchId: target.cityBranchId || null, ...where }
        : { action: stage === "goods" ? "confirm_truck" : "handover_review", continueMyself: false, goodsAssigneeId: target.userId, toUserId: target.userId,
            destCountryId: target.countryId || null, destCountryBranchId: target.countryBranchId || null, destCityBranchId: target.cityBranchId || null, ...where, ...(stage === "goods" ? { truckData: truckPayloadForWorkflow() } : {}) },
        tt("err_send", "The work was not sent. Try again."));
      const record: SentRecord = { userName: target.userName, branchName: target.branchName, at: new Date().toISOString() };
      const sentTo = { ...formData.sent_to, [stage]: record };
      setFormData((c) => ({ ...c, sent_to: sentTo }));
      await apiPost(`/api/erp/clearing-agent/customer-order/${saved.id}/office-work`, { action: "sent_to", stage, target: record }).catch(() => null);
      setSuccessMessage(tt("order_assigned_to", "Order assigned to {user} successfully!").replace("{user}", target.userName));
      void refreshOrders();
    } catch (err: any) {
      alert(err.message || tt("err_send", "The work was not sent. Try again."));
    } finally {
      setSaving(false);
    }
  };

  /** 1A "Continue": save the booking first, then open 1B (previously this only flipped the tab and saved nothing). */
  const handleAdvanceFrom1A = async () => {
    const problem = validateStage1A();
    if (problem) {
      alert(problem);
      return;
    }
    const saved = await handleSaveProgress(false);
    if (!saved?.id) return;
    setStep1SubStep("1B");
    setCurrentStep(2);
  };

  const truckProblem = (): string | null => {
    const main = mainPartKey(formData);
    const open = partsWithoutTruck(formData).filter((p) => p.key !== main);
    if (open.length) return `${tt("err_part_truck", "Choose the truck, or Add later, for")}:\n• ${open.map((p) => `${partName(lang, p)}: ${p.from} → ${p.to}`).join("\n• ")}`;
    if (!main) return null;
    if (formData.truck_assignment_mode === "later") return null;
    if (isTruckPlaceholder(formData.truck_number)) {
      return tt("err_truck_number_required", "Please enter or select a Truck Number before confirming.");
    }
    if (formData.truck_assignment_mode === "hired") {
      const found = temporaryTruckProblems({ truckNumber: formData.truck_number, driverName: formData.truck_driver_name, driverMobile: formData.truck_driver_mobile });
      if (found.length) return tt("tt_err_all_three", "Temporary truck: Truck / Vehicle Number, Driver Name and a valid Driver Mobile Number (with country code) are all required.");
    } else if (!String(formData.truck_driver_name || "").trim() || !String(formData.truck_driver_mobile || "").trim()) {
      return tt("err_fleet_driver_missing", "This Fleet Master truck has no driver name or mobile number. Update the truck record in Fleet Master, then select it again.");
    }
    return null;
  };

  const truckPayloadForWorkflow = () => ({
    truckNumber: formData.truck_number || "TO BE ASSIGNED",
    truckDriverName: formData.truck_driver_name,
    truckDriverMobile: formData.truck_driver_mobile,
    vehicleType: formData.truck_vehicle_type || "Container Trailer",
    truckRegistrationType: formData.truck_assignment_mode === "later" ? null : formData.truck_registration_type || "temporary",
    truckTransportCompany: formData.truck_transport_company,
    arrivalTime: formData.truck_arrival_time,
    loadingLocation: formData.truck_loading_location,
    truckStatus: formData.truck_status || "Pending",
    truckPhotos: formData.truck_photo_url ? [formData.truck_photo_url] : undefined
  });

  const handleConfirmTruckContinueMyself = async () => {
    if (saving) return;
    if (needsAcceptance("1B")) {
      alert(tt("err_accept_first", "Please accept this assignment before confirming."));
      return;
    }
    const problem = truckProblem();
    if (problem) {
      alert(problem);
      return;
    }
    const saved = await handleSaveProgress(false);
    if (!saved?.id) return;
    setSaving(true);
    try {
      await postWorkflow(
        saved.id,
        { action: "confirm_truck", ...truckPayloadForWorkflow(), continueMyself: true },
        tt("err_confirm_truck", "Failed to confirm truck")
      );
      syncWorkflowState({ status: "truck_confirmed", current_stage: "goods_verification" });
      setSuccessMessage(tt("truck_confirmed_proceed_1c", "Truck confirmed! Proceeding to Stage 1C (Goods Entry)."));
      setStep1SubStep("1C");
      setCurrentStep(3);
      void refreshOrders();
    } catch (err: any) {
      alert(err.message || tt("err_confirm_truck", "Failed to confirm truck"));
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerReturnModal = (stage: "1B" | "1C") => {
    if (!editingOrderId) {
      alert(tt("err_save_before_return", "Please save the order before returning for correction."));
      return;
    }
    setReturnOrderInfo({
      id: editingOrderId,
      orderNo: formData.order_no || "Draft",
      stage
    });
    setReturnModalOpen(true);
  };

  /** Everything still missing before this order may be finalised (shared by 1C "Complete" and Review "Final Submit"). */
  const getCompletionProblems = (): string[] => {
    const problems: string[] = [];
    const p1a = validateStage1A();
    if (p1a) problems.push(`1A: ${p1a}`);
    for (const m of stage1bMissing({ truck_number: formData.truck_number, truck_details: { stage1bCompleted: formData.status === "truck_confirmed" || formData.status === "completed" }, status: formData.status })) {
      problems.push(`1B: ${m}`);
    }
    for (const p of partsWithoutTruck(formData)) if (p.key !== mainPartKey(formData)) problems.push(`1B: ${tt("no_truck_for", "No truck for")} ${p.from} → ${p.to}`);
    const rows = (formData.goods_items || []).filter((g) => g.goodsName || g.goodsId || g.quantity);
    for (const m of validateGoodsItems(rows)) problems.push(`1C: ${m}`);
    return problems;
  };

  /** `thenSend`: the goods are complete and the checking goes to another user, so stay on this step. */
  const handleCompleteGoodsEntry = async (thenSend = false): Promise<boolean> => {
    if (saving) return false;
    if (needsAcceptance("1C")) {
      alert(tt("err_accept_first", "Please accept this assignment before confirming."));
      return false;
    }
    // A row typed into the "Add goods" form but never added to the manifest would be silently lost.
    if (draftGoodsItem.goodsName && !draftGoodsItem.goodsId && editingGoodsIdx === null && !(formData.goods_items || []).some((g) => g.goodsName === draftGoodsItem.goodsName)) {
      alert(tt("err_unadded_goods_row", "You have a goods row that is not added to the manifest yet. Click \"Add to Manifest\" first."));
      return false;
    }
    const validItems = (formData.goods_items || []).filter((g) => g.goodsName || g.goodsId);
    const goodsProblems = validateGoodsItems(validItems);
    if (goodsProblems.length) {
      alert(`${tt("err_goods_incomplete", "Goods Entry is incomplete")}:\n• ${goodsProblems.join("\n• ")}`);
      return false;
    }
    const saved = await handleSaveProgress(false);
    if (!saved?.id) return false;
    setSaving(true);
    try {
      const totalNet = validItems.reduce((acc, g) => acc + (Number(g.netWeight || g.totalKg) || 0), 0);
      await postWorkflow(
        saved.id,
        { action: "complete_goods", goodsItems: validItems, totalItems: validItems.length, totalNetWeight: totalNet },
        tt("err_complete_goods", "Failed to complete goods entry")
      );
      syncWorkflowState({ status: "completed", current_stage: "completed" });
      setSuccessMessage(tt("goods_entry_completed", "Goods Entry completed successfully for Order {orderNo}!").replace("{orderNo}", saved.order_no || formData.order_no || ""));
      void refreshOrders();
      // Show the finished order on the Review sheet (it was saved and completed server-side).
      if (!thenSend) {
        setStep1SubStep("1C");
        setCurrentStep(4);
      }
      return true;
    } catch (err: any) {
      alert(err.message || tt("err_complete_goods", "Failed to complete goods entry"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const stepLocked = (key: "1a" | "1b" | "1c") => !checkStepAccess(userContext, key).canView;
  /** Going forward always saves the order first; going back only opens the step. */
  const goStep = (step: 1 | 2 | 3 | 4, sub: "1A" | "1B" | "1C", section?: 1 | 2) => async () => {
    const at = currentStep === 1 ? e1SubSection - 1 : currentStep;
    const to = step === 1 ? (section ?? 1) - 1 : step;
    if (to > at) {
      const problem = !formData.movement_scenario && !editingOrderId ? tt("choose_order_type", "Choose order type") : validateStage1A();
      if (problem) { alert(problem); return; }
      const saved = await handleSaveProgress(false);
      if (!saved?.id) return;
      if (at === 0) await sendOfficeWork(saved.id, saved.order_no || formData.order_no);
    }
    setCurrentStep(step); setStep1SubStep(sub); if (section) setE1SubSection(section);
  };
  const orderSteps: OrderStep[] = [
    { title: tt("strip_route", "Customer & Route"), locked: stepLocked("1a"), go: goStep(1, "1A", 1) },
    { title: tt("strip_send", "Send Work"), locked: stepLocked("1a"), go: goStep(1, "1A", 2) },
    { title: tt("strip_truck", "Truck & Loading"), locked: stepLocked("1b"), go: goStep(2, "1B") },
    { title: tt("strip_goods", "Goods & Package"), locked: stepLocked("1c"), go: goStep(3, "1C") },
    { title: tt("strip_review", "Review & Submit"), go: goStep(4, "1C") }
  ];

  const stepsList = [
    {
      num: 1,
      title: "1A: " + t(lang, "comv.step1_name", "Customer & Route"),
      shortTitle: t(lang, "com.step_short_1a", "1A: Booking"),
      desc: t(lang, "comv.step1_desc", "Account, Movement Type (Import/Export/Transit) & Route")
    },
    {
      num: 2,
      title: "1B: " + t(lang, "comv.step2_name", "Truck & Transport"),
      shortTitle: t(lang, "com.step_short_1b", "1B: Fleet"),
      desc: t(lang, "comv.step2_desc", "Fleet Assignment & Driver Details")
    },
    {
      num: 3,
      title: "1C: " + t(lang, "comv.step3_name", "Goods & Warehouse"),
      shortTitle: t(lang, "com.step_short_1c", "1C: Goods"),
      desc: t(lang, "comv.step3_desc", "Own / Other Warehouse & Goods Manifest")
    },
    {
      num: 4,
      title: t(lang, "comv.step4_name", "Review, Shipping & Customs"),
      shortTitle: t(lang, "com.step_short_4", "4: Review & Sheet"),
      desc: t(lang, "comv.step4_desc", "Expenses, Customs Agent & Confirmation")
    }
  ];

  return (
    <div className="w-full space-y-4 pb-12" dir={isRtl ? "rtl" : "ltr"}>
      {successMessage ? (
        <div role="status" data-testid="saved-message" className="fixed bottom-6 left-1/2 z-[60] flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-xl print:hidden">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{successMessage}</span>
          <button type="button" onClick={() => setSuccessMessage("")} aria-label={tt("close", "Close")} className="ms-2 grid h-7 w-7 place-items-center rounded-lg hover:bg-emerald-800"><X className="h-4 w-4" /></button>
        </div>
      ) : null}

      {stageHandoverPrompt && !handoffModalOpen ? (
        <SimpleModal
          title={tt("stage_handover_title", "Step Saved — Next Handover Choice")}
          onClose={() => {
            setCurrentStep(stageHandoverPrompt.nextStepNum as any);
            setStep1SubStep(stageHandoverPrompt.nextSubStep);
            setStageHandoverPrompt(null);
          }}
          className="w-[95vw] max-w-md rounded-3xl font-sans shadow-2xl"
        >
          <div dir={isRtl ? "rtl" : "ltr"} className="space-y-4 p-5 text-xs text-slate-800 dark:text-slate-200">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{tt("step_saved_success", "{step} — Saved Successfully!").replace("{step}", stageHandoverPrompt.currentStepTitle)}</span>
              </div>
              <div className="mt-1 text-[11px] text-emerald-700/90 dark:text-emerald-400">
                {tt("order_progress_is_saved", "Order {orderNo} progress is saved.").replace("{orderNo}", stageHandoverPrompt.orderNo)}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {tt("next_stage_label", "Next Stage:")}
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowRight className="h-4 w-4 text-blue-600" />
                <span>{stageHandoverPrompt.nextStepTitle}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                {tt("continue_or_assign_question", "Will you complete the next step yourself, or assign / transfer it to another user?")}
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(stageHandoverPrompt.nextStepNum as any);
                  setStep1SubStep(stageHandoverPrompt.nextSubStep);
                  setStageHandoverPrompt(null);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 shadow-sm transition"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{tt("continue_myself", "Continue Myself")}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setJustCompletedOrder({
                    id: stageHandoverPrompt.orderId,
                    orderNo: stageHandoverPrompt.orderNo,
                    countryId: formData.loading_country_id || formData.receiving_country_id || null,
                    customerName: partySelections.supplier.customerName || formData.customer_name || null
                  });
                  setHandoffModalOpen(true);
                  setStageHandoverPrompt(null);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold px-4 py-2.5 transition dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{tt("assign_transfer_other_user", "Assign / Transfer to Another User")}</span>
              </button>
            </div>
          </div>
        </SimpleModal>
      ) : null}

      {justCompletedOrder && !handoffModalOpen ? (
        <SimpleModal
          title={tt("handover_choice_title", "Order Confirmed — What Next?")}
          onClose={() => { setJustCompletedOrder(null); resetForm(); }}
          className="w-[95vw] max-w-md rounded-3xl font-sans shadow-2xl"
        >
          <div dir={isRtl ? "rtl" : "ltr"} className="space-y-3 p-5 text-xs text-slate-800 dark:text-slate-200">
            <p className="text-slate-600 dark:text-slate-300">
              {tt("handover_choice_desc", "Order")} <span className="font-bold text-slate-900 dark:text-white">{justCompletedOrder.orderNo}</span> {tt("handover_choice_desc2", "is saved. Continue working on it yourself, or hand it off to another user for the next step.")}
            </p>
            <button type="button" onClick={printOrder} className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              <Printer className="h-4 w-4" />
              <span>{tt("print_or_pdf", "Print / PDF")}</span>
            </button>
            <Link
              href="/dashboard/clearing-agent/order-transfer"
              onClick={() => { setJustCompletedOrder(null); resetForm(); }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 transition shadow-sm"
            >
              <ArrowRightLeft className="h-4 w-4" />
              <span>{tt("nav_customer_order_transfer", "Customer Order Transfer")}</span>
            </Link>
            <button
              type="button"
              onClick={() => { setJustCompletedOrder(null); resetForm(); }}
              className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 transition"
            >
              {tt("continue_myself", "Continue Myself")}
            </button>
            <button
              type="button"
              onClick={() => setHandoffModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold px-4 py-2.5 transition dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
            >
              {tt("assign_another_user", "Assign to Another User")}
            </button>
          </div>
        </SimpleModal>
      ) : null}

      {handoffModalOpen && justCompletedOrder ? (
        <TaskHandoverModal
          open={handoffModalOpen}
          onClose={() => setHandoffModalOpen(false)}
          orderReference={justCompletedOrder.orderNo}
          sourceTable="clearing_customer_orders"
          sourceId={justCompletedOrder.id}
          targetUrl={`/dashboard/clearing-agent/customer-order?id=${justCompletedOrder.id}`}
          defaultTask={tt("handover_default_task", "Please continue this customer order to the next step.")}
          sourceCountryId={justCompletedOrder.countryId}
          domain="business"
          onSuccess={() => { setHandoffModalOpen(false); setJustCompletedOrder(null); resetForm(); }}
          lang={lang}
        />
      ) : null}

      {/* Complete Activity Timeline & Audit Trail Modal */}
      <CustomerOrderActivityTimelineModal
        isOpen={timelineModalOpen}
        orderId={timelineOrder?.id || null}
        orderNo={timelineOrder?.orderNo || null}
        onClose={() => {
          setTimelineModalOpen(false);
          setTimelineOrder(null);
        }}
        lang={lang}
      />

      {/* Return for Correction Modal */}
      {returnOrderInfo ? (
        <CustomerOrderReturnCorrectionModal
          isOpen={returnModalOpen}
          orderId={returnOrderInfo.id}
          orderNo={returnOrderInfo.orderNo}
          currentStage={returnOrderInfo.stage}
          onClose={() => {
            setReturnModalOpen(false);
            setReturnOrderInfo(null);
          }}
          onSuccess={async (reason) => {
            setSuccessMessage(`Order ${returnOrderInfo.orderNo} returned for correction: "${reason}".`);
            await fetchInitialData();
          }}
          lang={lang}
        />
      ) : null}

      {/* Dedicated Branch Assignment Popup for Loading / Receiving Customs */}
      <CustomerOrderBranchAssignmentModal
        isOpen={branchAssignmentModal.isOpen}
        type={branchAssignmentModal.type}
        branchId={branchAssignmentModal.branchId}
        branchName={branchAssignmentModal.branchName}
        orderNo={formData.order_no || formData.entry_serial || "Draft"}
        customerName={formData.customer_name || partySelections.supplier.customerName || ""}
        originText={`${formData.loading_country_name || "Origin"} • ${formData.loading_customs_port_border || formData.loading_place || ""}`}
        destinationText={`${formData.receiving_country_name || "Destination"} • ${formData.receiving_customs_port_border || formData.receiving_place || ""}`}
        transportMode={formData.transport_mode === "by_road" ? "By Road" : formData.transport_mode === "by_sea" ? "By Sea" : "By Air"}
        assignableUsers={assignableUsers}
        initialUserId={branchAssignmentModal.initialUserId}
        initialInstructions={branchAssignmentModal.initialInstructions}
        onClose={() => setBranchAssignmentModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleConfirmBranchAssignment}
        lang={lang}
      />

      {viewOrder ? (
        <CustomerOrderFullDetailsView
          order={viewOrder}
          countries={countries}
          accounts={accounts}
          customers={customers}
          companies={companies}
          countryBranches={countryBranches}
          cityBranches={cityBranches}
          onClose={() => setViewOrder(null)}
          onEdit={(ord) => {
            loadEditOrder(ord);
            setViewOrder(null);
          }}
          lang={lang}
        />
      ) : !isFormOpen ? (
        /* ========================================================================= */
        /* MODE 1: ENTERPRISE CUSTOMER ORDERS REGISTRY (MAIN SCREEN TABLE VIEW)      */
        /* ========================================================================= */
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Top Action Bar — Live Customer Order Report */}
          <DemoTopBar
            icon={<ShoppingCart />}
            title={tt("live_report_title", "Live Customer Order Report")}
            chips={[tt("super_admin_all_countries", "Super Admin • All countries and branches")]}
          >
                <Link
                  href="/dashboard"
                  className={demoGhostBtn}
                  title={tt("back_to_dashboard", "Back to Dashboard")}
                >
                  <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                  <span>{tt("back", "Back")}</span>
                </Link>
              {/* Right Controls: Search, Filters, Date-Range, Refresh, Export/Print, + New Order */}
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Search in this page dropdown / input */}
                <div className="relative min-w-[210px]">
                  <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tt("search_in_this_page", "Search in this page...")}
                    className="h-8 w-full rounded-[9px] border-0 bg-white ps-8 pe-7 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-white/60"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <ChevronDown className="absolute end-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                  )}
                </div>

                {/* Filters button with popover */}
                <div className="relative">
                  <CustomerOrderRegistryFiltersPopover
                    open={isRegistryFiltersOpen}
                    onClose={() => setIsRegistryFiltersOpen(false)}
                    lang={lang}
                    values={registryFilters}
                    onChange={(vals) => setRegistryFilters(vals)}
                    onReset={() =>
                      setRegistryFilters({
                        status: "all",
                        movementType: "all",
                        countryId: "all",
                        branchId: "all",
                        fromDate: "",
                        toDate: ""
                      })
                    }
                    countries={countries.map((c) => ({ id: c.id, name: c.name }))}
                    branches={countryBranches.map((b) => ({ id: b.id, name: b.name }))}
                  />
                  <button
                    type="button"
                    onClick={() => setIsRegistryFiltersOpen(!isRegistryFiltersOpen)}
                    className={demoWhiteBtn}
                  >
                    <Filter className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{tt("filters", "Filters")}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                </div>

                {/* Date range selector pill */}
                <button
                  type="button"
                  onClick={() => setIsRegistryFiltersOpen(true)}
                  className={demoWhiteBtn}
                >
                  <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>
                    {registryFilters.fromDate && registryFilters.toDate
                      ? `${registryFilters.fromDate} - ${registryFilters.toDate}`
                      : tt("all_dates", "All dates")}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>

                {/* Refresh */}
                <button
                  type="button"
                  onClick={fetchInitialData}
                  className={demoGhostBtn}
                  title={refreshLabel}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>

                {/* Export / Print Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMoreActionsOpen(!isMoreActionsOpen)}
                    className={demoWhiteBtn}
                  >
                    <FileText className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                    <span>{tt("export_print", "Export / Print")}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                  {isMoreActionsOpen && (
                    <div className="absolute right-0 top-full mt-1.5 z-50 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          handleExportCsv();
                          setIsMoreActionsOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5 text-blue-600" />
                        <span>{tt("export_csv", "Export to CSV")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          printScreen();
                          setIsMoreActionsOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Printer className="h-3.5 w-3.5 text-amber-600" />
                        <span>{tt("print_report", "Print Report")}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* (A "Final Design View" developer shortcut used to sit here: with no orders it opened the details screen with a hard-coded
                    fake order; with orders it only duplicated clicking a row. Removed.) */}

                {/* + New Order Primary Button */}
                <button
                  type="button"
                  onClick={handleStartNewOrder}
                  className={demoNewBtn}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{tt("new_order", "+ New Order")}</span>
                </button>
              </div>
          </DemoTopBar>

          {/* Error Banner when initial loading or refresh fails */}
          {loadError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/90 dark:border-rose-900/60 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span className="font-semibold">{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchInitialData()}
                className="px-3 py-1 bg-rose-600 text-white rounded-xl font-bold hover:bg-rose-700 transition cursor-pointer shrink-0 ml-3"
              >
                {tt("retry", "Retry")}
              </button>
            </div>
          )}

          {/* 3 flat cards (owner-approved design) — same counts as before */}
          {(() => {
            const total = scopedOrders.length;
            const active = orderCounts.confirmed + orderCounts.inTransit;
            const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : "0%");
            const DOT: Record<string, string> = { "bg-blue-600": "#2563eb", "bg-emerald-500": "#10b981", "bg-amber-500": "#f59e0b", "bg-slate-500": "#64748b" };
            const cell = (dot: string, label: string, value: number, sub?: string, onClick?: () => void, on?: boolean) => (
              <DemoTile color={DOT[dot] ?? "#334155"} label={label} value={<span dir="ltr">{value}</span>} note={sub} onClick={onClick} on={on} />
            );
            return (
              <DemoCards className="" ><div className="contents" data-testid="co-3-cards">
                <KitCard color={DEMO_CARD_COLORS[0]} icon={<ShoppingCart />} title={tt("card_order_summary", "Order Summary")} sub={tt("all_countries_and_branches", "All countries and branches")}>
                  <DemoBigFigure value={<span dir="ltr">{total}</span>} badge={tt("all_orders_in_system", "All orders in system")} />
                  <div className="mb-3 flex h-2 overflow-hidden rounded-[9px] bg-slate-100 dark:bg-slate-800">
                    <span className="h-full bg-amber-500" style={{ width: total ? `${(orderCounts.draft / total) * 100}%` : "0%" }} />
                    <span className="h-full bg-blue-600" style={{ width: total ? `${(active / total) * 100}%` : "0%" }} />
                    <span className="h-full bg-emerald-500" style={{ width: total ? `${(orderCounts.cleared / total) * 100}%` : "0%" }} />
                  </div>
                  <DemoTileRow cols={2}>
                    {cell("bg-blue-600", tt("currently_active", "Currently active"), active)}
                    {cell("bg-emerald-500", tt("delivered_and_invoiced", "Delivered & invoiced"), orderCounts.cleared)}
                  </DemoTileRow>
                </KitCard>

                <KitCard color={DEMO_CARD_COLORS[1]} icon={<Boxes />} title={tt("co2_status_transport", "Order Status & Transport")} sub={tt("co2_click_filter", "Click to filter the registry")}>
                  <DemoTileRow cols={3}>
                    {cell("bg-amber-500", tt("pending_approval", "Pending Approval"), orderCounts.draft, pct(orderCounts.draft), () => setStatusFilter(statusFilter === "draft" ? "all" : "draft"), statusFilter === "draft")}
                    {cell("bg-blue-600", tt("in_transit", "In Transit"), orderCounts.inTransit, pct(orderCounts.inTransit), () => setStatusFilter(statusFilter === "in_transit" ? "all" : "in_transit"), statusFilter === "in_transit")}
                    {cell("bg-emerald-500", tt("completed", "Completed"), orderCounts.cleared, pct(orderCounts.cleared), () => setStatusFilter(statusFilter === "completed" ? "all" : "completed"), statusFilter === "completed")}
                  </DemoTileRow>
                  <p className="pb-1.5 pt-2.5 text-[10px] font-extrabold uppercase tracking-[0.06em] text-slate-500">{tt("card_transport_modes", "Transport Modes")}</p>
                  <DemoTileRow cols={4}>
                    {cell("bg-slate-500", tt("tm_road", "Road"), transportModeCounts.road)}
                    {cell("bg-slate-500", tt("tm_sea", "Sea"), transportModeCounts.sea)}
                    {cell("bg-slate-500", tt("tm_air", "Air"), transportModeCounts.air)}
                    {cell("bg-slate-500", tt("tm_train", "Train"), transportModeCounts.train)}
                  </DemoTileRow>
                </KitCard>

                <KitCard color={DEMO_CARD_COLORS[2]} icon={<Globe2 />} title={tt("card_countries", "Countries")} sub={tt("co2_country_sub", "Orders per country — click to filter")}>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
                    {countryReportCounts.map((c) => {
                      const match = countries.find((x) => (c.id === "pk" ? /pakistan/i : /emirates|uae/i).test(x.name || ""));
                      const on = !!match && registryFilters.countryId === match.id;
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => match && setRegistryFilters((prev) => ({ ...prev, countryId: on ? "all" : match.id }))}
                            className={`flex w-full items-center gap-2 py-2 text-start text-xs ${on ? "bg-violet-50 dark:bg-violet-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}
                          >
                            <span className="text-base leading-none">{c.flag}</span>
                            <b className="min-w-0 flex-1 break-words text-slate-900 dark:text-slate-100">{c.name}</b>
                            <span className="rounded-full bg-violet-50 px-2 text-[10.5px] font-bold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" dir="ltr">{c.count}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </KitCard>
              </div></DemoCards>
            );
          })()}

          {/* Secondary Filter Row & Status Tabs — Reference 01 Style */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Country & Branch Dropdowns */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <select
                  value={registryFilters.countryId}
                  onChange={(e) => setRegistryFilters((prev) => ({ ...prev, countryId: e.target.value }))}
                  className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs font-bold text-slate-700 shadow-2xs outline-none transition focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">{tt("all_countries", "Country: All Countries")}</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Globe2 className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-600 pointer-events-none" />
              </div>

              <div className="relative">
                <select
                  value={registryFilters.branchId}
                  onChange={(e) => setRegistryFilters((prev) => ({ ...prev, branchId: e.target.value }))}
                  className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs font-bold text-slate-700 shadow-2xs outline-none transition focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">{tt("all_branches", "Branch: All Branches")}</option>
                  {countryBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                  {cityBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <Building2 className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-600 pointer-events-none" />
              </div>
            </div>

            {/* Status Tabs: All Orders, Pending, In Transit, Completed */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  statusFilter === "all"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>{tt("all_orders", "All Orders")}</span>
                <span className={`text-[11px] font-mono ${statusFilter === "all" ? "text-blue-100" : "text-slate-400"}`}>
                  ({scopedOrders.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter("draft")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  statusFilter === "draft"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>{tt("pending", "Pending")}</span>
                <span className={`text-[11px] font-mono ${statusFilter === "draft" ? "text-blue-100" : "text-slate-400"}`}>
                  ({orderCounts.draft})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter("in_transit")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  statusFilter === "in_transit"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                }`}
              >
                <span>{tt("in_transit", "In Transit")}</span>
                <span className={`text-[11px] font-mono ${statusFilter === "in_transit" ? "text-blue-100" : "text-blue-500"}`}>
                  ({orderCounts.inTransit})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter("completed")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  statusFilter === "completed"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                }`}
              >
                <span>{tt("completed", "Completed")}</span>
                <span className={`text-[11px] font-mono ${statusFilter === "completed" ? "text-blue-100" : "text-emerald-500"}`}>
                  ({orderCounts.cleared})
                </span>
              </button>
            </div>
          </div>

          {/* Full Enterprise Customer Orders Registry Table — Compact Local Purchase Style */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-4 py-3 dark:border-slate-800 dark:from-slate-850 dark:to-slate-900">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                <FileText className="h-4 w-4 text-blue-600" />
                <span>{tt("registry_table_title", "Customer Shipping Orders Registry")}</span>
              </div>
              <div className="flex items-center gap-2">
              <JournalPrintButton
                title={tt("registry_table_title", "Customer Shipping Orders Registry")}
                columns={[
                  { key: "order_no", label: tt("th_order_no", "Order No"), align: "center" },
                  { key: "created_at", label: tt("th_date", "Date"), align: "center", format: "date" },
                  { key: "customer_name", label: tt("th_party", "Customer / Account") },
                  { key: "exporter_name", label: tt("th_shipper", "Shipper / Exporter") },
                  { key: (r) => String((r as any).buyer_name || (r as any).importer_name || ""), label: tt("th_buyer", "Buyer / Importer") },
                  { key: "goods_name", label: tt("th_goods", "Goods & Qty") },
                  { key: (r) => (r as any).goods_quantity ? `${(r as any).goods_quantity} ${(r as any).goods_unit || ""}`.trim() : "", label: pl("Quantity"), align: "right" },
                  { key: (r) => String((r as any).route_name || [(r as any).loading_country_name, (r as any).receiving_country_name].filter(Boolean).join(" -> ")), label: tt("th_route", "Route / Ports") },
                  { key: (r) => `${(r as any).movement_type ? movementTypeLabel(lang, (r as any).movement_type) : ""} ${(r as any).transport_mode ? transportModeLabel(lang, (r as any).transport_mode) : ""}`.trim(), label: tt("th_movement", "Mode & Movement") },
                  { key: (r) => tt(getOrderProgress(r as any).labelKey, String((r as any).status ?? "")), label: tt("th_step_status", "Status"), align: "center" },
                  { key: "branch_name", label: tt("th_branch", "Branch / Agent") },
                ]}
                rows={visibleOrders as unknown as Record<string, unknown>[]}
                filters={[
                  ...(statusFilter !== "all" ? [{ label: tt("th_step_status", "Status"), value: statusFilter }] : []),
                  ...(modeFilter !== "all" ? [{ label: pl("Mode"), value: modeFilter }] : []),
                  ...(movementFilter !== "all" ? [{ label: tt("th_movement", "Mode & Movement"), value: movementFilter }] : []),
                  ...((searchQuery || filterState.query) ? [{ label: pl("Search"), value: String(searchQuery || filterState.query) }] : []),
                ]}
                orientation="landscape"
              />
              <span className="text-[11px] font-mono font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 px-2.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-800 whitespace-nowrap">
                {visibleOrders.length} / {orders.length} {tt("visible", "visible")}
              </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-850 text-[11px] font-black uppercase tracking-wider sticky top-0">
                  <tr>
                    <Th className="px-3.5 py-3">#</Th>
                    <Th className="px-3.5 py-3">{tt("th_order_no_date", "Order No / Date")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_customer_account", "Customer / Account")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_country_branch", "Country / Branch")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_mode_movement", "Mode / Movement")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_goods", "Goods")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_route", "Route")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_stage_status", "Stage / Status")}</Th>
                    <Th className="px-3.5 py-3">{tt("th_next_action", "Next Action")}</Th>
                    <Th className="px-3.5 py-3 text-right">{tt("th_actions", "Actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleOrders.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                        <div className="mx-auto max-w-sm space-y-3">
                          <Route className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                            {tt("no_orders_found", "No customer orders found.")}
                          </p>
                          <p className="text-xs text-slate-400">
                            {tt("no_orders_desc", "Click '+ New Order' above to create a new customer shipping order.")}
                          </p>
                          <button
                            type="button"
                            onClick={handleStartNewOrder}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{tt("new", "New Order")}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedOrders.map((order, index) => {
                      const isSelected = editingOrderId === order.id;
                      const dateFormatted = order.created_at
                        ? new Date(order.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                        : "—";
                      const linkedCust = customers.find((c) => c.id === order.customer_id || c.name === order.customer_name);
                      const linkedAcc = accounts.find((a) =>
                        a.id === order.account_id ||
                        (linkedCust && (a.id === (linkedCust as any).account_id || a.id === (linkedCust as any).accountId))
                      );

                      const cName = (
                        order.loading_country_name ||
                        order.receiving_country_name ||
                        (order as any).country_name ||
                        ""
                      ).toLowerCase();
                      const cFlag = (cName.includes("emirates") || cName.includes("uae") || order.country_id === "ae")
                        ? { flag: "🇦🇪", name: tt("country_uae", "UAE") }
                        : (cName.includes("afghan") || order.country_id === "af")
                        ? { flag: "🇦🇫", name: tt("country_afghanistan", "Afghanistan") }
                        : (cName.includes("china") || order.country_id === "cn")
                        ? { flag: "🇨🇳", name: tt("country_china", "China") }
                        : (cName.includes("iran") || order.country_id === "ir")
                        ? { flag: "🇮🇷", name: tt("country_iran", "Iran") }
                        : { flag: "🇵🇰", name: tt("country_pakistan", "Pakistan") };

                      const m = (order.transport_mode || "road").toLowerCase();
                      const modeInfo = m.includes("sea")
                        ? { icon: Ship, label: tt("mode_sea", "Sea") }
                        : m.includes("air")
                        ? { icon: Plane, label: tt("mode_air", "Air") }
                        : (m.includes("train") || m.includes("rail"))
                        ? { icon: Train, label: tt("mode_train", "Train") }
                        : { icon: Truck, label: tt("mode_road", "Road") };
                      const ModeIcon = modeInfo.icon;

                      const movementLabel = (() => {
                        if (order.movement_type) {
                          const mt = order.movement_type.toLowerCase();
                          if (mt.includes("import")) return tt("movement_import", "Import");
                          if (mt.includes("export")) return tt("movement_export", "Export");
                          if (mt.includes("transit")) return tt("movement_transit", "Transit");
                          if (mt.includes("local")) return tt("movement_local", "Local");
                          if (mt.includes("inter")) return tt("movement_international", "International");
                          if (mt.includes("region")) return tt("movement_regional", "Regional");
                        }
                        return tt("movement_local", "Local");
                      })();

                      const goodsWeightDisplay = order.goods_gross_weight && Number(order.goods_gross_weight) > 0
                        ? `${Number(order.goods_gross_weight) >= 1000 ? roundKg(Number(order.goods_gross_weight) / 1000) + " MT" : order.goods_gross_weight + " kg"}`
                        : order.goods_quantity
                        ? `${order.goods_quantity} ${order.goods_unit || "MT"}`
                        : "—";

                      const routeDisplay = formatOrderCompleteRoute(order);

                      const s = (order.status || "pending_approval").toLowerCase();
                      const isCompleted = s === "completed" || order.current_stage === "goods_completed";
                      const isInTransit = s === "in_transit" || s === "approved";

                      return (
                        <tr
                          key={order.id}
                          className={`hover:bg-slate-50/80 transition dark:hover:bg-slate-800/50 ${
                            isSelected ? "bg-blue-50/60 dark:bg-blue-950/30 font-semibold" : ""
                          }`}
                        >
                          {/* 1: # */}
                          <td className="px-4 py-3.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                            {(currentPage - 1) * pageSize + index + 1}
                          </td>

                          {/* 2: Order No / Date */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setViewOrder(order)}
                              className="font-bold text-xs text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition text-left cursor-pointer"
                              title={tt("view_full_order", "View Full Order")}
                            >
                              {order.order_no || `CO-${String(order.id).slice(0, 6)}`}
                            </button>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                              {dateFormatted}
                            </div>
                          </td>

                          {/* 3: Customer / Account */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-bold text-xs text-slate-900 dark:text-slate-100">
                              {order.customer_name || linkedCust?.name || "—"}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                              {linkedAcc?.account_number || (linkedAcc as any)?.code || (order as any).account_no || "—"}
                            </div>
                          </td>

                          {/* 4: Country / Branch */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 dark:text-slate-100">
                              <span className="text-base leading-none">{cFlag.flag}</span>
                              <span>{cFlag.name}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {order.branch_name || userContext.context?.branchName || "—"}
                            </div>
                          </td>

                          {/* 5: Mode / Movement */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 dark:text-slate-100">
                              <ModeIcon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>{modeInfo.label}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize mt-0.5">
                              {movementLabel}
                            </div>
                          </td>

                          {/* 6: Goods */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-bold text-xs text-slate-900 dark:text-slate-100">
                              {order.goods_name || "—"}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {goodsWeightDisplay}
                            </div>
                          </td>

                          {/* 7: Route */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-300">
                            {routeDisplay}
                          </td>

                          {/* 8: Stage / Status */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {isCompleted ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                <span>{tt("status_completed", "Completed")}</span>
                              </span>
                            ) : isInTransit ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-200/80 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-300">
                                <Truck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                <span>{tt("status_in_transit", "In Transit")}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 border border-amber-200/80 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-300">
                                <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                <span>{tt("status_pending_approval", "Pending Approval")}</span>
                              </span>
                            )}
                          </td>

                          {/* 9: Next Action */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {isCompleted ? (
                              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-medium">
                                <CheckCircle2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <span>{tt("closed", "Closed")}</span>
                              </div>
                            ) : isInTransit ? (
                              <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
                                {index % 2 === 0 ? (
                                  <>
                                    <Boxes className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                    <span>{tt("confirm_loading", "Confirm loading")}</span>
                                  </>
                                ) : (
                                  <>
                                    <Truck className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                    <span>{tt("check_arrival", "Check arrival")}</span>
                                  </>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
                                <FileText className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span>{tt("review_documents", "Review documents")}</span>
                              </div>
                            )}
                          </td>

                          {/* 10: Actions */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (activeActionMenuId === order.id) {
                                  setActiveActionMenuId(null);
                                  setActionMenuAnchor(null);
                                } else {
                                  setActiveActionMenuId(order.id);
                                  setActionMenuAnchor({
                                    id: order.id,
                                    top: rect.top,
                                    bottom: rect.bottom,
                                    right: rect.right
                                  });
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition"
                              title={tt("th_actions", "Actions")}
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary & Pagination Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{visibleOrders.length} {tt("visible_orders_stat", "visible orders")}</span>
                <span className="mx-2">•</span>
                <span>{roundKg(visibleOrders.reduce((sum, o) => sum + (Number(o.goods_gross_weight) || 0), 0) / 1000).toLocaleString()} MT {tt("cargo_stat", "cargo")}</span>
              </div>
              <div className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-40 disabled:cursor-not-allowed"
                  title={tt("prev_page", "Previous page")}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                  .reduce<(number | string)[]>((acc, p, idx, arr) => {
                    if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) {
                      acc.push("…");
                    }
                    acc.push(p);
                    return acc;
                  }, [])
                  .map((item, idx) =>
                    typeof item === "string" ? (
                      <span key={`ellipsis-${idx}`} className="px-1 text-slate-400">…</span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCurrentPage(item)}
                        className={`flex h-7 w-7 items-center justify-center rounded-md font-bold transition ${
                          currentPage === item
                            ? "bg-blue-600 text-white shadow-xs"
                            : "border border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-40 disabled:cursor-not-allowed"
                  title={tt("next_page", "Next page")}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Fixed Floating Action Dropup Menu for Table Rows */}
          {activeActionMenuId && actionMenuAnchor && (() => {
            const targetOrder = orders.find((o) => o.id === activeActionMenuId);
            if (!targetOrder) return null;
            const isDropup = actionMenuAnchor.top > (typeof window !== "undefined" ? window.innerHeight - 260 : 500);
            return (
              <div
                className="fixed z-[99999] w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 text-xs font-medium divide-y divide-slate-100 dark:divide-slate-800 animate-in fade-in zoom-in-95 duration-100"
                style={{
                  top: isDropup ? undefined : actionMenuAnchor.bottom + 4,
                  bottom: isDropup ? (typeof window !== "undefined" ? window.innerHeight - actionMenuAnchor.top + 4 : 200) : undefined,
                  right: typeof window !== "undefined" ? Math.max(16, window.innerWidth - actionMenuAnchor.right) : 16
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Reference Design Actions: View Full Order, View Report, Print, Download PDF */}
                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setViewOrder(targetOrder);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 transition"
                  >
                    <Eye className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="font-medium">{tt("view_full_order", "View Full Order")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handlePrintOrder(targetOrder);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 transition"
                  >
                    <BarChart3 className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="font-medium">{tt("view_report", "View Report")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handlePrintOrder(targetOrder);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 transition"
                  >
                    <Printer className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="font-medium">{tt("print", "Print")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handlePrintOrder(targetOrder);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 transition"
                  >
                    <FileDown className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="font-medium">{tt("download_pdf", "Download PDF")}</span>
                  </button>
                </div>

                {/* Secondary existing functional actions */}
                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      loadEditOrder(targetOrder);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                  >
                    <Pencil className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <span>{tt("edit_resume_step", "Edit / Resume Wizard")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimelineOrder({ id: targetOrder.id, orderNo: targetOrder.order_no || `CL-${targetOrder.id.slice(0, 6)}` });
                      setTimelineModalOpen(true);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                  >
                    <Activity className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <span>{tt("view_activity_timeline", "Activity Timeline & Audit")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnOrderInfo({
                        id: targetOrder.id,
                        orderNo: targetOrder.order_no || `CL-${targetOrder.id.slice(0, 6)}`,
                        stage: targetOrder.current_stage === "goods_entry_required" ? "1C" : "1B"
                      });
                      setReturnModalOpen(true);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                    <span>{tt("return_for_correction_btn", "Return for Correction")}</span>
                  </button>
                </div>

                {(targetOrder.status === "booking_confirmed" || targetOrder.status === "pending_approval") ? (
                  <div className="py-1">
                    {targetOrder.status === "booking_confirmed" ? (
                      <button
                        type="button"
                        onClick={() => {
                          void handleOrderApprovalAction(targetOrder.id, "submit");
                          setActiveActionMenuId(null);
                        }}
                        disabled={approvalActionOrderId === targetOrder.id}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        <span>{tt("submit_for_approval", "Submit for Approval")}</span>
                      </button>
                    ) : null}
                    {targetOrder.status === "pending_approval" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void handleOrderApprovalAction(targetOrder.id, "approve");
                            setActiveActionMenuId(null);
                          }}
                          disabled={approvalActionOrderId === targetOrder.id}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span>{tt("approve_order", "Approve Order")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void handleOrderApprovalAction(targetOrder.id, "reject");
                            setActiveActionMenuId(null);
                          }}
                          disabled={approvalActionOrderId === targetOrder.id}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <X className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                          <span>{tt("reject_order", "Reject Order")}</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      void handleDeleteOrder(targetOrder.id);
                      setActiveActionMenuId(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{tt("delete_order", "Delete Order")}</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* 4 Canonical Order Serials Modal requested by User */}
          {selectedOrderForSerials ? (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150">
              <div className="relative max-h-[90vh] w-full overflow-y-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                {/* Header */}
                <div className="flex items-start justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100 dark:bg-blue-950/60 dark:border-blue-900 dark:text-blue-400">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                        {tt("canonical_serials_modal_title", "4 Canonical Order Reference Numbers")}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tt("canonical_serials_modal_desc", "Multi-tier organizational identifiers & ledger links for this order")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderForSerials(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {(() => {
                  const order = selectedOrderForSerials;
                  const serials = getCanonicalOrderSerials(
                    order,
                    order.country_name || countries.find((c) => c.id === order.country_id)?.name,
                    order.branch_name || cityBranches.find((b) => b.id === order.city_branch_id)?.name
                  );
                  const linkedCust = customers.find((c) => c.id === order.customer_id || c.name === order.customer_name);
                  const linkedAcc = accounts.find((a) =>
                    a.id === order.account_id ||
                    (linkedCust && (a.id === (linkedCust as any).account_id || a.id === (linkedCust as any).accountId))
                  );

                  const handleCopy = (text: string, key: string) => {
                    if (typeof navigator !== "undefined" && navigator.clipboard) {
                      navigator.clipboard.writeText(text);
                      setCopiedSerialKey(key);
                      setTimeout(() => setCopiedSerialKey(null), 2000);
                    }
                  };

                  const serialCards = [
                    {
                      key: "super_admin",
                      title: tt("serial_super_admin_title", "1. Super Admin Order Serial"),
                      subtitle: tt("serial_super_admin_sub", "Global Multi-Branch Unique Identifier"),
                      val: serials.superAdminSerial,
                      badge: "Global Enterprise",
                      badgeClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300",
                      icon: ShieldCheck
                    },
                    {
                      key: "country_admin",
                      title: tt("serial_country_admin_title", "2. Country Admin Order Serial"),
                      subtitle: tt("serial_country_admin_sub", "Country Operations Ref (AE / PK / AF / etc.)"),
                      val: serials.countrySerial,
                      badge: "Country HQ",
                      badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300",
                      icon: Globe2
                    },
                    {
                      key: "branch_admin",
                      title: tt("serial_branch_admin_title", "3. Branch Admin Order Serial"),
                      subtitle: tt("serial_branch_admin_sub", "City Branch Operational Serial (DXB / KHI / etc.)"),
                      val: serials.branchSerial,
                      badge: "City Branch",
                      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300",
                      icon: Building2
                    },
                    {
                      key: "entry_serial",
                      title: tt("serial_entry_title", "4. System Entry / Voucher Number"),
                      subtitle: tt("serial_entry_sub", "Primary Registry Key & Workflow Ref"),
                      val: serials.entrySerial,
                      badge: "System Entry",
                      badgeClass: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
                      icon: Hash
                    }
                  ];

                  return (
                    <div className="space-y-4 pt-3.5">
                      {/* The 4 Serials List */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {serialCards.map((sc) => {
                          const Icon = sc.icon;
                          const isCopied = copiedSerialKey === sc.key;
                          return (
                            <div
                              key={sc.key}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/50 flex flex-col justify-between space-y-2 hover:border-blue-300 dark:hover:border-blue-700 transition"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                                  <Icon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                                  <span>{sc.title}</span>
                                </div>
                                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${sc.badgeClass}`}>
                                  {sc.badge}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 font-mono text-xs font-black text-slate-900 dark:text-slate-100">
                                <span className="whitespace-normal break-words">{sc.val}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(sc.val, sc.key)}
                                  className="shrink-0 p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 transition"
                                  title={tt("copy_to_clipboard", "Copy to clipboard")}
                                >
                                  {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                                </button>
                              </div>

                              <p className="text-[11px] text-slate-400 whitespace-normal break-words">{sc.subtitle}</p>
                            </div>
                          );
                        })}
                      </div>

                      {/* Quick Order & Customer Summary Box */}
                      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                          {tt("order_quick_details", "Customer & Order Summary")}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_customer", "Customer")}</span>
                            <span className="font-bold text-slate-900 dark:text-white whitespace-normal break-words block">
                              {order.customer_name || linkedCust?.name || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_account", "Linked Account")}</span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400 whitespace-normal break-words block">
                              {linkedAcc ? `#${linkedAcc.account_number || (linkedAcc as any).code} - ${linkedAcc.name}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_stage", "Current Stage")}</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-normal break-words block">
                              {order.current_stage || order.status || "Pending"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_weight", "Cargo & Weight")}</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-normal break-words block">
                              {order.goods_name || "Goods"} • {order.goods_gross_weight ? `${order.goods_gross_weight} kg` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_corridor", "Route / Corridor")}</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-normal break-words block">
                              {order.loading_country_name || "Origin"} &rarr; {order.receiving_country_name || "Destination"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">{tt("label_created_at", "Booking Date")}</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-normal break-words block">
                              {order.created_at ? new Date(order.created_at).toLocaleDateString() : "—"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Modal Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <div className="flex items-center gap-2">
                          <a
                            href={`/dashboard/clearing-agent/customer-order/${order.id}/workflow`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 transition shadow-xs"
                          >
                            <span>{tt("open_order_workflow", "Open Order Workflow & Pipeline")}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </a>

                          <a
                            href={`/dashboard/clearing-agent/order-transfer?orderId=${order.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300 transition"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span>{tt("order_transfer", "Transfer & Route Expenses")}</span>
                          </a>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedOrderForSerials(null)}
                          className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {tt("close", "Close")}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        /* ========================================================================= */
        /* MODE 2: 4-STEP WIZARD VIEW (NEW / EDIT ORDER & LIVE CUSTOMER REPORT)      */
        /* ========================================================================= */
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Unified Compact Top Header & Stepper Bar — Local Purchase Aesthetic */}
          <div ref={orderTopRef} className="scroll-mt-4 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2.5 xl:flex-row xl:flex-wrap xl:items-center xl:justify-between">
              {/* Left: Back + Breadcrumbs + Title */}
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setActiveActionMenuId(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 transition"
                >
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                  <span>{tt("back", "Back")}</span>
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <button
                      type="button"
                      onClick={() => {
                        setIsFormOpen(false);
                        setActiveActionMenuId(null);
                      }}
                      className="hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {tt("breadcrumb_dashboard", "Dashboard")}
                    </button>
                    <span>&gt;</span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFormOpen(false);
                        setActiveActionMenuId(null);
                      }}
                      className="hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {tt("breadcrumb_orders", "Customer Order")}
                    </button>
                    <span>&gt;</span>
                    <span className="text-slate-700 dark:text-slate-300 font-bold whitespace-normal break-words">
                      {editingOrderId ? tt("edit_customer_order", "Edit Customer Order") : tt("new_customer_order", "New Customer Order")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white whitespace-normal break-words">
                      {editingOrderId ? `${tt("edit_order_heading", "Edit Customer Order")} • ${formData.order_no || formData.customer_name}` : tt("new_order_heading", "New Customer Order")}
                    </h1>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 shrink-0 whitespace-nowrap">
                      {tt("order_voucher", "ORDER VOUCHER")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Center: the step being worked on, the others as small numbers */}
              <div className="w-full xl:w-[400px]">
                <CustomerOrderStepStrip steps={orderSteps} active={activeOrderStep} labels={{ previous: tt("strip_prev", "Previous step"), next: tt("strip_next", "Next step"), locked: tt("step_access_restricted", "Section access restricted by permission policy") }} />
              </div>

              {/* Right: Actions, Save Draft, + New Order */}
              <div className="flex flex-wrap items-center gap-2 justify-end shrink-0">
                {/* Live Report Toggle Button */}
                <button
                  type="button"
                  onClick={() => setShowLiveReport((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition shadow-2xs ${
                    showLiveReport
                      ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                  title={showLiveReport ? tt("hide_live_report_title", "Hide Live Report panel to maximize form width") : tt("show_live_report_title", "Show Live Report side panel")}
                >
                  <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{showLiveReport ? tt("hide_live_report", "Live Report: ON") : tt("show_live_report", "Live Report: OFF")}</span>
                </button>

                {/* More Actions Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMoreActionsOpen(!isMoreActionsOpen);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition shadow-2xs"
                  >
                    <span>{tt("more_actions", "More Actions")}</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {isMoreActionsOpen && (
                    <div
                      className="absolute right-0 top-full mt-1.5 z-50 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 text-xs font-medium"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreActionsOpen(false);
                          resetForm();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>{tt("reset_form", "Reset Form")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreActionsOpen(false);
                          setIsFormOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>{tt("close_form", "Close Form")}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* View Customer Bill */}
                {(editingOrderId || (formData as any).id) ? (
                  <Link
                    href={`/dashboard/clearing-agent/customer-bill?orderId=${editingOrderId || (formData as any).id || ""}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 transition shadow-2xs"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>{t(lang, "cbill.view_customer_bill", "View Bill")}</span>
                  </Link>
                ) : null}

                {/* Save Draft */}
                <button
                  type="button"
                  onClick={() => void handleSaveProgress(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300 transition shadow-2xs"
                >
                  {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{t(lang, "comv.save_draft", "Save Draft")}</span>
                </button>

                {/* + New Order */}
                <button
                  type="button"
                  onClick={handleStartNewOrder}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs shadow-blue-600/25 transition hover:bg-blue-700 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{tt("new", "New Order")}</span>
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setActiveActionMenuId(null);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-rose-200/80 bg-rose-50/70 text-rose-600 shadow-2xs hover:border-rose-300 hover:bg-rose-100 hover:text-rose-700 transition"
                  title={tt("close", "Close")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Main Content Area: If Step 4, render CustomerOrderReviewSubmitView matching Reference 02 */}
          <CustomerOrderMyTask lang={lang} form={formData} orderId={editingOrderId} userId={userContext.context?.userId ?? undefined} openKey={searchParams?.get("work")} onBills={keepBills}
            onCompleted={async (key) => {
              const office_tasks = { ...formData.office_tasks, [key]: { ...formData.office_tasks[key], status: "completed" as const } };
              setFormData((c) => ({ ...c, office_tasks }));
              setSuccessMessage(tt("task_completed_msg", "Your work is completed."));
            }} />
          {currentStep === 4 ? (
            <div dir={isRtl ? "rtl" : "ltr"} className="w-full">
              <CustomerOrderReviewSubmitView
                lang={lang}
                form={formData}
                orderId={editingOrderId}
                customer={selectedCustomerInfo}
                account={selectedAccountInfo}
                userName={userContext.context?.userName ?? undefined}
                problems={getCompletionProblems()}
                saving={saving}
                onGoTo={goToOrderStep}
                onPrint={printOrder}
                onBills={keepBills}
                onEditGoods={handleEditGoodsRow}
                onSaveDraft={() => void handleSaveProgress(false)}
                onSubmit={() => { if (!getCompletionProblems().length) void handleSaveProgress(true); }}
                onRemoveGoods={(idx) => {
                  setFormData((current) => {
                    const filtered = (current.goods_items || []).filter((_, i) => i !== idx);
                    const items = filtered.length > 0 ? filtered : [defaultGoodsItem()];
                    const first = items[0];
                    const totalQty = items.reduce((sum, g) => sum + (Number(g.quantity) || 0), 0);
                    const totalKg = items.reduce((sum, g) => sum + (Number(g.totalKg) || 0), 0);
                    return {
                      ...current,
                      goods_items: items,
                      goods_id: first?.goodsId || "",
                      goods_name: items.map((g) => g.goodsName).filter(Boolean).join(", "),
                      goods_unit: first?.unit || "Bags",
                      goods_quantity: String(totalQty),
                      goods_gross_weight: String(totalKg),
                      goods_net_weight: String(totalKg)
                    };
                  });
                }}
              />
            </div>
          ) : (
            <div className={`grid grid-cols-1 gap-5 ${showLiveReport ? "lg:grid-cols-12 xl:grid-cols-12 2xl:grid-cols-12" : "max-w-5xl mx-auto"} items-start`} dir="ltr">
              {/* PRIMARY COLUMN: The Form Workspace (Entry packet - compact) */}
              <div dir={isRtl ? "rtl" : "ltr"} className={`space-y-4 min-w-0 ${showLiveReport ? "lg:col-span-5 xl:col-span-5 2xl:col-span-5" : "w-full"}`}>
                <div className="rounded-xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  {(currentStep === 1 || currentStep === 2 || currentStep === 3) && (
                    <Step1BookingCustomer
                      lang={lang}
                      tt={tt}
                      userContext={userContext}
                      formData={formData}
                      setFormData={setFormData}
                      step1SubStep={step1SubStep}
                      setStep1SubStep={setStep1SubStep}
                      accounts={accounts}
                      customers={customers}
                      customerOptions={customerOptions}
                      countries={countries}
                      e1SubSection={e1SubSection}
                      setE1SubSection={setE1SubSection}
                      onCountryAdded={(c) => setCountries((list) => (list.some((x) => x.id === c.id) ? list : [...list, c as CountryRow].sort((a, b) => a.name.localeCompare(b.name))))}
                      ports={ports}
                      loadingCities={loadingCities}
                      receivingCities={receivingCities}
                      partySelections={partySelections}
                      companies={companies}
                      companyOptions={companyOptions}
                      orders={orders}
                      loading={loading}
                      handlePartyChange={handlePartyChange}
                      handleLoadingCountryChange={handleLoadingCountryChange}
                      handleReceivingCountryChange={handleReceivingCountryChange}
                      handleLoadingPortChange={handleLoadingPortChange}
                      handleDestinationPortChange={handleDestinationPortChange}
                      trucksList={trucksList}
                      onTruckKept={(trk) => setTrucksList((list) => [trk, ...list.filter((x) => x.id !== trk.id)])}
                      warehousesList={warehousesList}
                      goodsMasterList={goodsMasterList}
                      onGoodsMaster={setGoodsMasterList}
                      countryBranches={countryBranches}
                      cityBranches={cityBranches}
                      assignableUsers={assignableUsers}
                      onOpenBranchAssignment={handleOpenBranchAssignmentModal}
                      onSelectSubStep={(sub) => {
                        setStep1SubStep(sub);
                        if (sub === "1A") setCurrentStep(1);
                        else if (sub === "1B") setCurrentStep(2);
                        else if (sub === "1C") setCurrentStep(3);
                      }}
                      onAdvanceToStep2={() => void handleAdvanceFrom1A()}
                      onAdvanceToStep3={() => {
                        setStep1SubStep("1C");
                        setCurrentStep(3);
                      }}
                      onConfirmSave={() => {
                  const problems = getCompletionProblems();
                  if (problems.length) {
                    alert(`${tt("err_final_incomplete", "This order cannot be submitted yet — complete the missing information first")}:\n• ${problems.join("\n• ")}`);
                    return;
                  }
                  void handleSaveProgress(true);
                }}
                      onSaveDraft={() => void handleSaveProgress(false)}
                      onConfirmTruckContinueMyself={handleConfirmTruckContinueMyself}
                      onReturnForCorrection={handleTriggerReturnModal}
                      onCompleteGoodsEntry={() => void handleCompleteGoodsEntry()}
                      onSend={handleSend}
                      onSaveAndSend={() => void goStep(1, "1A", 2)()}
                      onSaveOffice={(key) => void saveOffice(key)}
                      currentUserName={userContext.context?.userName ?? null}
                      activeOrder={editingOrderId ? orders.find((o) => o.id === editingOrderId) || null : null}
                      currentUserId={userContext.context?.userId ?? null}
                      onAcceptStage={() => void handleAcceptStage()}
                      acceptBusy={saving}
                      draftGoodsItem={draftGoodsItem}
                      setDraftGoodsItem={setDraftGoodsItem}
                      editingGoodsIdx={editingGoodsIdx}
                      setEditingGoodsIdx={setEditingGoodsIdx}
                      saving={saving}
                    />
                  )}

                {/* Stepper Navigation / Back to Registry */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 mt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs transition"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{tt("back_to_registry", "Back to Orders Registry")}</span>
                  </button>
                  <span className="text-[11px] text-slate-400 font-medium">
                    {tt("order_id_label", "Order ID:")} <span className="font-mono font-bold text-slate-600 dark:text-slate-300">{formData.order_no || tt("status_draft", "Draft")}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: The Live Customer Order Report Panel (Full Size & Prominent) */}
            {showLiveReport && (
              <div data-stay-in-view dir={isRtl ? "rtl" : "ltr"} className="space-y-4 lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:self-start lg:overflow-y-auto lg:col-span-7 xl:col-span-7 2xl:col-span-7 min-w-0 rounded-2xl bg-slate-50/70 p-2 pr-1 dark:bg-slate-950/30">
              {/* Live Report Card Container */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <CustomerOrderReportTop lang={lang} form={formData} customer={selectedCustomerInfo} account={selectedAccountInfo}
                  menu={() => liveCardMenu(goStep(1, "1A", 1))} routeMenu={() => liveCardMenu(goStep(1, "1A", 1), () => setShowRouteMapModal(true))} onPrint={printOrder} />

                <CustomerOrderOfficeMessages lang={lang} form={formData} accounts={accounts as any} />
                <CustomerOrderOtherDetails lang={lang} form={formData} orderId={editingOrderId} step={activeOrderStep + 1} userName={userContext.context?.userName ?? undefined}
                  onEdit={goToOrderStep} onEditGoods={handleEditGoodsRow} onBills={keepBills}
                  onAddOther={(title) => setFormData((c) => ({ ...c, other_bills: [...(c.other_bills || []), { id: String(Date.now()), title }] }))} />
              </div>
            </div>
            )}
          </div>
        )}
      </div>
      )}


    </div>
  );
}

// Role-based serial visibility (spec point 2): every serial is always stored on the
// row regardless of who is viewing — this only gates what's shown in the UI, mirroring
// the precedent already used on the Roznamcha report view.
function canSeeSerial(tier: "super" | "country" | "branch", ctx: BranchUserContext | null): boolean {
  if (!ctx) return false;
  if (ctx.isSuperAdmin) return true;
  const roles = ctx.roles || [];
  if (tier === "country") return roles.some((r) => ["country_admin", "country_user", "main_branch_admin"].includes(r));
  if (tier === "branch") return roles.some((r) => ["country_admin", "country_user", "main_branch_admin", "city_branch_admin"].includes(r));
  return false;
}

// Mirrors the DB CHECK constraint on clearing_customer_order_legs.status — the
// canonical order a leg progresses through, used to render the Shipment Progress
// timeline on the Live Order Report.
const LEG_STATUS_SEQUENCE = [
  "pending", "pickup_assigned", "loaded", "in_transit", "arrived",
  "customs_pending", "cleared", "handed_over", "completed"
] as const;

const selectClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 font-sans";
const inputClass = selectClass;
const labelClass = "mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300";

// Shared numbered/icon section heading used across all 4 wizard steps — a single
// visual language for "which part of the form am I in", matching the reference
// ERP screens' numbered-card sections (Customer Info / Shipping Details / etc.).
function SectionHeading({
  num,
  icon: Icon,
  title,
  subtitle
}: {
  num: number;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 pb-1">
      <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-blue-700 text-[11px] font-black text-white shadow-sm shadow-blue-600/30">
        {num}
      </span>
      <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 sm:inline-flex">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <h3 className="text-[13px] font-black leading-tight text-slate-900 dark:text-white">{title}</h3>
        {subtitle ? <p className="text-[11px] font-medium leading-tight text-slate-400">{subtitle}</p> : null}
      </div>
    </div>
  );
}

// Consistent card wrapper for a field group within a step — replaces the ad-hoc
// bordered <div>s that were previously repeated with slightly different classes.
function FieldCard({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "white" }) {
  return (
    <div
      className={`rounded-xl border p-3 space-y-2.5 ${
        tone === "white"
          ? "border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
          : "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40"
      }`}
    >
      {children}
    </div>
  );
}

function QuickCustomerModal({
  open,
  onClose,
  countryId,
  countries,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  countryId?: string | null;
  countries: CountryRow[];
  onSaved: (customer: { id: string; name: string; code?: string; company?: string; mobile?: string; email?: string; address?: string }) => void;
}) {
  const lang = useActiveLanguage();
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [selectedCountryId, setSelectedCountryId] = useState(countryId || "");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setCompanyName("");
      setMobile("");
      setEmail("");
      setSelectedCountryId(countryId || (countries[0]?.id ?? ""));
      setAddress("");
      setErrorMsg(null);
    }
  }, [open, countryId, countries]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg(t(lang, "customers.name_required", "Customer name is required"));
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/erp/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: name.trim(),
          companyName: companyName.trim() || undefined,
          mobile: mobile.trim() || undefined,
          email: email.trim() || undefined,
          countryId: selectedCountryId || undefined,
          address: address.trim() || undefined
        })
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || json?.message || t(lang, "customers.save_failed", "Failed to save customer"));
      }
      const newId = json?.data?.customerId || json?.customerId;
      if (newId) {
        const newCode = json?.data?.customerCode || json?.customerCode || "";
        onSaved({ id: newId, name: name.trim(), code: newCode, company: companyName.trim() || undefined, mobile: mobile.trim() || undefined, email: email.trim() || undefined, address: address.trim() || undefined });
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SimpleModal
      isOpen={open}
      onClose={onClose}
      title={t(lang, "customers.new_customer_title", "Add New Customer — Shared Master")}
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs">
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="flex-1">{errorMsg}</div>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {t(lang, "customers.name_lbl", "Customer / Person Name")} *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Haji Abdul Rahman"
            className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t(lang, "customers.company_lbl", "Company / Business Name")}
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Al-Madina Trading LLC"
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t(lang, "customers.country_lbl", "Country")}
            </label>
            <select
              value={selectedCountryId}
              onChange={(e) => setSelectedCountryId(e.target.value)}
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">{t(lang, "customers.select_country", "Select country...")}</option>
              {countries.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t(lang, "customers.mobile_lbl", "Mobile / WhatsApp")}
            </label>
            <input
              type="text"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="+971 50 1234567"
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t(lang, "customers.email_lbl", "Email Address")}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="customer@example.com"
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {t(lang, "customers.address_lbl", "Address / Location")}
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="e.g. Office 402, Al Ras, Deira, Dubai"
            className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            {t(lang, "common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{t(lang, "customers.save_customer_btn", "Save Customer Profile")}</span>
          </button>
        </div>
      </form>
    </SimpleModal>
  );
}

function Step1BookingCustomer({
  lang,
  tt,
  userContext,
  formData,
  setFormData,
  activeOrder,
  currentUserId,
  onAcceptStage,
  acceptBusy,
  step1SubStep,
  setStep1SubStep,
  onSelectSubStep,
  accounts,
  customers,
  customerOptions,
  countries,
  onCountryAdded,
  e1SubSection,
  setE1SubSection,
  ports,
  loadingCities,
  receivingCities,
  partySelections,
  companies,
  companyOptions,
  orders,
  loading,
  trucksList,
  onTruckKept,
  warehousesList,
  goodsMasterList,
  onGoodsMaster,
  countryBranches,
  cityBranches,
  assignableUsers,
  handlePartyChange,
  handleLoadingCountryChange,
  handleReceivingCountryChange,
  handleLoadingPortChange,
  handleDestinationPortChange,
  onAdvanceToStep2,
  onAdvanceToStep3,
  onConfirmSave,
  onSaveDraft,
  onConfirmTruckContinueMyself,
  onReturnForCorrection,
  onCompleteGoodsEntry,
  onSend,
  onSaveAndSend,
  onSaveOffice,
  currentUserName,
  draftGoodsItem: propsDraftGoodsItem,
  setDraftGoodsItem: propsSetDraftGoodsItem,
  editingGoodsIdx: propsEditingGoodsIdx,
  setEditingGoodsIdx: propsSetEditingGoodsIdx,
  saving,
  onOpenBranchAssignment
}: {
  onOpenBranchAssignment?: (type: "loading" | "receiving", branchId: string, branchName: string) => void;
  lang: ReturnType<typeof useActiveLanguage>;
  tt: (k: string, f: string) => string;
  userContext: { context: BranchUserContext | null; loading: boolean; error: string | null };
  formData: FormDataState;
  setFormData: SetFormData;
  activeOrder?: ClearingCustomerOrderRow | null;
  currentUserId?: string | null;
  onAcceptStage?: () => void;
  acceptBusy?: boolean;
  step1SubStep: "1A" | "1B" | "1C";
  setStep1SubStep: (sub: "1A" | "1B" | "1C") => void;
  onSelectSubStep?: (sub: "1A" | "1B" | "1C") => void;
  accounts: AccountRow[];
  customers: CustomerRow[];
  customerOptions: SearchSelectOption[];
  countries: CountryRow[];
  e1SubSection: 1 | 2;
  setE1SubSection: (section: 1 | 2) => void;
  onCountryAdded?: (country: { id: string; name: string }) => void;
  ports: PortRow[];
  loadingCities: CityRow[];
  receivingCities: CityRow[];
  partySelections: Record<PartyRoleKey, PartySelection>;
  companies: CompanyRow[];
  companyOptions: SearchSelectOption[];
  orders: ClearingCustomerOrderRow[];
  loading: boolean;
  trucksList?: any[];
  onTruckKept?: (truck: any) => void;
  warehousesList?: any[];
  goodsMasterList?: any[];
  onGoodsMaster?: (change: (list: any[]) => any[]) => void;
  countryBranches?: { id: string; name: string; countryId: string; code?: string | null }[];
  cityBranches?: { id: string; name: string; countryBranchId: string; code?: string | null }[];
  assignableUsers?: { id: string; name: string }[];
  handlePartyChange: (roleKey: PartyRoleKey, next: PartySelection) => void;
  handleLoadingCountryChange: (countryId: string) => void;
  handleReceivingCountryChange: (countryId: string) => void;
  handleLoadingPortChange: (portId: string) => void;
  handleDestinationPortChange: (portId: string) => void;
  onAdvanceToStep2: () => void;
  onAdvanceToStep3?: () => void;
  onConfirmSave?: () => void;
  onSaveDraft?: () => void;
  onConfirmTruckContinueMyself?: () => void;
  onReturnForCorrection?: (stage: "1B" | "1C") => void;
  onCompleteGoodsEntry?: () => void;
  onSend: (stage: SendStage, target: SendTarget) => Promise<void>;
  /** Saves the order, then opens the Send step. */
  onSaveAndSend: () => void;
  onSaveOffice?: (key: string) => void;
  currentUserName?: string | null;
  draftGoodsItem?: CustomerOrderGoodsItem;
  setDraftGoodsItem?: React.Dispatch<React.SetStateAction<CustomerOrderGoodsItem>>;
  editingGoodsIdx?: number | null;
  setEditingGoodsIdx?: React.Dispatch<React.SetStateAction<number | null>>;
  saving?: boolean;
}) {
  const ctx = userContext.context;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === formData.customer_id),
    [customers, formData.customer_id]
  );

  const selectedAccount = useMemo(
    () =>
      accounts.find(
        (a) =>
          (formData.customer_id && a.customer_id === formData.customer_id) ||
          a.id === formData.customer_id ||
          (selectedCustomer && a.id === (selectedCustomer as any).account_id)
      ),
    [accounts, formData.customer_id, selectedCustomer]
  );

  const handleCustomerSelection = (customerId: string) => {
    const cust = customers.find((c) => c.id === customerId);
    const acc = accounts.find((a) => (a.customer_id && a.customer_id === customerId) || a.id === customerId);

    const effectiveCustName = cust?.customer_name || acc?.name || "";
    setFormData((current) => ({
      ...current,
      customer_id: customerId,
      customer_name: effectiveCustName
    }));

    handlePartyChange("supplier", {
      customerId,
      customerName: effectiveCustName,
      companyId: cust?.country_id || "",
      companyName: cust?.company_name || "",
      addressText: cust?.address || "",
      addressSource: cust?.address ? "Customer master" : "Direct"
    });
  };

  // Step 1C Goods Draft & Edit State
  const [tempTruckModalOpen, setTempTruckModalOpen] = useState(false);
  // Step 1A & 1B Modal Popups State
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [shipmentModalOpen, setShipmentModalOpen] = useState(false);
  const [operationModalOpen, setOperationModalOpen] = useState(false);
  const [corridorModalOpen, setCorridorModalOpen] = useState(false);
  const [fleetPickerOpen, setFleetPickerOpen] = useState(false);
  const [externalTruckOpen, setExternalTruckOpen] = useState(false);
  /** the part of the way whose truck is being chosen */
  const [truckFor, setTruckFor] = useState("");
  const { nameOf: truckTypeName, codeOf: truckTypeCode } = useTruckTypes();
  /** The first truck stays in the order's own truck fields; every other part keeps its carrier beside them. */
  const putCarrier = (key: string, patch: Partial<Carrier>) => setFormData((c) => {
    if (key !== mainPartKey(c)) return { ...c, carriers: { ...c.carriers, [key]: { ...c.carriers?.[key], ...patch } } };
    const later = patch.mode === "later";
    return { ...c,
      ...(patch.mode ? { truck_assignment_mode: patch.mode, truck_registration_type: patch.mode === "hired" ? "temporary" : "registered" } : {}),
      ...("truckId" in patch ? { truck_id: patch.truckId || "" } : {}), ...("truckNumber" in patch ? { truck_number: later ? "TO BE ASSIGNED" : patch.truckNumber || "", truck_description: "" } : {}),
      ...("driverName" in patch ? { truck_driver_name: patch.driverName || "" } : {}), ...("driverMobile" in patch ? { truck_driver_mobile: patch.driverMobile || "" } : {}),
      ...("company" in patch ? { truck_transport_company: patch.company || "" } : {}), ...("vehicleType" in patch ? { truck_vehicle_type: patch.vehicleType || "" } : {}) } as FormDataState;
  });
  const chosenCarrier = transportPlan(formData).find((p) => p.key === truckFor)?.carrier ?? {};
  const [placeWindow, setPlaceWindow] = useState<GoodsPlaceKind | null>(null);
  const [viewCustomerModalOpen, setViewCustomerModalOpen] = useState(false);

  // E1 Internal Sub-sections (Section 1: Basic info, Section 2: Route & Customer details)
  const [quickCustomerModalOpen, setQuickCustomerModalOpen] = useState(false);
  const [extraCustomerOptions, setExtraCustomerOptions] = useState<SearchSelectOption[]>([]);
  const mergedCustomerOptions = useMemo(() => {
    return [...extraCustomerOptions, ...customerOptions];
  }, [extraCustomerOptions, customerOptions]);


  // Loading Country & Receiving Country Overlay Panels
  const [isOriginOverlayOpen, setIsOriginOverlayOpen] = useState(false);
  const [isDestinationOverlayOpen, setIsDestinationOverlayOpen] = useState(false);
  const [routingMode, setRoutingMode] = useState<"direct" | "transit">(() => {
    if ((formData as any).routing_mode) return (formData as any).routing_mode;
    if (formData.movement_type === "transit" || formData.movement_type === "up_transit" || (formData.legs && formData.legs.length > 1)) {
      return "transit";
    }
    return "direct";
  });

  // Intermediate Stages for Transit Corridors (no 5-country limit)
  const [intermediateStages, setIntermediateStages] = useState<TransitStage[]>(() => {
    if (Array.isArray((formData as any).intermediate_stages) && (formData as any).intermediate_stages.length > 0) {
      return (formData as any).intermediate_stages;
    }
    if (formData.legs && formData.legs.length > 1) {
      return formData.legs.slice(0, -1).map((leg: any, idx: number) => ({
        id: leg.id || `stage-${idx}-${Date.now()}`,
        countryId: leg.toCountryId || leg.to_country_id || "",
        countryName: leg.toCountryName || leg.to_country_name || "",
        branchId: leg.branchId || leg.branch_id || "",
        branchName: leg.branchName || leg.branch_name || "",
        operation: (leg.customsTreatment || leg.customs_treatment || "transit") as any,
        entryPoint: leg.customsPointText || leg.toLocationText || "",
        exitPoint: leg.exitBorderPortName || "",
        entryPointType: "border",
        exitPointType: "border",
        onwardMode: (formData.legs[idx + 1] as any)?.transportMode || (formData.legs[idx + 1] as any)?.transport_mode || "by_road",
        handledBy: (leg.handlerType || leg.handler_type) === "external_partner" ? "external_agent" : "our_branch",
        agentAccountId: leg.partnerAccountId || leg.partner_account_id || "",
        agentAccountName: leg.partnerName || leg.partner_name || ""
      }));
    }
    return [];
  });

  const getBranchesForCountry = (countryId: string) => {
    if (!countryId) return countryBranches || [];
    const matchingCountryBranches = (countryBranches || []).filter(
      (b) => b.countryId === countryId || b.id === countryId
    );
    const cbIds = new Set(matchingCountryBranches.map((b) => b.id));
    const matchingCityBranches = (cityBranches || []).filter((cb) =>
      cbIds.has(cb.countryBranchId)
    );
    if (matchingCityBranches.length > 0) return matchingCityBranches;
    if (matchingCountryBranches.length > 0) return matchingCountryBranches;
    return countryBranches || [];
  };

  /** Our own offices in a country. Empty when we have none there: that work goes to another office. */
  const ownBranchesIn = (countryId: string) => {
    if (!countryId) return [];
    const main = (countryBranches || []).filter((b) => b.countryId === countryId);
    const ids = new Set(main.map((b) => b.id));
    return [...main, ...(cityBranches || []).filter((cb) => ids.has(cb.countryBranchId))];
  };

  const getPortsForCountry = (countryId: string) => {
    if (!countryId) return ports;
    const filtered = ports.filter((p) => p.country_id === countryId);
    const seaOnly = filtered.filter((p) => (p.transport_type || "").toLowerCase() === "sea");
    return seaOnly.length > 0 ? seaOnly : (filtered.length > 0 ? filtered : ports);
  };

  const getBordersForCountry = (countryId?: string | null, countryName?: string | null): { id?: string; name: string }[] => {
    const cPorts = countryId ? ports.filter((p) => p.country_id === countryId) : ports;
    const roadPorts = cPorts.filter((p) => {
      const tt = (p.transport_type || "").toLowerCase();
      const n = (p.port_name || "").toLowerCase();
      return (
        tt === "road" ||
        tt === "land" ||
        n.includes("border") ||
        n.includes("dry port") ||
        n.includes("customs") ||
        n.includes("gumruk") ||
        n.includes("station") ||
        n.includes("terminal")
      );
    });

    const cObj = countries.find((c) => c.id === countryId);
    const presets = getBorderPresets(countryName || cObj?.name);

    const seen = new Set<string>();
    const list: { id?: string; name: string }[] = [];

    for (const p of roadPorts) {
      const trimmed = p.port_name.trim();
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        list.push({ id: p.id, name: trimmed });
      }
    }

    for (const preset of presets) {
      const trimmed = preset.trim();
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        const match = cPorts.find((p) => p.port_name.trim().toLowerCase() === lower) || ports.find((p) => p.port_name.trim().toLowerCase() === lower);
        list.push({ id: match?.id, name: trimmed });
      }
    }

    if (list.length === 0 && cPorts.length > 0) {
      for (const p of cPorts) {
        list.push({ id: p.id, name: p.port_name });
      }
    }

    return list;
  };

  const getBorderPresets = (countryName?: string, type: "exit" | "entry" = "exit"): string[] => {
    const norm = String(countryName || "").toLowerCase();
    const isAfg = norm.includes("afghan");
    const isPak = norm.includes("pakistan");
    const isIrn = norm.includes("iran");
    const isUae = norm.includes("emirates") || norm.includes("uae") || norm.includes("dubai");

    if (isAfg) {
      return ["Spin Boldak", "Torkham", "Islam Qala", "Zaranj", "Hairatan", "Shir Khan", "Aqina", "Torghundi"];
    }
    if (isPak) {
      return ["Chaman", "Torkham", "Taftan", "Gwadar", "Karachi Port", "Port Qasim", "Wagah", "Sost"];
    }
    if (isIrn) {
      return ["Dogharoun", "Milak", "Mirjaveh", "Bandar Abbas", "Chabahar"];
    }
    if (isUae) {
      return ["Jebel Ali", "Port Rashid", "Sharjah Port", "Khalifa Port", "Fujairah"];
    }
    return type === "exit"
      ? ["Spin Boldak", "Torkham", "Islam Qala", "Zaranj", "Hairatan", "Chaman", "Taftan"]
      : ["Chaman", "Torkham", "Spin Boldak", "Taftan", "Islam Qala", "Gwadar", "Karachi Port"];
  };

  const rebuildRouteFromCurrentState = (
    mode: "direct" | "transit",
    stages: typeof intermediateStages,
    override?: {
      loadingCountryId?: string;
      loadingCountryName?: string;
      receivingCountryId?: string;
      receivingCountryName?: string;
      loadingLoc?: string;
      receivingLoc?: string;
      transportMode?: string;
      exitBorder?: string;
      entryBorder?: string;
    }
  ) => {
    const lCId = override?.loadingCountryId ?? formData.loading_country_id;
    const lCName = override?.loadingCountryName ?? (countries.find((c) => c.id === lCId)?.name || formData.loading_country_name || "Origin");
    const rCId = override?.receivingCountryId ?? formData.receiving_country_id;
    const rCName = override?.receivingCountryName ?? (countries.find((c) => c.id === rCId)?.name || formData.receiving_country_name || "Destination");

    const originPlace = override?.loadingLoc ?? (formData.loading_place || formData.loading_source_name || "");
    const destPlace = override?.receivingLoc ?? (formData.receiving_place || formData.destination_city || "");
    const tMode = override?.transportMode ?? (formData.transport_mode || "by_road");
    const modeLabel = tMode === "by_road" ? "Road" : tMode === "by_sea" ? "Sea" : tMode === "by_air" ? "Air" : "Rail";

    const originStr = originPlace ? `${lCName} (${originPlace})` : lCName;
    const destStr = destPlace ? `${rCName} (${destPlace})` : rCName;

    if (mode === "direct" || stages.length === 0) {
      const directRouteName = `${originStr} ➔ ${destStr} (Direct ${modeLabel})`;
      const singleLeg: RouteLeg = {
        legNo: 1,
        fromCountryId: lCId || "",
        fromCountryName: lCName,
        toCountryId: rCId || "",
        toCountryName: rCName,
        fromLocationText: originPlace || lCName,
        toLocationText: destPlace || rCName,
        portOfLoading: override?.exitBorder ?? (formData.exit_border_port_name || formData.loading_port_name || ""),
        portOfDischarge: override?.entryBorder ?? (formData.entry_border_port_name || formData.destination_port_name || ""),
        transportMode: tMode as any,
        handlerType: "our_branch",
        branchCountryId: lCId || "",
        branchCountryName: lCName,
        branchId: formData.loading_customs_branch_id || "",
        branchName: formData.loading_customs_branch_name || "",
        assignedUserId: formData.loading_customs_user_id || "",
        assignedUserName: formData.loading_customs_user_name || ""
      } as any;

      setFormData((c) => ({
        ...c,
        route_name: directRouteName,
        legs: withLegOffices(c, [singleLeg]),
        intermediate_stages: stages,
        routing_mode: mode
      }));
      return;
    }

    // Transit Route with Intermediate Stages
    const stagePills = stages.map((s, idx) => {
      const stageCountry = s.countryName || `Stage ${idx + 1}`;
      const details = [s.handledBy === "external_agent" ? s.agentAccountName : s.branchName, s.operation ? String(s.operation).toUpperCase() : ""].filter(Boolean).join(" • ");
      return details ? `${stageCountry} [${details}]` : stageCountry;
    });

    const fullRouteName = `${originStr} ➔ ${stagePills.join(" ➔ ")} ➔ ${destStr}`;

    // Construct sequential multi-legs. The office named on a stage does the work of the leg that arrives there.
    const stageHandler = (st: TransitStage) => st.handledBy === "external_agent"
      ? { handlerType: "external_partner", partnerType: "clearing_agent", partnerAccountId: st.agentAccountId || "", partnerName: st.agentAccountName || "", partnerCountryName: st.countryName || "", branchId: "", branchName: "" }
      : { handlerType: "our_branch", branchId: st.branchId || "", branchName: st.branchName || "" };
    const newLegs: RouteLeg[] = [];
    // Leg 1: Origin -> First Stage
    newLegs.push({
      legNo: 1,
      fromCountryId: lCId || "",
      fromCountryName: lCName,
      toCountryId: stages[0].countryId || "",
      toCountryName: stages[0].countryName || "",
      fromLocationText: originPlace || lCName,
      toLocationText: stages[0].entryPoint || stages[0].branchName || stages[0].countryName || "Entry Point",
      transportMode: tMode as any,
      ...stageHandler(stages[0]),
      customsTreatment: stages[0].operation || "transit"
    } as any);

    // Intermediate Legs: Stage i -> Stage i+1
    for (let i = 0; i < stages.length - 1; i++) {
      const fromS = stages[i];
      const toS = stages[i + 1];
      newLegs.push({
        legNo: i + 2,
        fromCountryId: fromS.countryId || "",
        fromCountryName: fromS.countryName || "",
        toCountryId: toS.countryId || "",
        toCountryName: toS.countryName || "",
        fromLocationText: fromS.exitPoint || fromS.branchName || fromS.countryName || "Exit Point",
        toLocationText: toS.entryPoint || toS.branchName || toS.countryName || "Entry Point",
        transportMode: (fromS.onwardMode || "by_road") as any,
        ...stageHandler(toS),
        customsTreatment: toS.operation || "transit"
      } as any);
    }

    // Final Leg: Last Stage -> Destination
    const lastStage = stages[stages.length - 1];
    newLegs.push({
      legNo: stages.length + 1,
      fromCountryId: lastStage.countryId || "",
      fromCountryName: lastStage.countryName || "",
      toCountryId: rCId || "",
      toCountryName: rCName,
      fromLocationText: lastStage.exitPoint || lastStage.branchName || lastStage.countryName || "Exit Point",
      toLocationText: destPlace || rCName,
      transportMode: (lastStage.onwardMode || "by_road") as any,
      handlerType: "our_branch",
      branchId: formData.receiving_customs_branch_id || "",
      branchName: formData.receiving_customs_branch_name || "",
      customsTreatment: "import"
    } as any);

    setFormData((c) => ({
      ...c,
      route_name: fullRouteName,
      legs: withLegOffices(c, newLegs),
      intermediate_stages: stages,
      routing_mode: mode
    }));
  };

  /** Customs work at the loading or receiving end; the leg follows the same office. */
  /** Yes / No beside a choice: does it have an expense bill? */
  const billChoice = (slot: string, name?: string, className?: string) => (
    <CustomerOrderBillChoice lang={lang} slot={slot} name={name} form={formData} className={className} onChange={(key, on) => setFormData((c) => ({ ...c, bill_choices: { ...c.bill_choices, [key]: on } }))} />
  );
  /** the form of the Clearing Agent this customs work goes to */
  const customsFormOf = (key: string) => (
    <CustomsFormSelect lang={lang} value={formOf(formData, key)} onChange={(form) => setFormData((c) => ({ ...c, customs_forms: { ...c.customs_forms, [key]: form } }))} />
  );
  const officeSave = (key: string) => {
    const place = officePlaces(formData).find((p) => p.key === key);
    return { saved: Boolean(place && officeChosen(place) && formData.office_notes?.[key]?.mark === officeChoiceMark(place) && (formData.office_notes[key].form ?? usualForm(formData, key)) === formOf(formData, key)), busy: Boolean(saving), onSave: () => onSaveOffice?.(key) };
  };
  const officeLists: OfficeLists = { countries, countryBranches: countryBranches || [], cityBranches: cityBranches || [], users: assignableUsers || [], accounts: accounts as OfficeLists["accounts"] };
  const customsOffice = (side: "loading" | "receiving"): Office => ({
    external: formData[`${side}_customs_handled_by`] === "external_agent", branchId: formData[`${side}_customs_branch_id`] || "", userId: formData[`${side}_customs_user_id`] || "", accountId: formData[`${side}_customs_agent_account_id`] || ""
  });
  const setCustomsOffice = (side: "loading" | "receiving", w: OfficeChoice) => setFormData((c) => {
    const next = {
      ...c,
      [`${side}_customs_handled_by`]: w.external ? "external_agent" : "our_branch",
      [`${side}_customs_branch_id`]: w.branchId, [`${side}_customs_branch_name`]: w.branchName,
      [`${side}_customs_user_id`]: w.userId, [`${side}_customs_user_name`]: w.userName,
      [`${side}_customs_agent_account_id`]: w.accountId, [`${side}_customs_agent_account_name`]: w.accountName, [`${side}_customs_agent_account_code`]: w.accountCode
    } as FormDataState;
    return { ...next, legs: withLegOffices(next, next.legs as any[]) as RouteLeg[] };
  });

  // an order saved before order types were kept opens with the usual type of its operation
  const orderType: string = formData.movement_scenario || (activeOrder ? operationFlow(formData.operation_type).scenarios[0].value : "");
  const flowRule = scenarioRule(formData.operation_type, orderType);
  const modeWord = (m: string): ShipType => (Object.entries(ORDER_MODE).find(([, v]) => v === m)?.[0] ?? "By Road") as ShipType;
  /** The other way of a type such as "By Road and By Sea"; one way only: the same. */
  const onwardFrom = (first: string, modes: readonly string[]) => (ORDER_MODE[modes.find((m) => ORDER_MODE[m as ShipType] !== first) as ShipType] ?? first) as LegTransportMode;

  const blankStage = (operation: TransitStage["operation"] = flowRule.stage): TransitStage => ({
    id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    countryId: "", countryName: "", branchId: "", branchName: "",
    operation, entryPoint: "", exitPoint: "", entryPointType: "border", exitPointType: "border",
    onwardMode: onwardFrom(formData.transport_mode || "by_road", formData.ship_modes || []), handledBy: "our_branch"
  });

  const applyStages = (stages: TransitStage[], override?: Parameters<typeof rebuildRouteFromCurrentState>[2]) => {
    const mode = stages.length ? "transit" as const : "direct" as const;
    setIntermediateStages(stages);
    setRoutingMode(mode);
    rebuildRouteFromCurrentState(mode, stages, override);
  };

  const handleAddIntermediateCountry = () => applyStages([...intermediateStages, blankStage()]);

  /** Operation Type and the ticked scenario decide whether a country lies between loading and the final destination. */
  const applyFlow = (operation: string, scenario: string) => {
    const rule = scenarioRule(operation, scenario);
    const stages = rule.transit === "never" ? [] : intermediateStages.length ? intermediateStages.map((st) => ({ ...st, operation: rule.stage })) : rule.transit === "always" ? [blankStage(rule.stage)] : [];
    const twoWays = (formData.ship_modes || []).length > 1 && rule.transit === "never";
    if ((stages.at(-1)?.onwardMode || formData.transport_mode || "by_road") !== arrivalMode) clearEntryPoint();
    setFormData((c) => ({
      ...c,
      operation_type: operation,
      movement_type: operation === "transit" ? "up_transit" : operation === "re_export" ? "re_export" : (operation as any),
      movement_scenario: scenario,
      ...(twoWays ? { ship_route: "", ship_modes: [] } : {})
    }));
    applyStages(stages);
  };

  /** A type from the Loading Types master; `startWith` is the first way when the type has two. */
  const handleShipTypePick = (r: ShipRoute, startWith?: LegTransportMode) => {
    const current = (formData.transport_mode || "by_road") as LegTransportMode;
    const ways = r.modes.map((m) => ORDER_MODE[m]) as LegTransportMode[];
    const mode = startWith ?? (ways.length > 1 && ways.includes(current) ? current : ORDER_MODE[mainMode(r.modes)]);
    const onward = onwardFrom(mode, r.modes);
    const between = flowRule.transit === "always" || (flowRule.transit === "ask" && (r.transit || (ways.length > 1 && intermediateStages.length > 0)));
    const base = between ? (intermediateStages.length ? intermediateStages : [blankStage()]) : [];
    const modeChanged = mode !== current;
    const stages = base.map((st, i) => ({
      ...st,
      ...(modeChanged && i === 0 ? { entryPoint: "", entryPointId: "" } : {}),
      ...(st.onwardMode !== onward ? { onwardMode: onward, exitPoint: "", exitPointId: "", ...(i > 0 ? { entryPoint: "", entryPointId: "" } : {}) } : {})
    }));
    const arrivalChanged = (stages.length ? onward : mode) !== arrivalMode;
    if (modeChanged) handleTransportModeSelect(mode);
    else if (arrivalChanged) clearEntryPoint();
    setFormData((c) => ({ ...c, ship_route: r.name, ship_modes: [...r.modes] }));
    applyStages(stages, { transportMode: mode, ...(modeChanged ? { exitBorder: "", entryBorder: "" } : arrivalChanged ? { entryBorder: "" } : {}) });
  };

  /** When a country's onward way is changed by hand, the type's name follows the ways really used. */
  const namedByLegs = (stages: TransitStage[]) => {
    const used = [...new Set([formData.transport_mode || "by_road", ...stages.map((st) => st.onwardMode || "by_road")])].map(modeWord);
    if (used.length < 2) return { ship_route: "", ship_modes: [] as string[] };
    const known = SHIP_ROUTES.find((r) => r.modes.length === used.length && r.modes.every((m) => used.includes(m)));
    return { ship_route: known?.name ?? used.join(" + "), ship_modes: [...used] as string[] };
  };

  const handleRemoveIntermediateCountry = (idx: number) => {
    applyStages(intermediateStages.filter((_, i) => i !== idx));
  };

  const handleUpdateIntermediateStage = (idx: number, patch: Partial<(typeof intermediateStages)[0]>) => {
    const updated = [...intermediateStages];
    updated[idx] = { ...updated[idx], ...patch };
    if (patch.countryId && patch.countryId !== intermediateStages[idx].countryId) {
      const cObj = countries.find((c) => c.id === patch.countryId);
      updated[idx].countryName = cObj?.name || patch.countryName || "";
      const availBranches = ownBranchesIn(patch.countryId);
      updated[idx].handledBy = availBranches.length ? "our_branch" : "external_agent";
      if (!availBranches.some((b) => b.id === updated[idx].branchId)) {
        updated[idx].branchId = availBranches[0]?.id || "";
        updated[idx].branchName = availBranches[0]?.name || "";
      }
    }
    if (patch.branchId && !patch.branchName) {
      const bObj = (countryBranches || []).find((b) => b.id === patch.branchId) || (cityBranches || []).find((b) => b.id === patch.branchId);
      updated[idx].branchName = bObj?.name || "";
    }
    applyStages(updated);
    if (patch.onwardMode) setFormData((c) => ({ ...c, ...namedByLegs(updated) }));
    if (patch.onwardMode && idx === updated.length - 1) clearEntryPoint();
  };

  /** Mode in which the goods reach the receiving country (after transit it is the last country's onward mode). */
  const arrivalMode = (intermediateStages.length ? intermediateStages[intermediateStages.length - 1].onwardMode || "by_road" : formData.transport_mode || "by_road") as LegTransportMode;
  const clearEntryPoint = () => setFormData((c) => ({
    ...c, entry_border_port_id: "", entry_border_port_name: "", destination_port_id: "", destination_port_name: "",
    receiving_gate_id: "", receiving_gate_name: "", receiving_customs_office_id: ""
  }));

  const handleLoadingCountrySelect = (cId: string, addedName?: string) => {
    const cName = countries.find((c) => c.id === cId)?.name || addedName || "";
    setFormData((c) => ({
      ...c,
      loading_country_id: cId,
      loading_country_name: cName,
      ...(cId === c.loading_country_id ? {} : { loading_place: "", loading_city_name: "" }),
      exit_border_port_id: "",
      exit_border_port_name: "",
      loading_port_id: "",
      loading_port_name: "",
      loading_gate_id: "",
      loading_gate_name: "",
      loading_customs_office_id: ""
    }));
    handleLoadingCountryChange(cId);
    if (addedName) setFormData((c) => ({ ...c, loading_country_name: cName }));
    rebuildRouteFromCurrentState(routingMode, intermediateStages, { loadingCountryId: cId, loadingCountryName: cName, ...(cId === formData.loading_country_id ? {} : { loadingLoc: "" }), exitBorder: "" });
  };

  const handleReceivingCountrySelect = (cId: string, addedName?: string) => {
    const cName = countries.find((c) => c.id === cId)?.name || addedName || "";
    setFormData((c) => ({
      ...c,
      receiving_country_id: cId,
      receiving_country_name: cName,
      // the final destination lies in the receiving country
      final_destination_country_id: cId,
      final_destination_country_name: cName,
      ...(cId === c.receiving_country_id ? {} : { final_destination_state_province_id: "", final_destination_state: "", final_destination_district_id: "", final_destination_city_id: "", final_destination_city_code: "", final_destination_city: "", destination_city: "", final_destination_address: "", final_delivery_location: "", receiving_place: "", receiving_city_name: "" }),
      entry_border_port_id: "",
      entry_border_port_name: "",
      destination_port_id: "",
      destination_port_name: "",
      receiving_gate_id: "",
      receiving_gate_name: "",
      receiving_customs_office_id: ""
    }));
    handleReceivingCountryChange(cId);
    if (addedName) setFormData((c) => ({ ...c, receiving_country_name: cName }));
    rebuildRouteFromCurrentState(routingMode, intermediateStages, { receivingCountryId: cId, receivingCountryName: cName, ...(cId === formData.receiving_country_id ? {} : { receivingLoc: "" }), entryBorder: "" });
  };

  const choosePlace = (side: "loading" | "receiving", val: string) => {
    setFormData((c) => side === "loading" ? { ...c, loading_place: val, loading_city_name: val } : { ...c, receiving_place: val, receiving_city_name: val });
    rebuildRouteFromCurrentState(routingMode, intermediateStages, side === "loading" ? { loadingLoc: val } : { receivingLoc: val });
  };
  const pickExitPoint = (locId: string, locName: string) => {
                        if (formData.transport_mode === "by_sea") {
                          setFormData((c) => ({
                            ...c,
                            loading_port_id: locId,
                            loading_port_name: locName,
                            exit_border_port_id: locId,
                            exit_border_port_name: locName,
                            loading_gate_id: "",
                            loading_gate_name: "",
                            loading_customs_office_id: ""
                          }));
                        } else {
                          setFormData((c) => ({
                            ...c,
                            exit_border_port_id: locId,
                            exit_border_port_name: locName,
                            loading_port_id: locId,
                            loading_port_name: locName,
                            loading_gate_id: "",
                            loading_gate_name: "",
                            loading_customs_office_id: ""
                          }));
                        }
                        setFormData((c) => ({ ...c, loading_customs_port_border: locName }));
                        rebuildRouteFromCurrentState(routingMode, intermediateStages, { exitBorder: locName });
                      };
  const pickEntryPoint = (locId: string, locName: string) => {
                        if (arrivalMode === "by_sea") {
                          setFormData((c) => ({
                            ...c,
                            destination_port_id: locId,
                            destination_port_name: locName,
                            entry_border_port_id: locId,
                            entry_border_port_name: locName,
                            receiving_gate_id: "",
                            receiving_gate_name: "",
                            receiving_customs_office_id: ""
                          }));
                        } else {
                          setFormData((c) => ({
                            ...c,
                            entry_border_port_id: locId,
                            entry_border_port_name: locName,
                            destination_port_id: locId,
                            destination_port_name: locName,
                            receiving_gate_id: "",
                            receiving_gate_name: "",
                            receiving_customs_office_id: ""
                          }));
                        }
                        setFormData((c) => ({ ...c, receiving_customs_port_border: locName }));
                        rebuildRouteFromCurrentState(routingMode, intermediateStages, { entryBorder: locName });
                      };

  // Settings → Loading & Receiving master, opened over the order; what is added there is chosen here at once
  const [masterFor, setMasterFor] = useState<{ side: "loading" | "receiving" | number; field?: "entry" | "exit"; start: LocationMasterStart } | null>(null);
  const [masterVersion, setMasterVersion] = useState(0);
  const [typesOpen, setTypesOpen] = useState(false);
  const [locationsOpen, setLocationsOpen] = useState(false);
  const closeLocations = () => { invalidateLocationCache(); setLocationsOpen(false); setMasterVersion((v) => v + 1); };
  const [showMissing, setShowMissing] = useState(false);
  const missingPoints = [
    ...(orderType ? [] : [tt("order_type", "Order Type")]),
    ...(formData.customer_id || formData.customer_name ? [] : [tt("customer", "Customer")]),
    ...(orderType ? [...missingRoutePoints(lang, formData), ...missingOffices(lang, formData)] : [])
  ];
  const closeMaster = () => { setMasterFor(null); setMasterVersion((v) => v + 1); };
  const openMaster = (side: "loading" | "receiving" | number, tab: LocationMasterStart["tab"], field?: "entry" | "exit", browse = false) => {
    const stage = typeof side === "number" ? intermediateStages[side] : null;
    const before = typeof side === "number" && side > 0 ? intermediateStages[side - 1].onwardMode : formData.transport_mode;
    const mode = (side === "loading" ? formData.transport_mode : side === "receiving" ? arrivalMode : field === "exit" ? stage?.onwardMode : before) || "by_road";
    const countryId = (side === "loading" ? formData.loading_country_id : side === "receiving" ? formData.receiving_country_id : stage?.countryId) || undefined;
    setMasterFor({
      side, field,
      start: {
        tab, browse, countryId,
        locationId: (side === "loading" ? formData.exit_border_port_id || formData.loading_port_id : side === "receiving" ? formData.entry_border_port_id || formData.destination_port_id : "") || undefined,
        onTerminal: browse ? undefined : (gate) => {
          setFormData((c) => side === "loading" ? { ...c, loading_gate_id: gate.id, loading_gate_name: gate.name } : { ...c, receiving_gate_id: gate.id, receiving_gate_name: gate.name });
          closeMaster();
        },
        locationType: MASTER_PLACE[mode as keyof typeof MASTER_PLACE] ?? "land_border",
        onCountry: (country) => {
          onCountryAdded?.(country);
          if (browse) return;
          if (side === "loading") handleLoadingCountrySelect(country.id, country.name);
          else if (side === "receiving") handleReceivingCountrySelect(country.id, country.name);
          else handleUpdateIntermediateStage(side, { countryId: country.id, countryName: country.name, entryPoint: "", entryPointId: "", exitPoint: "", exitPointId: "" });
          closeMaster();
        },
        onLocation: browse ? undefined : (place) => {
          const sameCountry = place.countryId === countryId;
          if (sameCountry && side === "loading") pickExitPoint(place.id, place.name);
          else if (sameCountry && side === "receiving") pickEntryPoint(place.id, place.name);
          else if (sameCountry && typeof side === "number" && field) handleUpdateIntermediateStage(side, field === "entry" ? { entryPointId: place.id, entryPoint: place.name } : { exitPointId: place.id, exitPoint: place.name });
          closeMaster();
        }
      }
    });
  };

  const handleTransportModeSelect = (mId: LegTransportMode) => {
    const isSea = mId === "by_sea";
    setFormData((c) => ({
      ...c,
      transport_mode: mId as any,
      shipment_mode: mId as any,
      exit_point_type: isSea ? "port" : "border",
      entry_point_type: isSea ? "port" : "border",
      exit_border_port_id: "",
      exit_border_port_name: "",
      loading_port_id: "",
      loading_port_name: "",
      entry_border_port_id: "",
      entry_border_port_name: "",
      destination_port_id: "",
      destination_port_name: "",
      loading_gate_id: "",
      loading_gate_name: "",
      receiving_gate_id: "",
      receiving_gate_name: "",
      loading_customs_office_id: "",
      receiving_customs_office_id: ""
    }));
    rebuildRouteFromCurrentState(routingMode, intermediateStages, { transportMode: mId });
  };
  const [internalDraftGoodsItem, setInternalDraftGoodsItem] = useState<CustomerOrderGoodsItem>(defaultGoodsItem());
  const [internalEditingGoodsIdx, setInternalEditingGoodsIdx] = useState<number | null>(null);

  const draftGoodsItem = propsDraftGoodsItem ?? internalDraftGoodsItem;
  const setDraftGoodsItem = propsSetDraftGoodsItem ?? setInternalDraftGoodsItem;
  const editingGoodsIdx = propsEditingGoodsIdx !== undefined ? propsEditingGoodsIdx : internalEditingGoodsIdx;
  const setEditingGoodsIdx = propsSetEditingGoodsIdx ?? setInternalEditingGoodsIdx;

  const handleDraftGoodsChange = (field: keyof CustomerOrderGoodsItem, value: any) => {
    setDraftGoodsItem((curr) => {
      const updated = { ...curr, [field]: value };
      const q = Number(updated.quantity) || 0;
      if (field === "quantity" || field === "kgPerQty") {
        const k = Number(updated.kgPerQty) || 0;
        if (q > 0 && k > 0) {
          updated.totalKg = String(roundKg(q * k));
          updated.grossWeight = updated.totalKg;
        }
        // TOTAL tare follows the per-unit tare when one is given
        const perUnit = Number(updated.emptyKgPerUnit) || 0;
        if (perUnit > 0) updated.emptyWeight = String(roundKg(q * perUnit));
      }
      if (field === "emptyKgPerUnit") {
        const perUnit = Number(value) || 0;
        updated.emptyWeight = perUnit > 0 && q > 0 ? String(roundKg(q * perUnit)) : "";
      }
      if (field === "emptyWeight") {
        const total = Number(value) || 0;
        updated.emptyKgPerUnit = total > 0 && q > 0 ? String(roundKg(total / q, 4)) : "";
      }
      if (field === "grossWeight") updated.totalKg = String(Number(value) || 0);
      const gross = Number(updated.grossWeight || updated.totalKg) || 0;
      const tare = Number(updated.emptyWeight) || 0;
      updated.netWeight = gross > 0 ? String(roundKg(Math.max(0, gross - tare))) : "";
      return updated;
    });
  };

  const handleGoodsPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setDraftGoodsItem((c) => ({
        ...c,
        photoUrl: dataUrl,
        photoName: file.name
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDraftGoods = () => {
    if (!draftGoodsItem.goodsName && !draftGoodsItem.goodsId) {
      alert(tt("enter_goods_name", "Please select or enter Goods Name"));
      return;
    }
    if (!draftGoodsItem.warehouseName || (draftGoodsItem.warehouseSourceType === "cross_stuffing" && (!draftGoodsItem.crossStuffing || stuffingMissing(draftGoodsItem.crossStuffing).length > 0))) {
      alert(tt("err_goods_place", "Choose the warehouse or complete the cross-stuffing first."));
      return;
    }
    const w = goodsWeights(draftGoodsItem);
    if (!(w.qty > 0)) {
      alert(tt("err_goods_qty", "Enter a quantity greater than 0."));
      return;
    }
    if (!(w.gross > 0)) {
      alert(tt("err_goods_gross", "Enter the gross weight (KG)."));
      return;
    }
    if (w.tare > w.gross) {
      alert(tt("err_goods_tare", "Total empty / tare weight cannot exceed the gross weight."));
      return;
    }

    // Exactly what the user entered — no "1 bag / 50 kg" fallback. (Legacy price fields, if this row
    // had them, ride along untouched via the spread; shipping cargo no longer edits or shows them.)
    const itemToSave: CustomerOrderGoodsItem = {
      ...draftGoodsItem,
      quantity: String(w.qty),
      totalKg: String(w.gross),
      grossWeight: String(w.gross),
      emptyWeight: String(w.tare),
      netWeight: String(roundKg(w.net)),
      qualityReport: draftGoodsItem.qualityReport || ""
    };

    setFormData((current) => {
      let updatedItems = [...(current.goods_items || [])];
      if (editingGoodsIdx !== null && editingGoodsIdx >= 0 && editingGoodsIdx < updatedItems.length) {
        updatedItems[editingGoodsIdx] = itemToSave;
      } else {
        // Replace empty default item if it's the only one
        if (updatedItems.length === 1 && !updatedItems[0].goodsName && !updatedItems[0].goodsId) {
          updatedItems = [itemToSave];
        } else {
          updatedItems.push(itemToSave);
        }
      }
      const totalQty = updatedItems.reduce((sum, g) => sum + (Number(g.quantity) || 0), 0);
      const totalGrossKg = updatedItems.reduce((sum, g) => sum + (Number(g.grossWeight || g.totalKg) || 0), 0);
      const totalEmptyKg = updatedItems.reduce((sum, g) => sum + (Number(g.emptyWeight) || 0), 0);
      const totalNetKg = updatedItems.reduce((sum, g) => sum + goodsWeights(g).net, 0);
      const first = updatedItems[0];
      return {
        ...current,
        goods_items: updatedItems,
        goods_id: first?.goodsId || "",
        goods_name: updatedItems.map((g) => g.goodsName).filter(Boolean).join(", "),
        goods_unit: first?.unit || "Bags",
        goods_quantity: String(totalQty),
        goods_gross_weight: String(roundKg(totalGrossKg)),
        goods_empty_weight: String(roundKg(totalEmptyKg)),
        goods_net_weight: String(roundKg(totalNetKg))
      };
    });

    setDraftGoodsItem(defaultGoodsItem());
    setEditingGoodsIdx(null);
  };

  const handleEditGoodsRow = (idx: number) => {
    const item = formData.goods_items?.[idx];
    if (!item) return;
    setDraftGoodsItem({ ...item });
    setEditingGoodsIdx(idx);
    selectSub("1C");
  };

  const handleCancelEditGoods = () => {
    setDraftGoodsItem(defaultGoodsItem());
    setEditingGoodsIdx(null);
  };

  const addGoodsItem = () => {
    setDraftGoodsItem(defaultGoodsItem());
    setEditingGoodsIdx(null);
  };

  const removeGoodsItem = (idx: number) => {
    setFormData((current) => {
      const filtered = (current.goods_items || []).filter((_, i) => i !== idx);
      const items = filtered.length > 0 ? filtered : [defaultGoodsItem()];
      const first = items[0];
      const totalQty = items.reduce((sum, g) => sum + (Number(g.quantity) || 0), 0);
      const totalGrossKg = items.reduce((sum, g) => sum + (Number(g.grossWeight || g.totalKg) || 0), 0);
      const totalEmptyKg = items.reduce((sum, g) => sum + (Number(g.emptyWeight) || 0), 0);
      const totalNetKg = items.reduce((sum, g) => sum + goodsWeights(g).net, 0);

      return {
        ...current,
        goods_items: items,
        goods_id: first?.goodsId || "",
        goods_name: items.map((g) => g.goodsName).filter(Boolean).join(", "),
        goods_unit: first?.unit || "Bags",
        goods_quantity: String(totalQty),
        goods_gross_weight: String(roundKg(totalGrossKg)),
        goods_empty_weight: String(roundKg(totalEmptyKg)),
        goods_net_weight: String(roundKg(totalNetKg))
      };
    });
    if (editingGoodsIdx === idx) {
      setDraftGoodsItem(defaultGoodsItem());
      setEditingGoodsIdx(null);
    }
  };

  // Totals calculations
  const totalGoodsQuantity = useMemo(
    () => (formData.goods_items || []).reduce((sum, g) => sum + (Number(g.quantity) || 0), 0),
    [formData.goods_items]
  );
  const totalGoodsGrossKg = useMemo(
    () => (formData.goods_items || []).reduce((sum, g) => sum + (Number(g.grossWeight || g.totalKg) || 0), 0),
    [formData.goods_items]
  );
  const totalGoodsEmptyKg = useMemo(
    () => (formData.goods_items || []).reduce((sum, g) => sum + (Number(g.emptyWeight) || 0), 0),
    [formData.goods_items]
  );
  const totalGoodsNetKg = useMemo(
    () => (formData.goods_items || []).reduce((sum, g) => sum + goodsWeights(g).net, 0),
    [formData.goods_items]
  );
  const totalGoodsGrossMt = useMemo(() => (totalGoodsGrossKg / 1000).toFixed(2), [totalGoodsGrossKg]);
  const totalGoodsNetMt = useMemo(() => (totalGoodsNetKg / 1000).toFixed(2), [totalGoodsNetKg]);

  const selectSub = (sub: "1A" | "1B" | "1C") => {
    if (onSelectSubStep) {
      onSelectSubStep(sub);
    } else {
      setStep1SubStep(sub);
    }
  };

  // Locations offered in a dropdown: ONLY those of the chosen country and of the chosen transport
  // mode (sea ports for Sea, border points for Road, airports for Air). The value already saved on the
  // order stays selectable even if it falls outside the filter, so reopening never loses data.
  const portsFor = (countryId: string, keepId?: string): PortRow[] => {
    const kind = portKindForMode(formData.transport_mode);
    let list = ports.filter((p) => (!countryId || p.country_id === countryId) && (!kind || !p.transport_type || p.transport_type === kind));
    if (keepId && !list.some((p) => p.id === keepId)) {
      const kept = ports.find((p) => p.id === keepId);
      if (kept) list = [kept, ...list];
    }
    return list;
  };
  const locLabel = (role: "loading" | "entry" | "exit" | "discharge") => locationRoleLabel(lang, role, formData.transport_mode);
  const arrivedAtEntry = formData.movement_type === "import" && formData.import_scenario === "arrived_at_entry";

  // What is still to be done in 1B / 1C — shown to the user the stage was assigned to.
  const remaining1B = (): string[] => {
    if (activeOrder?.status === "truck_confirmed" || activeOrder?.status === "completed") return [];
    const out: string[] = [];
    if (!formData.truck_number || isTruckPlaceholder(formData.truck_number)) out.push(tt("asg_rem_truck", "Select or enter the truck"));
    if (formData.truck_assignment_mode !== "later" && (!String(formData.truck_driver_name || "").trim() || !String(formData.truck_driver_mobile || "").trim())) {
      out.push(tt("asg_rem_driver", "Driver name and mobile number"));
    }
    out.push(tt("asg_rem_confirm_truck", "Confirm the truck"));
    return out;
  };
  const remaining1C = (): string[] => {
    if (activeOrder?.status === "completed") return [];
    const out: string[] = [];
    if (!(formData.goods_items || []).some((g) => String(g.goodsName || "").trim())) out.push(tt("asg_rem_goods", "Add the goods (name, quantity, weights)"));
    out.push(tt("asg_rem_complete_goods", "Complete goods entry"));
    return out;
  };
  const truckLegLabel = (() => {
    const i = resolveTruckLegIndex(formData.legs, formData.truck_leg_no);
    const l: any = i >= 0 ? formData.legs[i] : null;
    return l ? `${tt("leg_word", "Leg")} ${l.legNo}: ${l.fromLocationText || l.fromCountryName || "—"} ${["ur", "ar", "fa", "ps"].includes(lang) ? "←" : "→"} ${l.toLocationText || l.toCountryName || "—"}` : null;
  })();

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* ========================================================================= */}
      {/* 1A — CUSTOMER ACCOUNT, MOVEMENT TYPE & SEQUENCED MULTI-LEG ROUTE          */}
      {/* ========================================================================= */}
      {step1SubStep === "1A" && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* ========================================================================= */}
          {/* SUB-SECTION 1: BASIC INFORMATION                                         */}
          {/* ========================================================================= */}
          {e1SubSection === 1 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* 1. ORDER TYPE AND CUSTOMER */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="min-w-0">
                  <span className="mb-1.5 flex h-5 items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200"><span className="grid h-5 w-5 place-items-center rounded-full bg-blue-700 text-[11px] text-white">1</span>{tt("order_type", "Order Type")} *</span>
                  <CustomerOrderTypeSelect
                    lang={lang}
                    operation={formData.operation_type || "import"}
                    value={orderType}
                    onChange={applyFlow}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  />
                </div>
                <div className="min-w-0">
                  <span className="mb-1.5 flex h-5 items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200"><span className="grid h-5 w-5 place-items-center rounded-full bg-blue-700 text-[11px] text-white">2</span>{tt("customer", "Customer")} *</span>
                  <div className="flex items-center gap-1.5">
                    <div className="min-w-0 flex-1" data-testid="order-customer">
                      <SearchSelect
                      label=""
                      value={formData.customer_id}
                      options={mergedCustomerOptions}
                      placeholder={tt("select_customer_account_ph", "Select Customer (e.g. Sample Customer)...")}
                      onValueChange={handleCustomerSelection}
                      disabled={loading}
                      searchPlaceholder="Search customer by name, code or mobile..."
                      emptyLabel="No matching customers found"
                      createButtonPlacement="inside"
                      createLabel={t(lang, "customers.add_new_customer", "+ Add New Customer")}
                      onCreateNew={() => setQuickCustomerModalOpen(true)}
                    />
                    </div>
                    <button type="button" onClick={() => setViewCustomerModalOpen(true)} disabled={!formData.customer_id} aria-label={tt("view_customer_details", "View Customer Details")} title={tt("view_customer_details", "View Customer Details")}
                      className="grid h-10 w-9 shrink-0 place-items-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-40 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300">
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {orderType && (
                  <div className="min-w-0">
                    <span className="mb-1.5 flex h-5 items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200"><span className="grid h-5 w-5 place-items-center rounded-full bg-blue-700 text-[11px] text-white">3</span>{tt("transport_mode_star", "Transport Mode")} *</span><button type="button" onClick={() => setTypesOpen(true)} data-testid="open-loading-types" className="text-[11px] font-bold text-blue-700 hover:underline dark:text-blue-300">{tt("open_loading_types", "Loading Types Master")}</button></span>
                <ShipTypeField
                  form={orderShipForm(formData)}
                  allow={shipTypeFits(flowRule.transit)}
                  labelOf={(r) => orderShipTypeLabel(lang, flowRule.transit === "always" ? { ...r, transit: true } : r)}
                  onPick={(r) => handleShipTypePick(r)}
                  lang={lang}
                  testId="order-ship-type"
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                />
                  </div>
                )}
                {orderType && formData.customer_id && (
                  <div className="min-w-0"><span className="mb-1.5 flex h-5 items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200"><span className="grid h-5 w-5 place-items-center rounded-full bg-blue-700 text-[11px] text-white">4</span>{tt("customer_bill_q", "Customer Bill")}</span>{billChoice("customer", "", "h-10")}</div>
                )}
                {intermediateStages.length > 0 && (formData.ship_modes || []).length === 2 && (
                  <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2" data-testid="first-way">
                    {(formData.ship_modes as ShipType[]).map((first, i, both) => {
                      const on = ORDER_MODE[first] === formData.transport_mode;
                      return (
                        <button key={first} type="button" aria-pressed={on} onClick={() => { if (!on) handleShipTypePick(routeOf(orderShipForm(formData)), ORDER_MODE[first] as LegTransportMode); }}
                          className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${on ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200" : "border-slate-200 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:text-slate-300"}`}>
                          {transportModeLabel(lang, ORDER_MODE[first])}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />{transportModeLabel(lang, ORDER_MODE[both[1 - i]])}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {!orderType && (
                <p data-testid="choose-type-first" className="m-0 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  {tt("choose_type_first", "Choose the order type first. Its transport, loading and receiving fields open here.")}
                </p>
              )}

              {orderType && <>
              {/* 4. LOADING COUNTRY & ORIGIN LOGISTICS CARD */}
              <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-blue-100/80 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="h-7 w-7 rounded-xl bg-blue-100 dark:bg-blue-950/70 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold shrink-0">
                      <Upload className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {tt("loading_country_title", "Loading Country (Origin)")} *
                        </span>
                        {formData.loading_country_name && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 font-semibold text-[11px] whitespace-nowrap">
                            {formData.loading_country_name}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {tt("origin_overlay_sub", "Configure origin country, loading branch/location, loading date and exit border or port.")}
                      </p>
                    </div>
                  </div>
                  <button type="button" onClick={() => openMaster("loading", "locations", undefined, true)} data-testid="open-master-loading"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                    <span>{tt("open_route_master", "Loading & Receiving Master")}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Loading Country */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("loading_country_title", "Loading Country (Origin)")} *
                    </label>
                    <SearchSelect
                      label=""
                      value={formData.loading_country_id || ""}
                      options={countries.map((c) => ({ value: c.id, label: c.name }))}
                      placeholder={tt("select_loading_country", "Select Origin Country...")}
                      onValueChange={(id) => handleLoadingCountrySelect(id)}
                      createButtonPlacement="inside"
                      createLabel={tt("add_country_master", "+ New Country")}
                      onCreateNew={() => openMaster("loading", "countries")}
                    />
                  </div>

                  {/* Loading City / Location */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("loading_city_branch", "Loading City / Location")} *
                    </label>
                    <SearchSelect
                      label=""
                      value={formData.loading_place || formData.loading_city_name || ""}
                      options={[...new Set([formData.loading_place || formData.loading_city_name || "", ...loadingCities.map((c) => c.name)].filter(Boolean))].map((n) => ({ value: n, label: n }))}
                      disabled={!formData.loading_country_id}
                      placeholder={formData.loading_country_id ? tt("loading_city_branch", "Loading City / Location") : tt("select_country_first", "Select a country first")}
                      onValueChange={(val) => choosePlace("loading", val)}
                      onCreateWithSearch={(val) => choosePlace("loading", val.trim())}
                    />
                  </div>

                  {/* Loading Date */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("loading_date", "Loading Date")} *
                    </label>
                    <input
                      type="date"
                      value={formData.loading_date || ""}
                      onChange={(e) => setFormData((c) => ({ ...c, loading_date: e.target.value }))}
                      className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                {/* Location Master pickers: border / port, gate, customs office */}
                  <div>
                    <LocationPicker
                      countryId={formData.loading_country_id}
                      transportMode={formData.transport_mode || "by_road"}
                      value={formData.transport_mode === "by_sea" ? formData.loading_port_id : formData.exit_border_port_id}
                      label={`${formData.transport_mode === "by_sea" ? tt("loading_port_lbl", "Loading Port") : tt("exit_border_port_lbl", "Exit Border / Point")} *`}
                      onChange={pickExitPoint}
                      refreshKey={masterVersion}
                      onAddNew={() => openMaster("loading", "locations")}
                    />
                  </div>

                  <div>
                    <GatePicker
                      locationId={formData.transport_mode === "by_sea" ? formData.loading_port_id : formData.exit_border_port_id}
                      locationName={formData.transport_mode === "by_sea" ? formData.loading_port_name : formData.exit_border_port_name}
                      value={formData.loading_gate_id}
                      label={tt("exit_gate_terminal", "Exit Gate / Terminal")}
                      refreshKey={masterVersion}
                      autoPickOnly
                      onAddNew={() => openMaster("loading", "terminals")}
                      onChange={(gid, gnm) => {
                        setFormData((c) => ({ ...c, loading_gate_id: gid, loading_gate_name: gnm }));
                      }}
                    />
                  </div>

                  <div>
                    <CustomsOfficePicker
                      countryId={formData.loading_country_id}
                      locationId={formData.transport_mode === "by_sea" ? formData.loading_port_id : formData.exit_border_port_id}
                      locationName={formData.transport_mode === "by_sea" ? formData.loading_port_name : formData.exit_border_port_name}
                      value={formData.loading_customs_office_id}
                      label={t(lang, "com.linked_customs_office", "Linked Customs Office")}
                      onChange={(cid, coffice) => {
                        const offName = coffice?.office_name || coffice?.office_code || "";
                        setFormData((c) => ({
                          ...c,
                          loading_customs_office_id: cid,
                          loading_customs_name: offName || c.loading_customs_name
                        }));
                      }}
                    />
                  </div>
                </div>

                <CustomerOrderCustomsRow
                  lang={lang}
                  title={tt("loading_customs_work", "Loading customs work")}
                  required={formData.loading_customs_required !== false}
                  office={customsOffice("loading")}
                  routeCountryId={formData.loading_country_id}
                  lists={officeLists}
                  onRequired={(on) => setFormData((c) => ({ ...c, loading_customs_required: on }))}
                  onOffice={(w) => setCustomsOffice("loading", w)}
                  testId="customs-loading"
                  save={officeSave("loading")}
                  customsForm={customsFormOf("loading")}
                >{billChoice("loading")}</CustomerOrderCustomsRow>
              </div>

              {/* 5. TRANSIT COUNTRIES, IN TRAVEL ORDER */}
              {flowRule.transit !== "never" && <CustomerOrderTransitCard
                reExport={flowRule.stage === "re_export"}
                lang={lang}
                stages={intermediateStages}
                firstMode={formData.transport_mode || "by_road"}
                countries={countries}
                lists={officeLists}
                billChoice={(st) => billChoice(`stage-${st.id}`)}
                saveOf={(st) => officeSave(`stage-${st.id}`)}
                customsForm={(st) => customsFormOf(`stage-${st.id}`)}
                locked={flowRule.transit === "always"}
                onToggle={(on) => { if (on !== intermediateStages.length > 0) { applyStages(on ? [blankStage()] : []); clearEntryPoint(); } }}
                onAdd={() => { handleAddIntermediateCountry(); clearEntryPoint(); }}
                onRemove={(i) => { handleRemoveIntermediateCountry(i); clearEntryPoint(); }}
                onChange={handleUpdateIntermediateStage}
                masterVersion={masterVersion}
                onOpenMaster={(i, tab, field) => openMaster(i, tab, field)}
              />}

              {/* 6. RECEIVING COUNTRY & DESTINATION LOGISTICS CARD */}
              <div className="rounded-2xl border border-purple-200 dark:border-purple-900/60 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-purple-100/80 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="h-7 w-7 rounded-xl bg-purple-100 dark:bg-purple-950/70 flex items-center justify-center text-purple-600 dark:text-purple-400 font-bold shrink-0">
                      <Download className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {tt("receiving_country_title", "Receiving Country (Destination)")} *
                        </span>
                        {formData.receiving_country_name && (
                          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/80 dark:text-purple-300 font-semibold text-[11px] whitespace-nowrap">
                            {formData.receiving_country_name}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {tt("dest_overlay_sub", "Configure destination country, receiving branch/location, receiving date and entry border or port.")}
                      </p>
                    </div>
                  </div>
                  <button type="button" onClick={() => openMaster("receiving", "locations", undefined, true)} data-testid="open-master-receiving"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                    <span>{tt("open_route_master", "Loading & Receiving Master")}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Receiving Country */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("receiving_country_title", "Receiving Country (Destination)")} *
                    </label>
                    <SearchSelect
                      label=""
                      value={formData.receiving_country_id || ""}
                      options={countries.map((c) => ({ value: c.id, label: c.name }))}
                      placeholder={tt("select_dest_country", "Select Destination Country...")}
                      onValueChange={(id) => handleReceivingCountrySelect(id)}
                      createButtonPlacement="inside"
                      createLabel={tt("add_country_master", "+ New Country")}
                      onCreateNew={() => openMaster("receiving", "countries")}
                    />
                  </div>

                  {/* Receiving City / Location */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("receiving_city_branch", "Receiving City / Location")} *
                    </label>
                    <SearchSelect
                      label=""
                      value={formData.receiving_place || formData.receiving_city_name || ""}
                      options={[...new Set([formData.receiving_place || formData.receiving_city_name || "", ...receivingCities.map((c) => c.name)].filter(Boolean))].map((n) => ({ value: n, label: n }))}
                      disabled={!formData.receiving_country_id}
                      placeholder={formData.receiving_country_id ? tt("receiving_city_branch", "Receiving City / Location") : tt("select_country_first", "Select a country first")}
                      onValueChange={(val) => choosePlace("receiving", val)}
                      onCreateWithSearch={(val) => choosePlace("receiving", val.trim())}
                    />
                  </div>

                  {/* Receiving Date */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {tt("receiving_date", "Receiving Date")} *
                    </label>
                    <input
                      type="date"
                      value={formData.receiving_date || ""}
                      onChange={(e) => setFormData((c) => ({ ...c, receiving_date: e.target.value }))}
                      className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                {/* Location Master pickers: border / port, gate, customs office */}
                  <div>
                    <LocationPicker
                      countryId={formData.receiving_country_id}
                      transportMode={arrivalMode}
                      value={arrivalMode === "by_sea" ? formData.destination_port_id : formData.entry_border_port_id}
                      label={`${arrivalMode === "by_sea" ? tt("dest_port_lbl", "Destination Port") : tt("entry_border_port_lbl", "Entry Border / Point")} *`}
                      onChange={pickEntryPoint}
                      refreshKey={masterVersion}
                      onAddNew={() => openMaster("receiving", "locations")}
                    />
                  </div>

                  <div>
                    <GatePicker
                      locationId={arrivalMode === "by_sea" ? formData.destination_port_id : formData.entry_border_port_id}
                      locationName={arrivalMode === "by_sea" ? formData.destination_port_name : formData.entry_border_port_name}
                      value={formData.receiving_gate_id}
                      label={t(lang, "com.entry_gate", "Entry Gate / Terminal")}
                      refreshKey={masterVersion}
                      autoPickOnly
                      onAddNew={() => openMaster("receiving", "terminals")}
                      onChange={(gid, gnm) => {
                        setFormData((c) => ({ ...c, receiving_gate_id: gid, receiving_gate_name: gnm }));
                      }}
                    />
                  </div>

                  <div>
                    <CustomsOfficePicker
                      countryId={formData.receiving_country_id}
                      locationId={arrivalMode === "by_sea" ? formData.destination_port_id : formData.entry_border_port_id}
                      locationName={arrivalMode === "by_sea" ? formData.destination_port_name : formData.entry_border_port_name}
                      value={formData.receiving_customs_office_id}
                      label={t(lang, "com.linked_customs_office", "Linked Customs Office")}
                      onChange={(cid, coffice) => {
                        const offName = coffice?.office_name || coffice?.office_code || "";
                        setFormData((c) => ({
                          ...c,
                          receiving_customs_office_id: cid,
                          receiving_customs_name: offName || c.receiving_customs_name
                        }));
                      }}
                    />
                  </div>
                </div>

                <CustomerOrderCustomsRow
                  lang={lang}
                  title={tt("receiving_customs_work", "Receiving customs work")}
                  required={formData.receiving_customs_required !== false}
                  office={customsOffice("receiving")}
                  routeCountryId={formData.receiving_country_id}
                  lists={officeLists}
                  onRequired={(on) => setFormData((c) => ({ ...c, receiving_customs_required: on }))}
                  onOffice={(w) => setCustomsOffice("receiving", w)}
                  testId="customs-receiving"
                  save={officeSave("receiving")}
                  customsForm={customsFormOf("receiving")}
                >{billChoice("receiving")}</CustomerOrderCustomsRow>
              </div>

              {/* 7. FINAL DESTINATION inside the receiving country */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900 shadow-2xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              <Flag className="h-4 w-4 text-emerald-600" />
              <span>{tt("final_destination_title", "Final Destination & Delivery Location")}</span>
              {formData.receiving_country_name && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">{formData.receiving_country_name}</span>}
            </div>
              <button type="button" onClick={() => setLocationsOpen(true)} data-testid="open-location-management"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                <span>{tt("open_location_management", "Location Management")}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Country → State → District → City from the shared Location Management master (names kept for reports) */}
              <div className="sm:col-span-2" data-testid="customer-order-final-destination">
                <LocationHierarchySelect
                  key={`final-destination-${masterVersion}`}
                  lang={lang as never}
                  showDistrict={false}
                  allowManageLink={false}
                  besideCity={(
                    <label className="block space-y-1.5">
                      <span className="block pt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">{tt("city_code", "City Code")}</span>
                      <input readOnly data-testid="final-city-code" value={formData.final_destination_city_code || ""} placeholder={tt("city_code_auto", "Comes with the city")}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
                    </label>
                  )}
                  value={{
                    countryId: formData.receiving_country_id || "",
                    stateProvinceId: formData.final_destination_state_province_id || "",
                    districtId: "",
                    cityId: formData.final_destination_city_id || ""
                  }}
                  onChange={(v, meta) => {
                    // the final destination lies in the receiving country: one choice for both
                    if (v.countryId !== formData.receiving_country_id) { handleReceivingCountrySelect(v.countryId, meta.country?.name); return; }
                    const cityName = v.cityId ? meta.city?.name || "" : "";
                    setFormData((c) => ({
                      ...c,
                      final_destination_country_id: v.countryId,
                      final_destination_country_name: c.receiving_country_name,
                      final_destination_state_province_id: v.stateProvinceId,
                      final_destination_state: v.stateProvinceId ? meta.state?.name || "" : "",
                      final_destination_district_id: "",
                      final_destination_city_id: v.cityId,
                      final_destination_city: cityName,
                      final_destination_city_code: v.cityId ? meta.city?.code || "" : "",
                      destination_city: cityName
                    }));
                  }}
                />
              </div>

              {/* Full Delivery Address */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tt("full_delivery_address", "Full Delivery Address")}
                </label>
                <input
                  type="text"
                  value={formData.final_destination_address || formData.final_delivery_location || ""}
                  onChange={(e) => setFormData((c) => ({ ...c, final_destination_address: e.target.value, final_delivery_location: e.target.value }))}
                  placeholder={tt("full_delivery_address", "Full Delivery Address")}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={formData.cargo_insurance} className="h-4 w-4 accent-blue-600"
                onChange={(e) => { const on = e.target.checked; setFormData((c) => ({ ...c, cargo_insurance: on, legs: (c.legs || []).map((l: any) => ({ ...l, insuranceRequired: on })) as RouteLeg[] })); }} />
              {tt("cargo_insurance_required", "Cargo insurance required")}
            </label>
            {formData.cargo_insurance && activeOrder?.id && (formData.legs || []).length > 0 && (
              <CustomerOrderInsurancePanel
                orderId={activeOrder.id}
                legs={(formData.legs || []).map((l: any) => ({ legNo: l.legNo }))}
                ledgers={accounts.map((a) => ({ id: a.id, name: a.name, code: a.code, currency: a.currency || undefined }))}
                lang={lang}
              />
            )}
          </div>

              </>}

              {showMissing && missingPoints.length > 0 && (
                <div role="alert" data-testid="missing-points" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                  <p className="font-bold">{tt("err_still_missing", "Still missing before saving")}</p>
                  <ul className="mt-1 list-disc ps-5 font-semibold">{missingPoints.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}

              {/* Section 1 Navigation: Next to Section 2 */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onSaveDraft}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs transition cursor-pointer"
                >
                  <Save className="h-4 w-4 text-emerald-600" />
                  <span>{tt("save_draft_btn", "Save Draft")}</span>
                </button>

                <button
                  type="button"
                  disabled={saving} data-testid="save-next"
                  onClick={() => { if (missingPoints.length) setShowMissing(true); else onSaveAndSend(); }}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-black text-white hover:bg-blue-700 shadow-md shadow-blue-600/25 transition cursor-pointer"
                >
                  <span>{tt("save_and_next", "Save & Next")}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SUB-SECTION 2: ROUTE AND CUSTOMER DETAILS                                 */}
          {/* ========================================================================= */}
          {e1SubSection === 2 && (
            <div className="space-y-4">
              <CustomerOrderSendPanel
                lang={lang}
                stage="truck"
                countries={countries}
                countryBranches={countryBranches || []}
                cityBranches={cityBranches || []}
                users={assignableUsers || []}
                currentUserName={currentUserName}
                busy={saving}
                sent={formData.sent_to?.truck}
                onMyself={() => onAdvanceToStep2()}
                onSend={(target) => onSend("truck", target)}
              />
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setE1SubSection(1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                  <span>{tt("prev_customer_route", "Previous: Customer & Route")}</span>
                </button>
                <button type="button" onClick={onSaveDraft} disabled={saving} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Save className="h-4 w-4 text-emerald-600" />
                  <span>{tt("save_draft_btn", "Save Draft")}</span>
                </button>
              </div>
            </div>
          )}

          {locationsOpen && (
            <SimpleModal title={tt("open_location_management", "Location Management")} onClose={closeLocations} className="max-w-7xl">
              <React.Suspense fallback={null}><LocationManagementWizard activeTab="country" /></React.Suspense>
            </SimpleModal>
          )}
          {typesOpen && (
            <SimpleModal title={tt("open_loading_types", "Loading Types Master")} onClose={() => setTypesOpen(false)} className="max-w-5xl">
              <React.Suspense fallback={null}><LoadingTypesManager /></React.Suspense>
            </SimpleModal>
          )}
          {masterFor && (
            <React.Suspense fallback={null}>
              <RouteMasterWindow lang={lang} start={masterFor.start} onClose={closeMaster} />
            </React.Suspense>
          )}

          {/* OVERLAY PANEL 1: LOADING COUNTRY & ORIGIN LOGISTICS */}
          <SimpleModal
            isOpen={isOriginOverlayOpen}
            onClose={() => setIsOriginOverlayOpen(false)}
            title={
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-blue-600" />
                <span>{tt("origin_overlay_title", "Loading Country & Origin Logistics Details")}</span>
              </div>
            }
          >
            <div className="space-y-4 p-1 text-xs text-left">
              <p className="text-slate-500 text-[11px]">
                {tt("origin_overlay_sub", "Configure origin country, loading branch/location, loading date and exit border or port.")}
              </p>

              {/* 1. Country */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tt("country_of_origin", "Country of Origin")} *
                </label>
                <select
                  value={formData.loading_country_id || ""}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const cName = countries.find((c) => c.id === cId)?.name || "";
                    setFormData((c) => ({ ...c, loading_country_id: cId, loading_country_name: cName }));
                    handleLoadingCountryChange(cId);
                    rebuildRouteFromCurrentState(routingMode, intermediateStages, { loadingCountryId: cId, loadingCountryName: cName });
                  }}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">{tt("select_country", "Select country...")}</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* 2. Loading Branch / Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("loading_branch", "Loading Branch (Filtered by Country)")}
                  </label>
                  <select
                    value={formData.loading_customs_branch_id || ""}
                    onChange={(e) => {
                      const bId = e.target.value;
                      const bName = (countryBranches || []).find((b) => b.id === bId)?.name || (cityBranches || []).find((b) => b.id === bId)?.name || "";
                      setFormData((c) => ({
                        ...c,
                        loading_customs_branch_id: bId,
                        loading_customs_branch_name: bName,
                        loading_place: bName || c.loading_place
                      }));
                      rebuildRouteFromCurrentState(routingMode, intermediateStages, { loadingLoc: bName || formData.loading_place });
                    }}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="">{tt("select_branch", "Select branch...")}</option>
                    {getBranchesForCountry(formData.loading_country_id).map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("loading_location_place", "Loading Location / Warehouse")} *
                  </label>
                  <input
                    type="text"
                    value={formData.loading_place || formData.loading_source_name || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData((c) => ({ ...c, loading_place: val, loading_source_name: val }));
                    }}
                    placeholder="e.g. Kandahar Warehouse"
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              {/* 3. Loading Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tt("loading_date", "Loading Date")} *
                </label>
                <input
                  type="date"
                  value={formData.loading_date || formData.planned_dispatch_date || ""}
                  onChange={(e) => setFormData((c) => ({ ...c, loading_date: e.target.value, planned_dispatch_date: e.target.value }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              {/* 4. Exit Point Type & 5. Corresponding Port / Border */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850 p-3 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("exit_point_type", "Exit Point Type")} *
                  </label>
                  <div className="inline-flex w-full rounded-xl bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setFormData((c) => ({ ...c, exit_point_type: "border" }))}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        (formData.exit_point_type || "border") === "border"
                          ? "bg-blue-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5 inline mr-1" />
                      {tt("exit_border", "Exit Border")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData((c) => ({ ...c, exit_point_type: "port" }))}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        formData.exit_point_type === "port"
                          ? "bg-blue-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <Ship className="h-3.5 w-3.5 inline mr-1" />
                      {tt("exit_port", "Exit Port")}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {formData.exit_point_type === "port"
                      ? tt("corresponding_port", "Corresponding Exit Port")
                      : tt("corresponding_border", "Corresponding Exit Border")} *
                  </label>
                  {formData.exit_point_type === "port" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={formData.loading_port_id || ""}
                        onChange={(e) => {
                          const pId = e.target.value;
                          const pName = ports.find((p) => p.id === pId)?.port_name || "";
                          setFormData((c) => ({
                            ...c,
                            loading_port_id: pId,
                            loading_port_name: pName,
                            exit_border_port_name: pName,
                            exit_border_port_id: pId
                          }));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                      >
                        <option value="">{tt("select_port", "Select port...")}</option>
                        {getPortsForCountry(formData.loading_country_id).map((p) => (
                          <option key={p.id} value={p.id}>{p.port_name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={formData.exit_border_port_name || ""}
                        onChange={(e) => setFormData((c) => ({ ...c, exit_border_port_name: e.target.value, loading_port_name: e.target.value }))}
                        placeholder={tt("corresponding_port", "Corresponding Exit Port")}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={formData.exit_border_port_id || ""}
                        onChange={(e) => {
                          const bId = e.target.value;
                          const bList = getBordersForCountry(formData.loading_country_id, formData.loading_country_name);
                          const bItem = bList.find((b) => b.id === bId || b.name === bId);
                          const bName = bItem?.name || bId;
                          setFormData((c) => ({
                            ...c,
                            exit_border_port_id: bItem?.id || "",
                            exit_border_port_name: bName,
                            loading_port_name: bName
                          }));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                      >
                        <option value="">{tt("select_border", "Select border...")}</option>
                        {getBordersForCountry(formData.loading_country_id, formData.loading_country_name).map((b) => (
                          <option key={b.id || b.name} value={b.id || b.name}>{b.name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={formData.exit_border_port_name || ""}
                        onChange={(e) => setFormData((c) => ({ ...c, exit_border_port_name: e.target.value, loading_port_name: e.target.value }))}
                        placeholder={tt("corresponding_border", "Corresponding Exit Border")}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsOriginOverlayOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  {tt("cancel_btn", "Cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rebuildRouteFromCurrentState(routingMode, intermediateStages);
                    setIsOriginOverlayOpen(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-xs transition"
                >
                  {tt("apply_close_btn", "Apply & Close")}
                </button>
              </div>
            </div>
          </SimpleModal>

          {/* OVERLAY PANEL 2: RECEIVING COUNTRY & DESTINATION LOGISTICS */}
          <SimpleModal
            isOpen={isDestinationOverlayOpen}
            onClose={() => setIsDestinationOverlayOpen(false)}
            title={
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-purple-600" />
                <span>{tt("dest_overlay_title", "Receiving Country & Destination Logistics Details")}</span>
              </div>
            }
          >
            <div className="space-y-4 p-1 text-xs text-left">
              <p className="text-slate-500 text-[11px]">
                {tt("dest_overlay_sub", "Configure destination country, receiving branch/location, arrival date and entry border or port.")}
              </p>

              {/* 1. Destination Country */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tt("receiving_country", "Receiving Country (Destination)")} *
                </label>
                <select
                  value={formData.receiving_country_id || ""}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const cName = countries.find((c) => c.id === cId)?.name || "";
                    setFormData((c) => ({ ...c, receiving_country_id: cId, receiving_country_name: cName }));
                    handleReceivingCountryChange(cId);
                    rebuildRouteFromCurrentState(routingMode, intermediateStages, { receivingCountryId: cId, receivingCountryName: cName });
                  }}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                >
                  <option value="">{tt("select_country", "Select country...")}</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* 2. Receiving Branch / Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("receiving_branch", "Receiving Branch (Filtered by Country)")}
                  </label>
                  <select
                    value={formData.receiving_customs_branch_id || ""}
                    onChange={(e) => {
                      const bId = e.target.value;
                      const bName = (countryBranches || []).find((b) => b.id === bId)?.name || (cityBranches || []).find((b) => b.id === bId)?.name || "";
                      setFormData((c) => ({
                        ...c,
                        receiving_customs_branch_id: bId,
                        receiving_customs_branch_name: bName,
                        receiving_place: bName || c.receiving_place
                      }));
                      rebuildRouteFromCurrentState(routingMode, intermediateStages, { receivingLoc: bName || formData.receiving_place });
                    }}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                  >
                    <option value="">{tt("select_branch", "Select branch...")}</option>
                    {getBranchesForCountry(formData.receiving_country_id).map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("receiving_location_place", "Receiving Location / Warehouse")} *
                  </label>
                  <input
                    type="text"
                    value={formData.receiving_place || formData.destination_city || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData((c) => ({ ...c, receiving_place: val, destination_city: val }));
                    }}
                    placeholder="e.g. Chaman Warehouse"
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                  />
                </div>
              </div>

              {/* 3. Entry Point Type & 4. Corresponding Port / Border */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850 p-3 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {tt("entry_point_type", "Entry Point Type")} *
                  </label>
                  <div className="inline-flex w-full rounded-xl bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setFormData((c) => ({ ...c, entry_point_type: "border" }))}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        (formData.entry_point_type || "border") === "border"
                          ? "bg-purple-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5 inline mr-1" />
                      {tt("entry_border", "Entry Border")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData((c) => ({ ...c, entry_point_type: "port" }))}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        formData.entry_point_type === "port"
                          ? "bg-purple-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <Ship className="h-3.5 w-3.5 inline mr-1" />
                      {tt("entry_port", "Entry Port")}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {formData.entry_point_type === "port"
                      ? tt("corresponding_entry_port", "Corresponding Entry Port")
                      : tt("corresponding_entry_border", "Corresponding Entry Border")} *
                  </label>
                  {formData.entry_point_type === "port" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={formData.destination_port_id || ""}
                        onChange={(e) => {
                          const pId = e.target.value;
                          const pName = ports.find((p) => p.id === pId)?.port_name || "";
                          setFormData((c) => ({
                            ...c,
                            destination_port_id: pId,
                            destination_port_name: pName,
                            entry_border_port_name: pName,
                            entry_border_port_id: pId
                          }));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                      >
                        <option value="">{tt("select_port", "Select port...")}</option>
                        {getPortsForCountry(formData.receiving_country_id).map((p) => (
                          <option key={p.id} value={p.id}>{p.port_name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={formData.entry_border_port_name || ""}
                        onChange={(e) => setFormData((c) => ({ ...c, entry_border_port_name: e.target.value, destination_port_name: e.target.value }))}
                        placeholder={tt("corresponding_entry_port", "Corresponding Entry Port")}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={formData.entry_border_port_id || ""}
                        onChange={(e) => {
                          const bId = e.target.value;
                          const bList = getBordersForCountry(formData.receiving_country_id, formData.receiving_country_name);
                          const bItem = bList.find((b) => b.id === bId || b.name === bId);
                          const bName = bItem?.name || bId;
                          setFormData((c) => ({
                            ...c,
                            entry_border_port_id: bItem?.id || "",
                            entry_border_port_name: bName,
                            destination_port_name: bName
                          }));
                        }}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20 cursor-pointer"
                      >
                        <option value="">{tt("select_border", "Select border...")}</option>
                        {getBordersForCountry(formData.receiving_country_id, formData.receiving_country_name).map((b) => (
                          <option key={b.id || b.name} value={b.id || b.name}>{b.name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={formData.entry_border_port_name || ""}
                        onChange={(e) => setFormData((c) => ({ ...c, entry_border_port_name: e.target.value, destination_port_name: e.target.value }))}
                        placeholder={tt("corresponding_entry_border", "Corresponding Entry Border")}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* 5. Receiving Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tt("receiving_date", "Receiving Date")} *
                </label>
                <input
                  type="date"
                  value={formData.receiving_date || formData.planned_arrival_date || ""}
                  onChange={(e) => setFormData((c) => ({ ...c, receiving_date: e.target.value, planned_arrival_date: e.target.value }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              {/* Modal Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsDestinationOverlayOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  {tt("cancel_btn", "Cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rebuildRouteFromCurrentState(routingMode, intermediateStages);
                    setIsDestinationOverlayOpen(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 shadow-xs transition"
                >
                  {tt("apply_close_btn", "Apply & Close")}
                </button>
              </div>
            </div>
          </SimpleModal>

                    {/* QUICK CUSTOMER MODAL */}
          <QuickCustomerModal
            open={quickCustomerModalOpen}
            onClose={() => setQuickCustomerModalOpen(false)}
            countries={countries}
            countryId={formData.loading_country_id || countries[0]?.id}
            onSaved={(newCust) => {
              setExtraCustomerOptions((prev) => [
                {
                  value: newCust.id,
                  label: `${newCust.name} (${newCust.code || "NEW"})`,
                  keywords: `${newCust.name} ${newCust.code || ""} ${newCust.mobile || ""}`
                },
                ...prev
              ]);
              setFormData((c) => ({
                ...c,
                customer_id: newCust.id,
                customer_name: newCust.name,
                customer_mobile: newCust.mobile || "",
                customer_email: newCust.email || "",
                customer_address: newCust.address || ""
              }));
            }}
          />

{/* VIEW CUSTOMER DETAILS MODAL */}
          <SimpleModal
            isOpen={viewCustomerModalOpen}
            onClose={() => setViewCustomerModalOpen(false)}
            title={tt("customer_profile_title", "Customer Profile Details")}
          >
            <div className="space-y-4 p-4 text-xs">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white font-black text-lg">
                  {(formData.customer_name || selectedCustomer?.customer_name || "C")[0]?.toUpperCase()}
                </span>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    {formData.customer_name || selectedCustomer?.customer_name || selectedAccount?.name || "—"}
                  </h3>
                  <p className="font-mono text-slate-500">
                    {selectedAccount?.code || selectedCustomer?.person_code || "—"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("mobile_phone", "Mobile / Phone")}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCustomer?.mobile || selectedCustomer?.phone || "—"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("email", "Email")}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCustomer?.email || "customer@example.com"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("country", "Country")}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCustomer?.country_name || "—"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("city", "City")}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCustomer?.city_name || "Quetta"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 col-span-2">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("address", "Address")}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedCustomer?.address || "—"}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 col-span-2">
                  <span className="text-slate-400 block text-[11px] uppercase font-bold">{tt("current_balance", "Current Balance")}</span>
                  <span className="font-bold text-emerald-600 text-sm">
                    {selectedAccount?.currency || "USD"} {Number(selectedAccount?.current_balance || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setViewCustomerModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold hover:bg-slate-300 transition"
                >
                  {tt("close", "Close")}
                </button>
              </div>
            </div>
          </SimpleModal>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1B — TRUCK / FLEET ASSIGNMENT & OPERATIONAL DATES                         */}
      {/* ========================================================================= */}
      {step1SubStep === "1B" && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <CustomerOrderAssignmentCard
            lang={lang}
            stage="1B"
            orderNo={formData.order_no || activeOrder?.order_no || ""}
            handover={(activeOrder as any)?.latest_handover ?? null}
            currentUserId={currentUserId}
            remaining={remaining1B()}
            legLabel={truckLegLabel}
            busy={Boolean(acceptBusy)}
            onAccept={() => onAcceptStage?.()}
          />
          {/* Truck / Fleet Section — Single Vehicle per Order */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-blue-600" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  {tt("transport_parts", "Trucks and Containers")}
                </span>
              </div>
            </div>

            <CustomerOrderTransportPlan lang={lang} form={formData} onChange={putCarrier}
              onChooseTruck={(key, mode) => { setTruckFor(key); if (mode === "hired") setExternalTruckOpen(true); else setFleetPickerOpen(true); }}
              billChoice={(p) => billChoice(p.key === mainPartKey(formData) ? "truck" : `truck:${p.key}`, p.carrier.truckNumber)} />
          </div>

          <CustomerOrderTempTruckModal
            open={tempTruckModalOpen}
            lang={lang}
            initial={{ truckNumber: isTruckPlaceholder(formData.truck_number) ? "" : formData.truck_number || "", driverName: formData.truck_driver_name || "", driverMobile: formData.truck_driver_mobile || "" }}
            onCancel={() => setTempTruckModalOpen(false)}
            onConfirm={(v) => {
              setFormData((c) => ({ ...c, truck_assignment_mode: "hired", truck_registration_type: "temporary", truck_id: "", truck_number: v.truckNumber, truck_driver_name: v.driverName, truck_driver_mobile: v.driverMobile }));
              setTempTruckModalOpen(false);
            }}
          />

          <CustomerOrderSendPanel
            lang={lang}
            stage="goods"
            countries={countries}
            countryBranches={countryBranches || []}
            cityBranches={cityBranches || []}
            users={assignableUsers || []}
            currentUserName={currentUserName}
            busy={saving}
            sent={formData.sent_to?.goods}
            onMyself={() => onConfirmTruckContinueMyself?.()}
            onSend={(target) => onSend("goods", target)}
          />

          {/* 1B Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectSub("1A")}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{tt("prev_send", "Previous")}</span>
              </button>

              {onReturnForCorrection && (
                <button
                  type="button"
                  onClick={() => onReturnForCorrection("1B")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 shadow-2xs transition"
                  title={tt("return_to_1a_title", "Return back to Stage 1A with mandatory correction reason")}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                  <span>{tt("return_for_correction", "Return for Correction")}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs transition"
              >
                <Save className="h-3.5 w-3.5 text-slate-500" />
                <span>{tt("save_draft", "Save Draft")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1C — GOODS ENTRY & LIVE MANIFEST BREAKDOWN                                 */}
      {/* ========================================================================= */}
      {step1SubStep === "1C" && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <CustomerOrderAssignmentCard
            lang={lang}
            stage="1C"
            orderNo={formData.order_no || activeOrder?.order_no || ""}
            handover={(activeOrder as any)?.latest_handover ?? null}
            currentUserId={currentUserId}
            remaining={remaining1C()}
            busy={Boolean(acceptBusy)}
            onAccept={() => onAcceptStage?.()}
          />
          {/* Multiple Goods Section with Save-to-Table & Live Compact Manifest */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Boxes className="h-4 w-4 text-emerald-600" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  {tt("goods_cargo_breakdown", "Goods & Cargo Breakdown")} ({(formData.goods_items || []).filter((g) => String(g.goodsName || "").trim()).length} {tt("items_cap", "Items")})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftGoodsItem(defaultGoodsItem());
                  setEditingGoodsIdx(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tt("new_goods_item", "+ New Goods Item")}</span>
              </button>
            </div>

            {/* Goods Entry / Edit Input Form */}
            <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/30 p-3 space-y-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[11px] font-black">
                    {editingGoodsIdx !== null ? editingGoodsIdx + 1 : (formData.goods_items || []).filter((g) => String(g.goodsName || "").trim()).length + 1}
                  </span>
                  <span>{editingGoodsIdx !== null ? tt("edit_goods_item_num", "Edit Goods Item #{n}").replace("{n}", String(editingGoodsIdx + 1)) : tt("add_goods_item", "Add Goods Item")}</span>
                </span>
                <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                  {tt("goods_entry_flexible_hint", "Complete cargo manifest with weights, warehouse, size, origin and pricing")}
                </span>
                {editingGoodsIdx !== null ? (
                  <button
                    type="button"
                    onClick={handleCancelEditGoods}
                    className="text-[11px] text-slate-500 hover:text-slate-700 dark:text-slate-400 underline font-medium"
                  >
                    {tt("cancel_edit_generic", "Cancel Edit")}
                  </button>
                ) : null}
              </div>

              {/* Where the goods are taken from: each choice opens only its own window */}
              <div className="space-y-1.5" data-testid="goods-place">
                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300"><Warehouse className="h-3.5 w-3.5 text-blue-600" />{tt("goods_from", "Warehouse / Cross-Stuffing")} *</span>
                  <select value={draftGoodsItem.warehouseName ? draftGoodsItem.warehouseSourceType : ""} onChange={(e) => e.target.value && setPlaceWindow(e.target.value as GoodsPlaceKind)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                    <option value="">{tt("goods_from_ph", "Select where the goods are")}</option>
                    <option value="company_warehouse">{tt("own_company_warehouse", "Company Warehouse")}</option>
                    <option value="customer_warehouse">{tt("customer_warehouse_label", "Customer Warehouse")}</option>
                    <option value="other">{tt("other_warehouse_label", "Other / 3rd-Party")}</option>
                    <option value="cross_stuffing">{tt("cross_stuffing_opt", "Cross-Stuffing (one vehicle to another)")}</option>
                  </select>
                </label>
                {draftGoodsItem.warehouseName && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">
                    <div className="min-w-0 break-words"><p className="m-0 font-bold text-slate-900 dark:text-white">{draftGoodsItem.warehouseName}</p>{draftGoodsItem.warehouseAddressText && <p className="m-0 mt-0.5 text-slate-500 dark:text-slate-400">{draftGoodsItem.warehouseAddressText}</p>}</div>
                    <button type="button" onClick={() => setPlaceWindow(draftGoodsItem.warehouseSourceType as GoodsPlaceKind)} className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-blue-700 dark:border-slate-700 dark:text-blue-300">{tt("change", "Change")}</button>
                  </div>
                )}
                {draftGoodsItem.warehouseName && billChoice(warehouseSlot(draftGoodsItem), draftGoodsItem.warehouseName)}
              </div>

              {/* Goods, its variation and packing: every list comes from the ERP masters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="contents">
                <CustomerOrderGoodsMaster lang={lang} goods={goodsMasterList || []} countries={countries} item={draftGoodsItem} onField={handleDraftGoodsChange}
                  onNewGoods={(row) => onGoodsMaster?.((list) => [...list, row])}
                  onNewVariation={(goodsId, row) => onGoodsMaster?.((list) => list.map((g) => (g.id === goodsId ? { ...g, variations: [...(g.variations || []), row] } : g)))} />
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("goods_lot_name", "Lot Name")}</label>
                  <input type="text" placeholder={tt("ph_goods_lot", "e.g. LOT-2026-014")} value={draftGoodsItem.lotName || ""} onChange={(e) => handleDraftGoodsChange("lotName", e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("quantity", "Quantity")} *</label>
                  <input type="number" min="0" value={draftGoodsItem.quantity} onChange={(e) => handleDraftGoodsChange("quantity", e.target.value)} className={inputClass} placeholder="0" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("kg_per_unit", "KG / Unit")}</label>
                  <input type="number" min="0" step="any" value={draftGoodsItem.kgPerQty} onChange={(e) => handleDraftGoodsChange("kgPerQty", e.target.value)} className={inputClass} placeholder="0" />
                </div>
              </div>
              </div>

              {/* Row 4: Weights — Gross, Empty KG PER UNIT, TOTAL Empty KG, Net (auto = Gross − Total Empty) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("gross_wt_kg", "Gross Wt (KG)")} *</label>
                  <input type="number" min="0" step="any" value={draftGoodsItem.grossWeight || draftGoodsItem.totalKg} onChange={(e) => handleDraftGoodsChange("grossWeight", e.target.value)} className={inputClass} placeholder="0" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("empty_kg_per_unit", "Empty KG per unit")}</label>
                  <input type="number" min="0" step="0.001" value={draftGoodsItem.emptyKgPerUnit || ""} onChange={(e) => handleDraftGoodsChange("emptyKgPerUnit", e.target.value)} className={inputClass} placeholder="0" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">{tt("total_empty_kg", "Total Empty KG")}</label>
                  <input type="number" min="0" step="0.001" value={draftGoodsItem.emptyWeight || ""} onChange={(e) => handleDraftGoodsChange("emptyWeight", e.target.value)} className={inputClass} placeholder="0" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-0.5">{tt("net_wt_auto", "Net Wt (Auto)")}</label>
                  <div className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/90 px-2.5 py-2 text-xs font-mono font-black text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-normal break-words" title={tt("gross_minus_empty", "Gross - Empty Weight")}>
                    <Scale className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>{goodsWeights(draftGoodsItem).net.toLocaleString()} kg</span>
                  </div>
                </div>
              </div>

              {/* Quality Report / Cargo Condition */}
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-0.5">
                  {tt("goods_notes", "Notes")}
                </label>
                <textarea
                  rows={2}
                  value={draftGoodsItem.qualityReport || ""}
                  onChange={(e) => handleDraftGoodsChange("qualityReport", e.target.value)}
                  placeholder={tt("quality_report_ph", "Enter cargo inspection notes, moisture levels, batch numbers or packaging condition...")}
                  className={inputClass}
                />
              </div>

              {/* Photo Upload & Add/Update Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-emerald-200/50 dark:border-emerald-900/40">
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                    <span>{tt("quality_loading_inspection_photo", "Inspection Photo")}:</span>
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleGoodsPhotoUpload}
                    className="text-[11px] text-slate-500 file:mr-1.5 file:py-0.5 file:px-2 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-blue-950/40 dark:file:text-blue-300"
                  />
                  {draftGoodsItem.photoUrl ? (
                    <span className="text-[11px] text-emerald-600 font-bold">✓ {tt("attached", "Attached")}</span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 ml-auto">
                  {editingGoodsIdx !== null ? (
                    <button
                      type="button"
                      onClick={handleCancelEditGoods}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 transition"
                    >
                      <span>{tt("cancel", "Cancel")}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleSaveDraftGoods}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs shadow-emerald-600/25 hover:bg-emerald-700 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{editingGoodsIdx !== null ? tt("update_goods_item", "Update Item") : tt("add_to_manifest", "Add to Manifest")}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Manifest Status Notice */}
            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-[11px]">
                  {(formData.goods_items || []).filter((g) => g.goodsName || g.quantity).length}
                </span>
                <span className="text-slate-700 dark:text-slate-300 font-semibold">
                  {tt("manifest_in_right_panel", "Goods manifest and live totals are tracked on the right panel")}
                </span>
              </div>
              <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {totalGoodsQuantity.toLocaleString()} {formData.goods_unit || "Bags"} • {totalGoodsGrossKg.toLocaleString()} kg
              </span>
            </div>
          </div>

          <CustomerOrderSendPanel
            lang={lang}
            stage="review"
            countries={countries}
            countryBranches={countryBranches || []}
            cityBranches={cityBranches || []}
            users={assignableUsers || []}
            currentUserName={currentUserName}
            busy={saving}
            sent={formData.sent_to?.review}
            onMyself={() => onCompleteGoodsEntry?.()}
            onSend={(target) => onSend("review", target)}
          />

          {/* 1C Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectSub("1B")}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{tt("prev_truck", "Previous")}</span>
              </button>

              {onReturnForCorrection && (
                <button
                  type="button"
                  onClick={() => onReturnForCorrection("1C")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 shadow-2xs transition"
                  title={tt("return_to_truck_user_title", "Return back to Stage 1B Truck User with mandatory correction reason")}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                  <span>{tt("return_to_truck_user", "Return to Truck User")}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs transition"
              >
                <Save className="h-3.5 w-3.5 text-slate-500" />
                <span>{tt("save_draft", "Save Draft")}</span>
              </button>

              <button
                type="button"
                onClick={addGoodsItem}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 shadow-2xs transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tt("add_item", "+ Add Item")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 1A & 1B Modal Dialogs */}
      <CustomerOrderMovementModal
        open={movementModalOpen}
        onClose={() => setMovementModalOpen(false)}
        lang={lang}
        currentValue={formData.movement_type || "import"}
        onSelect={(val) => {
          setFormData((c) => ({ ...c, movement_type: val }));
          setMovementModalOpen(false);
        }}
      />

      <CustomerOrderShipmentTypeModal
        open={shipmentModalOpen}
        onClose={() => setShipmentModalOpen(false)}
        lang={lang}
        currentMode={formData.transport_mode || "by_sea"}
        onSelect={(mode, pkgType) => {
          setFormData((c) => ({
            ...c,
            transport_mode: mode,
            ...(pkgType ? { shipment_type: pkgType } : {})
          }));
          setShipmentModalOpen(false);
        }}
      />

      <CustomerOrderOperationTypeModal
        open={operationModalOpen}
        onClose={() => setOperationModalOpen(false)}
        lang={lang}
        currentType={(formData as any).operation_type || (formData.movement_type === "transit" || formData.movement_type === "up_transit" ? "transit" : formData.movement_type === "re_export" ? "re_export" : "direct")}
        onSelect={(type) => {
          setFormData((c) => ({
            ...c,
            operation_type: type,
            movement_type: type === "transit" ? "up_transit" : type === "re_export" ? "re_export" : "import"
          }));
          setOperationModalOpen(false);
        }}
      />

      <CustomerOrderCorridorModal
        open={corridorModalOpen}
        onClose={() => setCorridorModalOpen(false)}
        lang={lang}
        originCountryId={formData.loading_country_id}
        originCountryName={countries.find((c) => c.id === formData.loading_country_id)?.name || formData.loading_country_name || ""}
        originPortId={formData.loading_port_id}
        originPortName={formData.loading_port_name || ""}
        destinationCountryId={formData.receiving_country_id}
        destinationCountryName={countries.find((c) => c.id === formData.receiving_country_id)?.name || formData.receiving_country_name || ""}
        destinationPortId={formData.destination_port_id}
        destinationPortName={formData.destination_port_name || ""}
        currentRouteName={formData.route_name || ""}
        currentTransportMode={formData.transport_mode || "by_sea"}
        initialLegs={formData.legs || []}
        countries={countries.map((c) => ({ id: c.id, name: c.name }))}
        ports={ports.map((p) => ({ id: p.id, name: p.port_name, country_id: p.country_id || undefined, code: (p as any).port_code || (p as any).code || "" }))}
        onApplyRoute={(routeData) => {
          setFormData((c) => ({
            ...c,
            route_name: routeData.routeName,
            transport_mode: routeData.transportMode as any,
            loading_country_id: routeData.originCountryId || c.loading_country_id,
            loading_country_name: routeData.originCountryName || c.loading_country_name,
            loading_port_id: routeData.originPortId || c.loading_port_id,
            loading_port_name: routeData.originPortName || c.loading_port_name,
            receiving_country_id: routeData.destinationCountryId || c.receiving_country_id,
            receiving_country_name: routeData.destinationCountryName || c.receiving_country_name,
            destination_port_id: routeData.destinationPortId || c.destination_port_id,
            destination_port_name: routeData.destinationPortName || c.destination_port_name,
            legs: routeData.legs as any
          }));
          setCorridorModalOpen(false);
        }}
      />

      <CustomerOrderFleetPickerModal
        open={fleetPickerOpen}
        onClose={() => setFleetPickerOpen(false)}
        lang={lang}
        trucks={trucksList || []}
        selectedTruckId={chosenCarrier.truckId || formData.truck_id}
        onSelectTruck={(trk) => {
          if (truckFor && truckFor !== mainPartKey(formData)) {
            putCarrier(truckFor, { mode: "permanent", truckId: trk.id, truckNumber: trk.truck_number || trk.plate_number || trk.registration_number || "", driverName: trk.driver_name || "", driverMobile: trk.driver_mobile || trk.driver_phone || "", company: trk.transport_company || trk.owner_name || "", vehicleType: truckTypeName(trk.vehicle_type || trk.truck_type || "") });
            setFleetPickerOpen(false);
            return;
          }
          setFormData((c) => ({
            ...c,
            truck_assignment_mode: "permanent",
            truck_registration_type: "registered",
            truck_id: trk.id,
            truck_number: trk.truck_number || trk.plate_number || trk.registration_number || "",
            truck_driver_name: trk.driver_name || "",
            truck_driver_mobile: trk.driver_mobile || trk.driver_phone || "",
            truck_transport_company: trk.transport_company || trk.owner_name || "",
            truck_vehicle_type: truckTypeName(trk.vehicle_type || trk.truck_type || "") || c.truck_vehicle_type,
            truck_description: [truckTypeName(trk.truck_type || ""), trk.make, trk.model, trk.color].filter(Boolean).join(" • ")
          }));
          setFleetPickerOpen(false);
        }}
      />

      <CustomerOrderExternalTruckDialog
        open={externalTruckOpen}
        onClose={() => setExternalTruckOpen(false)}
        lang={lang}
        initialValues={{
          truckNumber: chosenCarrier.truckNumber || "", plateNumber: chosenCarrier.truckNumber || "", driverName: chosenCarrier.driverName || "",
          driverMobile: chosenCarrier.driverMobile || "", transporterName: chosenCarrier.company || ""
        }}
        knownTrucks={trucksList || []}
        onApply={async (data, knownTruckId) => {
          // kept once in Truck Master: a truck that crosses a border must be registered there, and next time it is in the list
          let truckId = knownTruckId;
          if (!truckId) {
            const res = await fetch("/api/erp/master-data/trucks", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ truck_number: data.truckNumber, registration_number: data.plateNumber !== data.truckNumber ? data.plateNumber : null, truck_type: truckTypeCode(data.vehicleType), transport_company: data.transporterName, driver_name: data.driverName, driver_mobile: data.driverMobile, notes: data.remarks })
            });
            const json = await res.json().catch(() => null);
            const kept = json?.truck ?? json?.data?.truck;
            if (!kept?.id) throw new Error(typeof json?.error === "string" ? json.error : tt("truck_not_saved", "The truck was not saved. Try again."));
            truckId = kept.id;
            onTruckKept?.(kept);
          }
          if (truckFor && truckFor !== mainPartKey(formData)) {
            putCarrier(truckFor, { mode: "hired", truckId, truckNumber: data.truckNumber || data.plateNumber, driverName: data.driverName, driverMobile: data.driverMobile, company: data.transporterName, vehicleType: [data.vehicleType, data.containerSize].filter(Boolean).join(" ") });
            return;
          }
          setFormData((c) => ({
            ...c,
            truck_assignment_mode: "hired",
            truck_registration_type: "registered",
            truck_id: truckId,
            truck_number: data.truckNumber || data.plateNumber,
            truck_driver_name: data.driverName,
            truck_driver_mobile: data.driverMobile,
            truck_transport_company: data.transporterName,
            truck_vehicle_type: data.vehicleType,
            truck_loading_location: data.loadingLocation,
            truck_description: [data.vehicleType, data.containerSize, data.remarks].filter(Boolean).join(" • ")
          }));
        }}
      />

      {placeWindow && placeWindow !== "cross_stuffing" && (
      <CustomerOrderWarehouseModal
        open
        only={placeWindow}
        onClose={() => setPlaceWindow(null)}
        lang={lang}
        initialValues={placeWindow !== draftGoodsItem.warehouseSourceType ? { warehouseSourceType: placeWindow, remarks: draftGoodsItem.remarks } : {
          warehouseSourceType: draftGoodsItem.warehouseSourceType,
          warehouseId: draftGoodsItem.warehouseId,
          warehouseAccountId: draftGoodsItem.warehouseAccountId,
          warehouseName: draftGoodsItem.warehouseName,
          warehouseAddressText: draftGoodsItem.warehouseAddressText,
          facilityCountryId: draftGoodsItem.facilityCountryId,
          facilityStateProvinceId: draftGoodsItem.facilityStateProvinceId,
          facilityCityId: draftGoodsItem.facilityCityId,
          facilityPostalCode: draftGoodsItem.facilityPostalCode,
          facilityAddressDetail: draftGoodsItem.facilityAddressDetail,
          contactPerson: draftGoodsItem.contactPerson,
          contactPhone: draftGoodsItem.contactPhone,
          remarks: draftGoodsItem.remarks
        }}
        onApply={(data) => {
          handleDraftGoodsChange("warehouseSourceType", data.warehouseSourceType);
          handleDraftGoodsChange("warehouseId", data.warehouseId);
          if (data.warehouseAccountId) handleDraftGoodsChange("warehouseAccountId", data.warehouseAccountId);
          handleDraftGoodsChange("warehouseName", data.warehouseName);
          handleDraftGoodsChange("warehouseAddressText", data.warehouseAddressText);
          handleDraftGoodsChange("facilityCountryId", data.facilityCountryId || "");
          handleDraftGoodsChange("facilityStateProvinceId", data.facilityStateProvinceId || "");
          handleDraftGoodsChange("facilityCityId", data.facilityCityId || "");
          handleDraftGoodsChange("facilityPostalCode", data.facilityPostalCode || "");
          handleDraftGoodsChange("facilityAddressDetail", data.facilityAddressDetail);
          if (data.contactPerson) handleDraftGoodsChange("contactPerson", data.contactPerson);
          if (data.contactPhone) handleDraftGoodsChange("contactPhone", data.contactPhone);
          if (data.remarks) handleDraftGoodsChange("remarks", data.remarks);
          handleDraftGoodsChange("crossStuffing", null);
          setPlaceWindow(null);
        }}
        warehousesList={warehousesList || []}
        accounts={accounts || []}
        customers={customers || []}
        selectedCustomer={selectedCustomer}
        selectedAccount={selectedAccount}
      />
      )}

      {placeWindow === "cross_stuffing" && (
        <CustomerOrderCrossStuffingDialog
          lang={lang}
          trucks={(trucksList || []) as any}
          initial={draftGoodsItem.crossStuffing || {
            place: "", date: String(formData.loading_date || ""),
            from: blankVehicle({ truckNumber: formData.truck_number && formData.truck_number !== "TO BE ASSIGNED" ? formData.truck_number : "", driverName: formData.truck_driver_name || "", driverMobile: formData.truck_driver_mobile || "" }),
            to: blankVehicle()
          }}
          onClose={() => setPlaceWindow(null)}
          onApply={(c) => {
            setDraftGoodsItem((g) => ({ ...g, warehouseSourceType: "cross_stuffing", crossStuffing: c, warehouseId: "", warehouseAccountId: "", warehouseName: stuffingLabel(c), warehouseAddressText: [c.place, c.date].filter(Boolean).join(", "), facilityCountryId: "", facilityStateProvinceId: "", facilityCityId: "", facilityPostalCode: "", facilityAddressDetail: undefined, contactPerson: "", contactPhone: "" }));
            setPlaceWindow(null);
          }}
        />
      )}
    </div>
  );
}


function Step2PickupGoodsTruck({
  lang,
  tt,
  formData,
  setFormData,
  handleGoodsSelect,
  saving
}: {
  lang: ReturnType<typeof useActiveLanguage>;
  tt: (k: string, f: string) => string;
  formData: FormDataState;
  setFormData: SetFormData;
  handleGoodsSelect: (value: GoodsPickerValue) => void;
  saving: boolean;
}) {
  const isRoad = formData.transport_mode === "by_road";
  const [showTruckSection, setShowTruckSection] = useState(false);

  return (
    <div className="space-y-3.5 animate-in fade-in duration-150">
      <SectionHeading num={2} icon={Warehouse} title={t(lang, "comv.step2_title", "Pickup, Goods & Truck")} />

      {/* Pickup Source — spec point 5: Customer Warehouse must never create internal stock */}
      <div>
        <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">{tt("loading_source", "Pickup Source")}</label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(
            [
              { key: "shipping_warehouse", label: t(lang, "comv.ls_shipping_warehouse", "Shipping Link Warehouse"), icon: Warehouse },
              { key: "customer_warehouse", label: t(lang, "comv.ls_customer_warehouse", "Customer Warehouse"), icon: Building2 },
              { key: "container", label: t(lang, "comv.ls_container", "Container"), icon: Container },
              { key: "port_terminal", label: t(lang, "comv.ls_port_terminal", "Port / Terminal"), icon: Anchor },
              { key: "border_yard", label: t(lang, "comv.ls_border_yard", "Border / Yard"), icon: MapPin },
              { key: "other", label: t(lang, "comv.ls_other", "Other"), icon: Repeat2 }
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setFormData((current) => ({ ...current, loading_source: key, loading_source_name: current.loading_source === key ? current.loading_source_name : "" }))}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-bold transition-all ${
                formData.loading_source === key
                  ? "border-blue-600 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                  : "border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="whitespace-normal break-words">{label}</span>
            </button>
          ))}
        </div>

        {formData.loading_source === "shipping_warehouse" ? (
          <div className="mt-2">
            <WarehousePicker
              label={t(lang, "comv.select_shipping_warehouse", "Select Shipping Link Warehouse")}
              value={formData.loading_source_warehouse_id}
              onSelectRecord={(record) =>
                setFormData((current) => ({
                  ...current,
                  loading_source_warehouse_id: record?.id || "",
                  loading_source_name: record?.warehouse_name || ""
                }))
              }
            />
          </div>
        ) : formData.loading_source === "customer_warehouse" ? (
          <div className="mt-2 space-y-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(lang, "comv.customer_warehouse_note", "Uses the customer's own address — this never creates internal Shipping Link stock.")}
            </p>
            <input
              type="text"
              placeholder={t(lang, "comv.customer_warehouse_ph", "Customer warehouse / delivery address")}
              value={formData.loading_source_name}
              onChange={(e) => setFormData((current) => ({ ...current, loading_source_name: e.target.value }))}
              className={inputClass}
            />
          </div>
        ) : formData.loading_source === "container" ? (
          <input
            type="text"
            placeholder={t(lang, "comv.container_ref_ph", "Container number / reference")}
            value={formData.loading_source_container_ref}
            onChange={(e) => setFormData((current) => ({ ...current, loading_source_container_ref: e.target.value }))}
            className={`mt-2 ${inputClass}`}
          />
        ) : (
          <input
            type="text"
            placeholder={tt("ls_name_ph", "Source name / location details")}
            value={formData.loading_source_name}
            onChange={(e) => setFormData((current) => ({ ...current, loading_source_name: e.target.value }))}
            className={`mt-2 ${inputClass}`}
          />
        )}
      </div>

      {/* Multi-warehouse loading allocations — ONE order + ONE goods item may still be
          picked up from several warehouses/locations (e.g. Almond 10,000kg split across
          3 warehouses). The order's own goods_quantity below stays the single total;
          this is only the breakdown of where that total is sourced from. */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Warehouse className="h-4 w-4 text-emerald-600" />
            {t(lang, "comv.loading_allocations_title", "Multi-Warehouse Loading (optional)")}
          </div>
          <button
            type="button"
            onClick={() =>
              setFormData((current) => ({
                ...current,
                loadingAllocations: [...current.loadingAllocations, emptyLoadingAllocation(current.loadingAllocations.length + 1)]
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Plus className="inline h-3 w-3 mr-0.5" />
            {t(lang, "comv.add_allocation", "Add Warehouse")}
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {t(lang, "comv.loading_allocations_hint", "Leave empty if this order's goods are picked up from a single source above. Add rows only when the same goods item is split across more than one warehouse.")}
        </p>
        {formData.loadingAllocations.map((alloc, aIdx) => (
          <div key={aIdx} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-[2fr_1fr_1fr_auto]">
            <WarehousePicker
              label={t(lang, "comv.allocation_warehouse", "Warehouse")}
              value={alloc.warehouseId}
              onSelectRecord={(record) =>
                setFormData((current) => ({
                  ...current,
                  loadingAllocations: current.loadingAllocations.map((a, i) =>
                    i === aIdx ? { ...a, warehouseId: record?.id || "", warehouseName: record?.warehouse_name || "" } : a
                  )
                }))
              }
            />
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.allocation_quantity", "Quantity")}</label>
              <input
                type="number"
                value={alloc.quantity}
                onChange={(e) =>
                  setFormData((current) => ({
                    ...current,
                    loadingAllocations: current.loadingAllocations.map((a, i) => (i === aIdx ? { ...a, quantity: e.target.value } : a))
                  }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.allocation_unit", "Unit")}</label>
              <input
                type="text"
                value={alloc.unit}
                onChange={(e) =>
                  setFormData((current) => ({
                    ...current,
                    loadingAllocations: current.loadingAllocations.map((a, i) => (i === aIdx ? { ...a, unit: e.target.value } : a))
                  }))
                }
                className={inputClass}
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFormData((current) => ({
                  ...current,
                  loadingAllocations: current.loadingAllocations.filter((_, i) => i !== aIdx)
                }))
              }
              className="self-end rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {formData.loadingAllocations.length > 0 ? (
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {t(lang, "comv.allocation_total", "Allocated total:")}{" "}
            {formData.loadingAllocations.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0)}
            {formData.goods_quantity ? ` / ${formData.goods_quantity}` : ""} {formData.goods_unit}
          </p>
        ) : null}
      </div>

      {/* Goods Master Selection Card */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          <Boxes className="h-4 w-4 text-emerald-600" />
          {tt("goods_master_card", "Goods / Item Master")}
        </div>
        <GoodsPicker
          value={formData.goods_id}
          variationValue={formData.goods_variation_id}
          onSelect={handleGoodsSelect}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-800">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{tt("selected_goods", "Selected Goods")}</div>
            <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200 whitespace-normal break-words">
              {formData.goods_name ? `${formData.goods_name}${formData.goods_chs_code ? ` • ${formData.goods_chs_code}` : ""}` : "-"}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-800">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{tt("origin_variation", "Origin / Variation")}</div>
            <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200 whitespace-normal break-words">
              {formData.goods_origin_country_name || "-"}
              {formData.goods_variation_label ? ` • ${formData.goods_variation_label}` : ""}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_quantity", "Quantity")}</label>
            <input
              type="number"
              value={formData.goods_quantity}
              onChange={(e) => setFormData((current) => ({ ...current, goods_quantity: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_unit", "Unit")}</label>
            <input
              type="text"
              placeholder={t(lang, "comv.goods_unit_ph", "e.g. KG, TON, PCS")}
              value={formData.goods_unit}
              onChange={(e) => setFormData((current) => ({ ...current, goods_unit: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_bags_cartons", "Bags / Cartons")}</label>
            <input
              type="number"
              value={formData.goods_bags_cartons}
              onChange={(e) => setFormData((current) => ({ ...current, goods_bags_cartons: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_gross_weight", "Gross Weight")}</label>
            <input
              type="number"
              value={formData.goods_gross_weight}
              onChange={(e) => setFormData((current) => ({ ...current, goods_gross_weight: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_empty_weight", "Empty Weight")}</label>
            <input
              type="number"
              value={formData.goods_empty_weight}
              onChange={(e) => setFormData((current) => ({ ...current, goods_empty_weight: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.goods_net_weight", "Net Weight")}</label>
            <input
              type="number"
              value={formData.goods_net_weight}
              onChange={(e) => setFormData((current) => ({ ...current, goods_net_weight: e.target.value }))}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* Truck Requirement — spec point 7 */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Truck className="h-4 w-4 text-blue-600" />
            {t(lang, "comv.truck_requirement", "Truck Requirement")}
            {isRoad ? <span className="text-rose-500">*</span> : null}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">{t(lang, "comv.load_type", "Load Type")}</label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                { key: "full_truck", label: t(lang, "comv.load_type_full_truck", "Full Truck") },
                { key: "partial_load", label: t(lang, "comv.load_type_partial_load", "Partial Load") },
                { key: "container_haulage", label: t(lang, "comv.load_type_container_haulage", "Container Haulage") }
              ] as const
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFormData((current) => ({ ...current, load_type: key }))}
                className={`rounded-xl border px-2 py-1.5 text-xs font-bold transition-all ${
                  formData.load_type === key
                    ? "border-blue-600 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                    : "border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {isRoad || showTruckSection || formData.truck_id || formData.truck_number ? (
          <TruckEntryPicker
            langProp={lang}
            disabled={saving}
            value={{
              truck_registration_type: formData.truck_registration_type,
              truck_id: formData.truck_id,
              truck_number: formData.truck_number,
              truck_driver_name: formData.truck_driver_name,
              truck_driver_mobile: formData.truck_driver_mobile,
              truck_owner_name: formData.truck_owner_name,
              truck_transport_company: formData.truck_transport_company
            }}
            onChange={(next: TruckEntryValue) => setFormData((current) => ({ ...current, ...next }))}
          />
        ) : (
          <button
            type="button"
            onClick={() => setShowTruckSection(true)}
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            + {t(lang, "comv.add_truck_details", "Add Truck Details")}
          </button>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className={labelClass}>{tt("remarks", "Remarks")}</label>
          <VoiceDictateButton
            context="clearing"
            lang={lang}
            value={formData.remarks}
            onChange={(next) => setFormData((current) => ({ ...current, remarks: next }))}
          />
        </div>
        <textarea
          rows={2}
          placeholder={tt("remarks_ph", "Additional instructions or notes...")}
          value={formData.remarks}
          onChange={(e) => setFormData((current) => ({ ...current, remarks: e.target.value }))}
          className={inputClass}
        />
      </div>
    </div>
  );
}

function LegPartyMini({
  label,
  value,
  rows,
  onChange
}: {
  label: string;
  value: string;
  rows: Array<{ id: string; name: string }>;
  onChange: (id: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        <option value="">-</option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </select>
    </div>
  );
}

/**
 * "Send to next user" per leg — reuses the EXISTING generic user_tasks engine
 * (lib/user-tasks/service.ts, app/api/erp/user-tasks/route.ts) rather than a new
 * assignment system. Creates one task linked to this leg via the polymorphic
 * related_record_table/related_record_id columns already built for that purpose,
 * and stores the new task id back on the leg (current_task_id) so the Live Report
 * can show who is presently responsible without a second query round-trip.
 */
function ShippingLegHandoffAction({
  lang,
  leg,
  assignableUsers,
  onAssigned
}: {
  lang: ReturnType<typeof useActiveLanguage>;
  leg: RouteLeg;
  assignableUsers: { id: string; name: string }[];
  onAssigned: (taskId: string, userId: string) => void;
}) {
  const [nextUserId, setNextUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleAssign() {
    if (!nextUserId || !leg.id) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/erp/user-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Shipping Order — Leg #${leg.legNo} (${leg.fromCountryName || "?"} → ${leg.toCountryName || "?"})`,
          assignedTo: nextUserId,
          relatedModule: "shipping",
          relatedRecordTable: "clearing_customer_order_legs",
          relatedRecordId: leg.id,
          relatedRecordLabel: `Leg #${leg.legNo}`,
          priority: "normal"
        })
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) throw new Error(json?.error?.message || "Failed to assign leg.");
      onAssigned(json.data.id, nextUserId);
      setMessage(t(lang, "comv.assigned_ok", "Assigned. The next user now sees this leg in their tasks."));
      setNextUserId("");
    } catch (err: any) {
      setMessage(err?.message || t(lang, "comv.assign_failed", "Could not assign this leg."));
    } finally {
      setBusy(false);
    }
  }

  const currentUserName = leg.responsibleUserId ? assignableUsers.find((u) => u.id === leg.responsibleUserId)?.name : null;

  return (
    <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5 space-y-1.5 dark:border-indigo-900/40 dark:bg-indigo-950/10">
      <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
        {t(lang, "comv.stage_handoff", "Stage Handoff")}
      </div>
      {currentUserName ? (
        <p className="text-[11px] text-slate-600 dark:text-slate-300">
          {t(lang, "comv.currently_with", "Currently with:")} <span className="font-bold">{currentUserName}</span>
          {leg.currentTaskId ? <span className="ms-1 text-emerald-600 dark:text-emerald-400">({t(lang, "comv.task_open", "task open")})</span> : null}
        </p>
      ) : null}
      <div className="flex gap-2">
        <select value={nextUserId} onChange={(e) => setNextUserId(e.target.value)} className={`${selectClass} flex-1`}>
          <option value="">{t(lang, "comv.select_next_user", "Send to next user…")}</option>
          {assignableUsers.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={!nextUserId || busy}
          onClick={handleAssign}
          className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {t(lang, "comv.assign_send", "Assign")}
        </button>
      </div>
      {message ? <p className="text-[11px] text-slate-500 dark:text-slate-400">{message}</p> : null}
    </div>
  );
}

function Step3RouteVesselCustoms({
  lang,
  tt,
  formData,
  setFormData,
  countries,
  partySelections,
  customers,
  companies,
  customerOptions,
  companyOptions,
  orders,
  loading,
  handlePartyChange,
  updateLeg,
  addLeg,
  removeLeg,
  seedLegsForSeaWithPreCarriage,
  countryBranches,
  cityBranches,
  assignableUsers,
  editingOrderId,
  accounts = [],
  onRefreshLegs
}: {
  lang: ReturnType<typeof useActiveLanguage>;
  tt: (k: string, f: string) => string;
  formData: FormDataState;
  setFormData: SetFormData;
  countries: CountryRow[];
  partySelections: Record<PartyRoleKey, PartySelection>;
  customers: CustomerRow[];
  companies: CompanyRow[];
  customerOptions: SearchSelectOption[];
  companyOptions: SearchSelectOption[];
  orders: ClearingCustomerOrderRow[];
  loading: boolean;
  handlePartyChange: (roleKey: PartyRoleKey, next: PartySelection) => void;
  updateLeg: (index: number, patch: Partial<RouteLeg>) => void;
  addLeg: (transportMode?: LegTransportMode | "") => void;
  removeLeg: (index: number) => void;
  seedLegsForSeaWithPreCarriage: () => void;
  countryBranches: { id: string; name: string; countryId: string }[];
  cityBranches: { id: string; name: string; countryBranchId: string }[];
  assignableUsers: { id: string; name: string }[];
  editingOrderId: string | null;
  accounts?: AccountRow[];
  onRefreshLegs?: () => void;
}) {
  const showAutoSeed =
    formData.transport_mode === "by_sea" && formData.loading_source !== "port_terminal" && formData.legs.length === 0;

  return (
    <div className="space-y-3.5 animate-in fade-in duration-150">
      <SectionHeading num={3} icon={Route} title={t(lang, "comv.step3_title", "Route, Vessel & Customs")} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <PartyRolePanel
          roleKey="importer"
          label={tt("role_importer", "Importer")}
          required
          selection={partySelections.importer}
          customers={customers}
          companies={companies}
          customerOptions={customerOptions}
          companyOptions={companyOptions}
          orders={orders}
          disabled={loading}
          lang={lang}
          onChange={(next) => handlePartyChange("importer", next)}
        />

        <PartyRolePanel
          roleKey="exporter"
          label={tt("role_exporter", "Exporter")}
          required
          selection={partySelections.exporter}
          customers={customers}
          companies={companies}
          customerOptions={customerOptions}
          companyOptions={companyOptions}
          orders={orders}
          disabled={loading}
          lang={lang}
          onChange={(next) => handlePartyChange("exporter", next)}
        />
      </div>

      <div className="p-3 rounded-xl border border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40 space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{tt("notify_party_required", "Notify Party Required?")}</label>
          <select
            value={formData.notify_party_required ? "yes" : "no"}
            onChange={(e) => setFormData((current) => ({ ...current, notify_party_required: e.target.value === "yes" }))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="no">{tt("no_opt", "No")}</option>
            <option value="yes">{tt("yes", "Yes")}</option>
          </select>
        </div>

        {formData.notify_party_required ? (
          <PartyRolePanel
            roleKey="notify_party"
            label={tt("role_notify_party", "Notify Party")}
            selection={partySelections.notify_party}
            customers={customers}
            companies={companies}
            customerOptions={customerOptions}
            companyOptions={companyOptions}
            orders={orders}
            disabled={loading}
            lang={lang}
            onChange={(next) => handlePartyChange("notify_party", next)}
          />
        ) : null}
      </div>

      {/* Route Legs — spec point 8: ONE master shipment, multiple legs (not a new shipment per crossing) */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Route className="h-4 w-4 text-blue-600" />
            {t(lang, "comv.route_legs", "Route Legs")}
          </div>
          <div className="flex gap-2">
            {showAutoSeed ? (
              <button
                type="button"
                onClick={seedLegsForSeaWithPreCarriage}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300"
              >
                {t(lang, "comv.auto_add_road_sea", "+ Auto-add Road + Sea Legs")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => addLeg(formData.transport_mode as LegTransportMode)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="inline h-3 w-3 mr-0.5" />
              {t(lang, "comv.add_leg", "Add Leg")}
            </button>
          </div>
        </div>

        {formData.legs.length === 0 ? (
          <p className="text-[11px] text-slate-400">{t(lang, "comv.no_legs_yet", "No route legs added yet. Add a leg for each country/mode crossing.")}</p>
        ) : (
          formData.legs.map((leg, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-blue-700 dark:text-blue-400">{t(lang, "comv.leg_no", "Leg")} #{leg.legNo}</span>
                <button type="button" onClick={() => removeLeg(idx)} className="text-rose-500 hover:text-rose-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.leg_from", "From Country")}</label>
                  <select
                    value={leg.fromCountryId}
                    onChange={(e) => {
                      const row = countries.find((c) => c.id === e.target.value);
                      updateLeg(idx, { fromCountryId: e.target.value, fromCountryName: row?.name || "" });
                    }}
                    className={selectClass}
                  >
                    <option value="">-</option>
                    {countries.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder={t(lang, "comv.leg_from_location_ph", "From location / port / border")}
                    value={leg.fromLocationText}
                    onChange={(e) => updateLeg(idx, { fromLocationText: e.target.value })}
                    className={`mt-1.5 ${inputClass}`}
                  />
                  <div className="mt-1.5">
                    <LocationPicker
                      countryId={leg.fromCountryId}
                      transportMode={leg.transportMode}
                      value={leg.fromLocationId}
                      onChange={(id, nm) => updateLeg(idx, { fromLocationId: id, fromLocationText: nm || leg.fromLocationText, fromGateId: "", fromGateName: "" })}
                      label={t(lang, "comv.leg_from_location_master", "From Location (Master)")}
                    />
                  </div>
                  {leg.fromLocationId && !leg.fromLocationId.startsWith("city:") ? (
                    <div className="mt-1.5">
                      <GatePicker
                        locationId={leg.fromLocationId}
                        value={leg.fromGateId}
                        onChange={(gid, gnm) => updateLeg(idx, { fromGateId: gid, fromGateName: gnm })}
                        label={t(lang, "comv.leg_from_gate", "From Gate / Terminal (Master)")}
                      />
                    </div>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.leg_to", "To Country")}</label>
                  <select
                    value={leg.toCountryId}
                    onChange={(e) => {
                      const row = countries.find((c) => c.id === e.target.value);
                      updateLeg(idx, { toCountryId: e.target.value, toCountryName: row?.name || "" });
                    }}
                    className={selectClass}
                  >
                    <option value="">-</option>
                    {countries.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder={t(lang, "comv.leg_to_location_ph", "To location / port / border")}
                    value={leg.toLocationText}
                    onChange={(e) => updateLeg(idx, { toLocationText: e.target.value })}
                    className={`mt-1.5 ${inputClass}`}
                  />
                  <div className="mt-1.5">
                    <LocationPicker
                      countryId={leg.toCountryId}
                      transportMode={leg.transportMode}
                      value={leg.toLocationId}
                      onChange={(id, nm) => updateLeg(idx, { toLocationId: id, toLocationText: nm || leg.toLocationText, toGateId: "", toGateName: "" })}
                      label={t(lang, "comv.leg_to_location_master", "To Location (Master)")}
                    />
                  </div>
                  {leg.toLocationId && !leg.toLocationId.startsWith("city:") ? (
                    <div className="mt-1.5">
                      <GatePicker
                        locationId={leg.toLocationId}
                        value={leg.toGateId}
                        onChange={(gid, gnm) => updateLeg(idx, { toGateId: gid, toGateName: gnm })}
                        label={t(lang, "comv.leg_to_gate", "To Gate / Terminal (Master)")}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.leg_transport_mode", "Leg Transport Mode")}</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["by_sea", "by_road", "by_air", "by_rail"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateLeg(idx, { transportMode: mode })}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        leg.transportMode === mode
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                          : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {mode === "by_sea" ? tt("tm_by_sea", "Sea") : mode === "by_road" ? tt("tm_by_road", "Road") : mode === "by_air" ? tt("tm_by_air", "Air") : t(lang, "comv.tm_by_rail", "Rail")}
                    </button>
                  ))}
                </div>
              </div>

              {/* Central Customs Office & Treatment Master under relevant country/location/gate */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2 dark:border-slate-800">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-black uppercase text-slate-800 dark:text-slate-200">
                    {t(lang, "comv.customs_clearance_title", "Customs Office & Treatment (Master)")}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <CustomsOfficePicker
                      countryId={leg.toCountryId || leg.fromCountryId}
                      locationId={leg.toLocationId || leg.fromLocationId}
                      value={leg.customsOfficeId}
                      onChange={(officeId, office) => {
                        updateLeg(idx, {
                          customsOfficeId: officeId,
                          customsPointText: office?.office_name || leg.customsPointText,
                          customsTreatment: (office?.allowed_treatments && office.allowed_treatments.length > 0) ? office.allowed_treatments[0] : leg.customsTreatment
                        });
                      }}
                      label={t(lang, "comv.customs_office_label", "Customs Office")}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      {t(lang, "comv.customs_treatment_label", "Customs Treatment")}
                    </label>
                    <select
                      value={leg.customsTreatment || ""}
                      onChange={(e) => updateLeg(idx, { customsTreatment: e.target.value })}
                      className={selectClass}
                    >
                      <option value="">-- {t(lang, "comv.select_treatment", "Select Treatment")} --</option>
                      <option value="import_duty_paid">{t(lang, "treat_import_duty_paid", "Import - Duty Paid")}</option>
                      <option value="export_clearance">{t(lang, "treat_export_clearance", "Export Clearance")}</option>
                      <option value="transit_bonded">{t(lang, "treat_transit_bonded", "Transit (Bonded)")}</option>
                      <option value="re_export">{t(lang, "treat_re_export", "Re-export")}</option>
                      <option value="free_zone">{t(lang, "treat_free_zone", "Free Zone (JAFZA/Other)")}</option>
                      <option value="local_clearance">{t(lang, "treat_local_clearance", "Local Clearance")}</option>
                      <option value="no_duty_exempt">{t(lang, "treat_no_duty_exempt", "No Duty / Exempt")}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Route Leg Handler: Our Branch vs External Partner */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black uppercase text-slate-800 dark:text-slate-200">
                      {tt("leg_handler_type_label", "Route Leg Handler")}
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg border border-slate-200 p-0.5 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => updateLeg(idx, { handlerType: "our_branch" })}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition ${
                        leg.handlerType !== "external_partner"
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                      }`}
                    >
                      {tt("handler_our_branch", "Our Branch")}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateLeg(idx, { handlerType: "external_partner" })}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition ${
                        leg.handlerType === "external_partner"
                          ? "bg-indigo-600 text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                      }`}
                    >
                      {tt("handler_external_partner", "External Partner")}
                    </button>
                  </div>
                </div>

                {leg.handlerType === "external_partner" ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
                          {tt("partner_type_label", "Partner Type *")}
                        </label>
                        <select
                          value={leg.partnerType || ""}
                          onChange={(e) => updateLeg(idx, { partnerType: e.target.value })}
                          className={selectClass}
                        >
                          <option value="">-- Select Partner Type --</option>
                          <option value="customs_agent">{tt("pt_customs_agent", "Customs Clearing Agent")}</option>
                          <option value="transporter">{tt("pt_transporter", "Transporter / Trucking Carrier")}</option>
                          <option value="shipping_provider">{tt("pt_shipping_provider", "Shipping Line / Sea Provider")}</option>
                          <option value="airline">{tt("pt_airline", "Airline / Air Freight")}</option>
                          <option value="railway">{tt("pt_railway", "Railway Operator")}</option>
                          <option value="other_partner">{tt("pt_other_partner", "Other External Partner")}</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
                          {tt("partner_name_label", "Partner / Provider Name *")}
                        </label>
                        <input
                          type="text"
                          placeholder={tt("ph_partner_name", "e.g. Khyber Afghan Trans / Apex Customs")}
                          value={leg.partnerName || ""}
                          onChange={(e) => updateLeg(idx, { partnerName: e.target.value })}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
                          {tt("partner_country_label", "Country of Service")}
                        </label>
                        <select
                          value={leg.partnerCountryName || ""}
                          onChange={(e) => updateLeg(idx, { partnerCountryName: e.target.value })}
                          className={selectClass}
                        >
                          <option value="">-- Select Country --</option>
                          {countries.map((c) => (
                            <option key={c.id} value={c.name}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Account Master Ledger Selection & Warning */}
                    <div className="rounded-lg bg-indigo-50/40 p-2.5 border border-indigo-100 dark:bg-slate-850 dark:border-indigo-900/40 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-indigo-900 dark:text-indigo-300 uppercase">
                          {tt("provider_account_master", "Provider Account / Ledger (Account Master) *")}
                        </label>
                        <a
                          href="/dashboard/accounts/setup"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 hover:underline"
                        >
                          <span>{tt("register_in_account_master", "Register / Open Account Master →")}</span>
                        </a>
                      </div>

                      <select
                        value={leg.partnerAccountId || ""}
                        onChange={(e) => {
                          const row = accounts.find((l) => l.id === e.target.value);
                          updateLeg(idx, {
                            partnerAccountId: e.target.value,
                            partnerAccountNumber: row?.code || ""
                          });
                        }}
                        className={selectClass}
                      >
                        <option value="">{tt("select_account_master_ledger", "-- Select Existing Provider Ledger --")}</option>
                        {accounts.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.code ? `[${l.code}] ` : ""}{l.name} {l.currency ? `(${l.currency})` : ""}
                          </option>
                        ))}
                      </select>

                      {!leg.partnerAccountId && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
                          <div>
                            <p className="font-bold">{tt("no_ledger_warning_title", "No Account Master Ledger Selected")}</p>
                            <p className="mt-0.5">
                              {tt(
                                "no_ledger_warning_body",
                                "An authorized payable ledger from Account Master is required before any bills can be approved or posted to Roznamcha. Do not invent fake ledgers; register the provider through the approved Account Master flow."
                              )}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* External Partner Bills & Postings Sub-Panel */}
                    <CustomerOrderPartnerBillsPanel
                      orderId={editingOrderId || undefined}
                      orderNo={formData.order_no}
                      legId={leg.id}
                      legNo={leg.legNo}
                      handlerType={leg.handlerType}
                      partnerType={leg.partnerType}
                      partnerName={leg.partnerName}
                      partnerAccountId={leg.partnerAccountId}
                      partnerAccountNumber={leg.partnerAccountNumber}
                      partnerCountryName={leg.partnerCountryName}
                      ledgers={accounts.map((a: AccountRow) => ({ id: a.id, name: a.name, code: a.code, currency: a.currency || undefined }))}
                      lang={lang}
                      onRefreshLegs={onRefreshLegs}
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <ClearingAgentPicker
                      label={t(lang, "comv.responsible_agent", "Responsible Clearing Agent")}
                      value={leg.responsibleClearingAgentId}
                      onValueChange={(id) => updateLeg(idx, { responsibleClearingAgentId: id })}
                    />

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <LegPartyMini
                        label={t(lang, "comv.responsible_country_branch", "Responsible Branch")}
                        value={leg.responsibleCountryBranchId}
                        rows={countryBranches}
                        onChange={(id) => updateLeg(idx, { responsibleCountryBranchId: id, responsibleCityBranchId: "" })}
                      />
                      <LegPartyMini
                        label={t(lang, "comv.responsible_city_branch", "Responsible City Branch")}
                        value={leg.responsibleCityBranchId}
                        rows={cityBranches.filter((b) => !leg.responsibleCountryBranchId || b.countryBranchId === leg.responsibleCountryBranchId)}
                        onChange={(id) => updateLeg(idx, { responsibleCityBranchId: id })}
                      />
                      <LegPartyMini
                        label={t(lang, "comv.responsible_user", "Responsible User")}
                        value={leg.responsibleUserId}
                        rows={assignableUsers}
                        onChange={(id) => updateLeg(idx, { responsibleUserId: id })}
                      />
                    </div>
                  </div>
                )}
              </div>

              {leg.id && editingOrderId ? (
                <ShippingLegHandoffAction
                  lang={lang}
                  leg={leg}
                  assignableUsers={assignableUsers}
                  onAssigned={(taskId: string, userId: string) => updateLeg(idx, { currentTaskId: taskId, responsibleUserId: userId })}
                />
              ) : (
                <p className="text-[11px] italic text-slate-400">
                  {t(lang, "comv.save_to_assign", "Save the order once to enable stage handoff/assignment for this leg.")}
                </p>
              )}

              {leg.transportMode === "by_road" ? (
                <TruckEntryPicker
                  langProp={lang}
                  disabled={loading}
                  value={{
                    truck_registration_type: (leg.truckRegistrationType || "registered") as "registered" | "temporary",
                    truck_id: leg.truckId,
                    truck_number: leg.truckNumber,
                    truck_driver_name: leg.truckDriverName,
                    truck_driver_mobile: leg.truckDriverMobile,
                    truck_owner_name: "",
                    truck_transport_company: ""
                  }}
                  onChange={(next: TruckEntryValue) =>
                    updateLeg(idx, {
                      truckRegistrationType: next.truck_registration_type,
                      truckId: next.truck_id,
                      truckNumber: next.truck_number,
                      truckDriverName: next.truck_driver_name,
                      truckDriverMobile: next.truck_driver_mobile
                    })
                  }
                />
              ) : null}

              {/* Cross-border road move — a real registered truck (not a one-time temporary
                  entry) is required once the leg actually crosses a country border. */}
              {leg.transportMode === "by_road" &&
              leg.fromCountryId &&
              leg.toCountryId &&
              leg.fromCountryId !== leg.toCountryId &&
              leg.truckRegistrationType === "temporary" ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                  {t(
                    lang,
                    "comv.cross_border_truck_warning",
                    "This leg crosses a country border — use a registered truck from the Truck Master, not a temporary one-time entry."
                  )}
                </p>
              ) : null}

              {/* Vessel/Sea details — spec point 9: never forced onto a non-sea leg */}
              {leg.transportMode === "by_sea" ? (
                <div className="space-y-2 rounded-lg border border-slate-100 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <ShippingLinePicker
                    label={t(lang, "comv.shipping_line", "Shipping Line")}
                    value={leg.shippingLineId}
                    onValueChange={(id) => updateLeg(idx, { shippingLineId: id })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" placeholder={t(lang, "comv.vessel_name", "Vessel Name")} value={leg.vesselName} onChange={(e) => updateLeg(idx, { vesselName: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.voyage_number", "Voyage No.")} value={leg.voyageNumber} onChange={(e) => updateLeg(idx, { voyageNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.container_number", "Container No.")} value={leg.containerNumber} onChange={(e) => updateLeg(idx, { containerNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.seal_number", "Seal No.")} value={leg.sealNumber} onChange={(e) => updateLeg(idx, { sealNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.bl_number", "B/L Number")} value={leg.blNumber} onChange={(e) => updateLeg(idx, { blNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.port_of_loading", "Port of Loading")} value={leg.portOfLoading} onChange={(e) => updateLeg(idx, { portOfLoading: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.port_of_discharge", "Port of Discharge")} value={leg.portOfDischarge} onChange={(e) => updateLeg(idx, { portOfDischarge: e.target.value })} className={inputClass} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.etd", "ETD")}</label>
                      <input type="date" value={leg.etd} onChange={(e) => updateLeg(idx, { etd: e.target.value })} className={inputClass} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.eta", "ETA")}</label>
                      <input type="date" value={leg.eta} onChange={(e) => updateLeg(idx, { eta: e.target.value })} className={inputClass} />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Air details — Dynamic Location & Route Management, By Air mode */}
              {leg.transportMode === "by_air" ? (
                <div className="space-y-2 rounded-lg border border-slate-100 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" placeholder={t(lang, "comv.airline_name", "Airline")} value={leg.airlineName} onChange={(e) => updateLeg(idx, { airlineName: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.flight_number", "Flight Number")} value={leg.flightNumber} onChange={(e) => updateLeg(idx, { flightNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.airway_bill_no", "Airway Bill No.")} value={leg.airwayBillNo} onChange={(e) => updateLeg(idx, { airwayBillNo: e.target.value })} className={inputClass} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.etd", "ETD")}</label>
                      <input type="date" value={leg.etd} onChange={(e) => updateLeg(idx, { etd: e.target.value })} className={inputClass} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.eta", "ETA")}</label>
                      <input type="date" value={leg.eta} onChange={(e) => updateLeg(idx, { eta: e.target.value })} className={inputClass} />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Railway details — Dynamic Location & Route Management, By Train mode */}
              {leg.transportMode === "by_rail" ? (
                <div className="space-y-2 rounded-lg border border-slate-100 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" placeholder={t(lang, "comv.railway_operator", "Railway Operator")} value={leg.railwayOperator} onChange={(e) => updateLeg(idx, { railwayOperator: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.wagon_number", "Wagon Number")} value={leg.wagonNumber} onChange={(e) => updateLeg(idx, { wagonNumber: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.rail_container_number", "Container Number")} value={leg.railContainerNumber} onChange={(e) => updateLeg(idx, { railContainerNumber: e.target.value })} className={inputClass} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.etd", "ETD")}</label>
                      <input type="date" value={leg.etd} onChange={(e) => updateLeg(idx, { etd: e.target.value })} className={inputClass} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.eta", "ETA")}</label>
                      <input type="date" value={leg.eta} onChange={(e) => updateLeg(idx, { eta: e.target.value })} className={inputClass} />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Customs — spec point 10 */}
              <div className="space-y-2 rounded-lg border border-amber-100 bg-amber-50/40 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/10">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">{t(lang, "comv.customs", "Customs")}</div>
                <div className="grid grid-cols-2 gap-2">
                  <LegPartyMini
                    label={t(lang, "comv.customs_country", "Customs Country")}
                    value={leg.customsCountryId}
                    rows={countries.map((c) => ({ id: c.id, name: c.name }))}
                    onChange={(id) => updateLeg(idx, { customsCountryId: id })}
                  />
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.customs_point", "Port / Border / Customs Point")}</label>
                    <input type="text" value={leg.customsPointText} onChange={(e) => updateLeg(idx, { customsPointText: e.target.value })} className={inputClass} />
                  </div>
                </div>
                <ClearingAgentPicker
                  label={t(lang, "comv.customs_clearing_agent", "Clearing Agent")}
                  value={leg.customsClearingAgentId}
                  onValueChange={(id) => updateLeg(idx, { customsClearingAgentId: id })}
                />
                <div className="mt-1.5">
                  <CustomsOfficePicker
                    countryId={leg.customsCountryId || leg.toCountryId || leg.fromCountryId}
                    locationId={leg.toLocationId || leg.fromLocationId}
                    value={leg.customsOfficeId}
                    onChange={(offId, off) => {
                      updateLeg(idx, {
                        customsOfficeId: offId,
                        customsOfficeName: off?.office_name || "",
                        customsPointText: off?.office_name || leg.customsPointText
                      });
                    }}
                    label={t(lang, "comv.leg_customs_office", "Customs Office (Master)")}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.clearance_type", "Clearance Type")}</label>
                    <select value={leg.clearanceType} onChange={(e) => updateLeg(idx, { clearanceType: e.target.value as ClearanceType })} className={selectClass}>
                      <option value="">-</option>
                      <option value="import">{tt("mv_import", "Import")}</option>
                      <option value="export">{tt("mv_export", "Export")}</option>
                      <option value="transit">{t(lang, "comv.mv_transit", "Transit")}</option>
                      <option value="re_export">{tt("mv_re_export", "Re-export")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">{t(lang, "comv.duty_treatment", "Duty Treatment")}</label>
                    <select value={leg.dutyTreatment} onChange={(e) => updateLeg(idx, { dutyTreatment: e.target.value as DutyTreatment })} className={selectClass}>
                      <option value="">-</option>
                      <option value="duty_payable">{t(lang, "comv.duty_payable", "Duty Payable")}</option>
                      <option value="no_duty_exempt">{t(lang, "comv.duty_exempt", "No Duty / Exempt")}</option>
                      <option value="transit_bonded">{t(lang, "comv.duty_transit_bonded", "Transit / Bonded")}</option>
                      <option value="pending">{t(lang, "comv.duty_pending", "Pending")}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.customs_status", "Customs Status")}</label>
                    <select value={leg.customsStatus} onChange={(e) => updateLeg(idx, { customsStatus: e.target.value as LegCustomsStatus })} className={selectClass}>
                      {(["not_applicable", "pending", "submitted", "cleared", "held", "rejected"] as const).map((s) => (
                        <option key={s} value={s}>{t(lang, ("comv.customsstatus_" + s) as never, s.replace(/_/g, " "))}</option>
                      ))}
                    </select>
                  </div>
                  {leg.id ? (
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.customs_documents", "Customs Documents")}</label>
                      <DocumentAttachmentIcon entityType="clearing_customer_order_leg" entityId={leg.id} />
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input type="text" placeholder={t(lang, "comv.bill_of_entry_no", "Bill of Entry No.")} value={leg.billOfEntryNo} onChange={(e) => updateLeg(idx, { billOfEntryNo: e.target.value })} className={inputClass} />
                  <input type="text" placeholder={t(lang, "comv.pgm_number", "PGM Number")} value={leg.pgmNumber} onChange={(e) => updateLeg(idx, { pgmNumber: e.target.value })} className={inputClass} />
                  <input type="text" placeholder={t(lang, "comv.declaration_reference", "Declaration / Reference No.")} value={leg.declarationReference} onChange={(e) => updateLeg(idx, { declarationReference: e.target.value })} className={inputClass} />
                </div>

                {leg.dutyTreatment === "duty_payable" ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <input type="number" placeholder={t(lang, "comv.duty_amount", "Duty Amount")} value={leg.dutyAmount} onChange={(e) => updateLeg(idx, { dutyAmount: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.duty_currency", "Currency")} value={leg.dutyCurrency} onChange={(e) => updateLeg(idx, { dutyCurrency: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.duty_payer", "Payer")} value={leg.dutyPayer} onChange={(e) => updateLeg(idx, { dutyPayer: e.target.value })} className={inputClass} />
                    <input type="number" placeholder={t(lang, "comv.tax_amount", "Tax Amount")} value={leg.taxAmount} onChange={(e) => updateLeg(idx, { taxAmount: e.target.value })} className={inputClass} />
                    <input type="number" placeholder={t(lang, "comv.other_charges", "Other Charges")} value={leg.otherCharges} onChange={(e) => updateLeg(idx, { otherCharges: e.target.value })} className={inputClass} />
                    <input type="text" placeholder={t(lang, "comv.customs_receipt_ref", "Receipt / Reference")} value={leg.customsReceiptRef} onChange={(e) => updateLeg(idx, { customsReceiptRef: e.target.value })} className={inputClass} />
                    <input type="date" value={leg.customsClearanceDate} onChange={(e) => updateLeg(idx, { customsClearanceDate: e.target.value })} className={inputClass} />
                  </div>
                ) : leg.dutyTreatment === "no_duty_exempt" || leg.dutyTreatment === "transit_bonded" ? (
                  <input
                    type="text"
                    placeholder={t(lang, "comv.supporting_reference", "Supporting reference / document")}
                    value={leg.customsReceiptRef}
                    onChange={(e) => updateLeg(idx, { customsReceiptRef: e.target.value })}
                    className={inputClass}
                  />
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.planned_departure", "Planned Departure")}</label>
                  <input type="date" value={leg.plannedDeparture} onChange={(e) => updateLeg(idx, { plannedDeparture: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.actual_departure", "Actual Departure")}</label>
                  <input type="date" value={leg.actualDeparture} onChange={(e) => updateLeg(idx, { actualDeparture: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.planned_arrival", "Planned Arrival")}</label>
                  <input type="date" value={leg.plannedArrival} onChange={(e) => updateLeg(idx, { plannedArrival: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.actual_arrival", "Actual Arrival")}</label>
                  <input type="date" value={leg.actualArrival} onChange={(e) => updateLeg(idx, { actualArrival: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/10">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-emerald-700 uppercase dark:text-emerald-400">{t(lang, "comv.estimated_expense", "Estimated Expense")}</label>
                  <input type="number" value={leg.estimatedExpenseAmount} onChange={(e) => updateLeg(idx, { estimatedExpenseAmount: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-emerald-700 uppercase dark:text-emerald-400">{t(lang, "comv.actual_expense", "Actual Expense")}</label>
                  <input type="number" value={leg.actualExpenseAmount} onChange={(e) => updateLeg(idx, { actualExpenseAmount: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-emerald-700 uppercase dark:text-emerald-400">{t(lang, "comv.expense_currency", "Currency")}</label>
                  <input type="text" value={leg.expenseCurrency} onChange={(e) => updateLeg(idx, { expenseCurrency: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.leg_status", "Leg Status")}</label>
                <select value={leg.status} onChange={(e) => updateLeg(idx, { status: e.target.value })} className={selectClass}>
                  {["pending", "pickup_assigned", "loaded", "in_transit", "arrived", "customs_pending", "cleared", "handed_over", "completed"].map((s) => (
                    <option key={s} value={s}>{t(lang, ("comv.legstatus_" + s) as never, s.replace(/_/g, " "))}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">{t(lang, "comv.handover_reference", "Handover Reference")}</label>
                <input
                  type="text"
                  placeholder={t(lang, "comv.handover_reference_ph", "Link to an existing handover record (optional)")}
                  value={leg.handoverId}
                  onChange={(e) => updateLeg(idx, { handoverId: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase">{tt("remarks", "Remarks")}</label>
                  <VoiceDictateButton
                    context="clearing"
                    lang={lang}
                    value={leg.remarks}
                    onChange={(next) => updateLeg(idx, { remarks: next })}
                  />
                </div>
                <textarea rows={2} value={leg.remarks} onChange={(e) => updateLeg(idx, { remarks: e.target.value })} className={inputClass} />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Step4ReviewConfirm({
  lang,
  tt,
  formData,
  partySelections,
  selectedCustomerInfo,
  selectedAccountInfo,
  clearingAgents,
  shippingLines,
  userContext,
  onBack,
  onGoToSubStep,
  onSaveDraft,
  onConfirmSave,
  saving
}: {
  lang: ReturnType<typeof useActiveLanguage>;
  tt: (k: string, f: string) => string;
  formData: FormDataState;
  partySelections: Record<PartyRoleKey, PartySelection>;
  selectedCustomerInfo?: CustomerRow | null;
  selectedAccountInfo?: AccountRow | null;
  clearingAgents: ClearingAgentRow[];
  shippingLines: ShippingLineRow[];
  userContext: { context: BranchUserContext | null; loading: boolean; error: string | null };
  onBack: () => void;
  onGoToSubStep: (subStep: "1A" | "1B" | "1C") => void;
  onSaveDraft: () => void;
  onConfirmSave: () => void;
  saving: boolean;
}) {
  const ctx = userContext.context;
  const agentName = (id: string) => clearingAgents.find((a) => a.id === id)?.name || summaryValue(id);
  const lineName = (id: string) => shippingLines.find((l) => l.id === id)?.name || summaryValue(id);

  // Normalize multi-goods items
  const goodsList = useMemo(() => {
    // Only rows that carry a goods name are real cargo — the empty default row is never shown.
    const named = Array.isArray(formData.goods_items) ? formData.goods_items.filter((g) => String(g.goodsName || "").trim()) : [];
    if (named.length > 0) {
      return named;
    }
    if (formData.goods_name || formData.goods_quantity) {
      return [
        {
          goodsId: formData.goods_id || "",
          goodsName: formData.goods_name || "",
          goodsChsCode: formData.goods_chs_code || "",
          goodsVariationId: formData.goods_variation_id || "",
          goodsVariationLabel: formData.goods_variation_label || "",
          unit: formData.goods_unit || "Bags",
          quantity: formData.goods_quantity || "0",
          kgPerQty:
            formData.goods_gross_weight && formData.goods_quantity
              ? String(Number(formData.goods_gross_weight) / Number(formData.goods_quantity))
              : "0",
          totalKg: formData.goods_gross_weight || "0",
          warehouseSourceType: "company_warehouse",
          warehouseName: formData.loading_source_name || formData.loading_source || ""
        }
      ];
    }
    return [];
  }, [formData]);

  const cargoTotals = useMemo(() => {
    let qty = 0;
    let kg = 0;
    let tare = 0;
    let net = 0;
    goodsList.forEach((g) => {
      const w = goodsWeights(g as Partial<CustomerOrderGoodsItem>);
      qty += w.qty;
      kg += w.gross;
      tare += w.tare;
      net += w.net;
    });
    const mt = kg > 0 ? (kg / 1000).toFixed(3) : "0.000";
    return { count: goodsList.length, qty, kg, tare, net, mt };
  }, [goodsList]);

  const custName =
    selectedCustomerInfo?.customer_name || partySelections.supplier.customerName || formData.customer_name || "-";
  const custCompany = selectedCustomerInfo?.company_name || partySelections.supplier.companyName || "-";
  const custPhone = selectedCustomerInfo?.mobile || selectedCustomerInfo?.whatsapp || "-";
  const custEmail = selectedCustomerInfo?.email || "-";
  const custAddress = selectedCustomerInfo?.address || partySelections.supplier.addressText || "-";
  const consigneeName =
    partySelections.buyer.customerName ||
    partySelections.consignee.customerName ||
    formData.consignee_name ||
    custName;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 animate-in fade-in duration-200 pb-16">
      {/* Top Floating / Action Bar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-900 text-white rounded-2xl shadow-md print:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{tt("back_to_1c", "Back to 1C (Goods Entry)")}</span>
          </button>
          <div className="h-4 w-px bg-slate-700 mx-1 hidden sm:block" />
          <span className="text-xs font-medium text-slate-300 hidden md:inline">
            {tt("a4_instruction", "Step 4: Full A4 Document Review before confirmation")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => printScreen()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-sm transition"
          >
            <Printer className="h-4 w-4" />
            <span>{tt("print_a4", "Print A4 Sheet")}</span>
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
          >
            {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{t(lang, "comv.save_draft", "Save Draft")}</span>
          </button>
          <button
            type="button"
            onClick={onConfirmSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-md shadow-emerald-600/30 transition"
          >
            {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>{tt("confirm_save_order", "Confirm & Save Customer Order")}</span>
          </button>
        </div>
      </div>

      {/* Main A4 Document Preview Sheet */}
      <div
        id="customer-order-a4-sheet"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 sm:p-10 space-y-6 text-slate-800 dark:text-slate-200 font-sans print:border-0 print:shadow-none print:p-0 print:m-0"
      >
        {/* Document Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 dark:border-slate-100 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-[11px] font-black uppercase tracking-wider text-white whitespace-nowrap">
                ACCOUNTS.DGT.LLC
              </span>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                {tt("freight_forwarding_tagline", "Freight Forwarding & Customs Clearing")}
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white uppercase">
              {tt("order_spec_review_title", "Customer Order Specification & Review")}
            </h1>
            <p className="text-xs text-slate-500">
              {tt("official_shipment_manifest", "Official shipment order manifest")} • {tt("movement_colon", "Movement:")}{" "}
              <strong className="uppercase text-slate-800 dark:text-slate-200">
                {movementTypeLabel(lang, formData.movement_type)}
              </strong>{" "}
              • {tt("mode_colon", "Mode:")}{" "}
              <strong className="uppercase text-slate-800 dark:text-slate-200">
                {transportModeLabel(lang, formData.transport_mode)}
              </strong>{" "}
              • {tt("type_colon", "Type:")}{" "}
              <strong className="uppercase text-slate-800 dark:text-slate-200">
                {formData.shipment_type || "FCL"}
              </strong>
            </p>
          </div>

          <div className="text-right space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-bold uppercase tracking-wider">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              {orderStatusLabel(lang, formData.status)}
            </div>
            <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
              {formData.order_no || formData.global_serial || "AUTO-GENERATED"}
            </div>
            <div className="text-[11px] text-slate-400">
              {formData.order_date || new Date().toISOString().split("T")[0]} {formData.order_time || ""}
            </div>
          </div>
        </div>

        {/* References & Serials Strip */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            {t(lang, "comv.review_references", "System Serials & Timestamps")}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">{tt("entry_serial", "Entry Serial")}</span>
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-sm">
                {formData.entry_serial || "-"}
              </span>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">{tt("global_serial_bill", "Global Serial / Bill")}</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                {formData.global_serial || formData.order_no || "-"}
              </span>
            </div>
            {canSeeSerial("country", ctx) && (
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">{tt("country_serial", "Country Serial")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-sm">
                  {formData.country_serial || "-"}
                </span>
              </div>
            )}
            {canSeeSerial("branch", ctx) && (
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">{tt("branch_serial", "Branch Serial")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-sm">
                  {formData.branch_serial || "-"}
                </span>
              </div>
            )}
            {canSeeSerial("super", ctx) && (
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">{tt("super_admin_serial", "Super Admin Serial")}</span>
                <span className="font-mono font-bold text-purple-700 dark:text-purple-400 text-sm">
                  {formData.super_admin_serial || "-"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Section 1: Customer Profile vs Consignee / Delivery (2 Columns) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Customer & Billing Box */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{tt("section_customer_billing_profile", "1A. Customer & Billing Profile")}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onGoToSubStep("1A")}
                  className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline print:hidden"
                >
                  {tt("edit_1a", "Edit 1A")}
                </button>
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white">{custName}</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("field_company", "Company")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{custCompany}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("account_ref", "Account Ref")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {selectedAccountInfo?.name
                      ? `${selectedAccountInfo.name} (${selectedAccountInfo.code || ""})`
                      : "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("phone_mobile", "Phone / Mobile")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{custPhone}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("field_email", "Email")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-normal break-words block">{custEmail}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-400 block">{tt("registered_address", "Registered Address")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{custAddress}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Consignee & Destination Box */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{tt("consignee_shipping_destination", "Consignee & Shipping Destination")}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onGoToSubStep("1C")}
                  className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 hover:underline print:hidden"
                >
                  {tt("edit_1c", "Edit 1C")}
                </button>
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white">{consigneeName}</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("movement_type_field", "Movement Type")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                    {movementTypeLabel(lang, formData.movement_type)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("transport_mode_field", "Transport Mode")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                    {transportModeLabel(lang, formData.transport_mode)}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-400 block">{tt("final_delivery_destination", "Final Delivery Destination")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {formData.final_delivery_location ||
                      formData.destination_city ||
                      formData.receiving_country_name ||
                      "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("buyer_name", "Buyer Name")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {partySelections.buyer.customerName || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">{tt("notify_party_field", "Notify Party")}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {partySelections.notify_party.customerName || "-"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Logistics Route, Ports & Operational Dates */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              <Route className="h-3.5 w-3.5 text-blue-600" />
              <span>{tt("section_route_schedule", "1C. Dynamic Route & Operational Schedule")}</span>
            </div>
            <button
              type="button"
              onClick={() => onGoToSubStep("1C")}
              className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline print:hidden"
            >
              {tt("edit_1c", "Edit 1C")}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block">{tt("pickup_source_field", "Pickup Source")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                {formData.loading_source_name || (formData.loading_source ? loadingSourceLabel(lang, formData.loading_source) : "-")}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block">{tt("origin_loading_field", "Origin Loading")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                {formData.loading_country_name || "-"}{" "}
                {formData.loading_port_name ? `(${formData.loading_port_name})` : ""}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block">
                {tt("destination_port_border", "Destination Port / Border")}
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                {formData.destination_port_name ||
                  formData.entry_border_port_name ||
                  formData.destination_airport_name ||
                  "-"}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block">
                {tt("final_destination_country_field", "Final Destination Country")}
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                {formData.final_destination_country_name || formData.receiving_country_name || "-"}
              </span>
            </div>
          </div>

          {/* Operational Milestones (Planned vs Actual) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1 text-xs">
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("planned_pickup_badge", "Planned Pickup")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.planned_pickup_date || "-"}
              </span>
            </div>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("actual_pickup_badge", "Actual Pickup")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.actual_pickup_date || "-"}
              </span>
            </div>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("planned_dispatch_badge", "Planned Dispatch")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.planned_dispatch_date || "-"}
              </span>
            </div>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("actual_dispatch_badge", "Actual Dispatch")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.actual_dispatch_date || "-"}
              </span>
            </div>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("planned_arrival_badge", "Planned Arrival")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.planned_arrival_date || "-"}
              </span>
            </div>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/40 dark:bg-slate-800/30">
              <span className="text-[11px] text-slate-400 block uppercase">{tt("actual_arrival_badge", "Actual Arrival")}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formData.actual_arrival_date || "-"}
              </span>
            </div>
          </div>
        </div>

        {/* Section 3: Vehicle & Driver Assignment */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              <Truck className="h-3.5 w-3.5 text-blue-600" />
              <span>{tt("section_vehicle_driver", "1B. Assigned Vehicle & Driver Details")}</span>
            </div>
            <button
              type="button"
              onClick={() => onGoToSubStep("1B")}
              className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline print:hidden"
            >
              {tt("edit_1b", "Edit 1B")}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block uppercase">{tt("assignment_mode_field", "Assignment Mode")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {formData.truck_assignment_mode === "permanent"
                  ? tt("permanent_fleet_value", "Permanent Fleet")
                  : formData.truck_assignment_mode === "hired"
                  ? tt("hired_external_truck_value", "Hired / External Truck")
                  : tt("assign_later_value", "Assign Later")}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block uppercase">{tt("truck_vehicle_plate", "Truck / Vehicle Plate")}</span>
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-sm">
                {formData.truck_number || tt("not_assigned_value", "Not Assigned")}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block uppercase">{tt("driver_name_field", "Driver Name")}</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formData.truck_driver_name || "-"}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block uppercase">{tt("driver_mobile_field", "Driver Mobile")}</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formData.truck_driver_mobile || "-"}
              </span>
            </div>
          </div>
        </div>

        {/* Section 4: Comprehensive Goods & Cargo Manifest Table */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900/80 shadow-xs">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              <Boxes className="h-3.5 w-3.5 text-blue-600" />
              <span>{tt("goods_manifest_breakdown_count", "Goods & Cargo Manifest Breakdown ({n})").replace("{n}", String(cargoTotals.count))}</span>
            </div>
            <button
              type="button"
              onClick={() => onGoToSubStep("1B")}
              className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline print:hidden"
            >
              {tt("edit_goods_1b", "Edit Goods (1B)")}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <Th className="py-2.5 px-3">#</Th>
                  <Th className="py-2.5 px-3">{tt("goods_description_th", "Goods Description")}</Th>
                  <Th className="py-2.5 px-3">{tt("chs_code", "CHS Code")}</Th>
                  <Th className="py-2.5 px-3">{tt("packaging_unit_th", "Packaging / Unit")}</Th>
                  <Th className="py-2.5 px-3 text-right">{tt("quantity", "Quantity")}</Th>
                  <Th className="py-2.5 px-3 text-right">{tt("kg_per_unit_th", "KG / Unit")}</Th>
                  <Th className="py-2.5 px-3 text-right">{tt("gross_wt_kg", "Gross (kg)")}</Th>
                  <Th className="py-2.5 px-3 text-right">{tt("empty_tare_kg", "Tare (kg)")}</Th>
                  <Th className="py-2.5 px-3 text-right">{tt("net_wt_kg", "Net (kg)")}</Th>
                  <Th className="py-2.5 px-3">{tt("warehouse_source", "Warehouse Source")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {goodsList.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-4 text-center text-slate-400">
                      {tt("no_cargo_items", "No cargo items added.")}
                    </td>
                  </tr>
                ) : (
                  goodsList.map((item, idx) => {
                    const w = goodsWeights(item as Partial<CustomerOrderGoodsItem>);
                    const q = w.qty;
                    const kg = w.gross;
                    const kgPer =
                      parseFloat(String(item.kgPerQty || 0)) || (q > 0 ? kg / q : 0);

                    return (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-bold text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 dark:text-white block">
                            {item.goodsName}
                          </span>
                          {[(item as any).goodsVariationLabel, (item as any).lotName ? `${tt("goods_lot_name", "Lot Name")}: ${(item as any).lotName}` : ""].filter(Boolean).length ? (
                            <span className="text-[11px] text-slate-400 block">{[(item as any).goodsVariationLabel, (item as any).lotName ? `${tt("goods_lot_name", "Lot Name")}: ${(item as any).lotName}` : ""].filter(Boolean).join(" • ")}</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                          {item.goodsChsCode || "-"}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                          {item.unit || "Bags"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                          {q.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">
                          {kgPer ? `${roundKg(kgPer, 2)} kg` : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-blue-700 dark:text-blue-400">
                          {kg.toLocaleString()} kg
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">
                          {w.tare.toLocaleString()} kg
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {w.net.toLocaleString()} kg
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                          {item.warehouseName || formData.loading_source_name || "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-900 bg-slate-100/70 font-bold dark:border-slate-700 dark:bg-slate-800/80">
                <tr>
                  <td
                    colSpan={4}
                    className="py-3 px-3 uppercase text-[11px] tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    {tt("grand_manifest_totals", "Grand Manifest Totals ({n} items)").replace("{n}", String(cargoTotals.count))}
                  </td>
                  <td className="py-3 px-3 text-right text-sm text-slate-900 dark:text-white">
                    {cargoTotals.qty.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-400 text-xs">-</td>
                  <td className="py-3 px-3 text-right text-sm text-blue-700 dark:text-blue-400">
                    {cargoTotals.kg.toLocaleString()} kg
                  </td>
                  <td className="py-3 px-3 text-right text-sm text-slate-600 dark:text-slate-300">
                    {cargoTotals.tare.toLocaleString()} kg
                  </td>
                  <td className="py-3 px-3 text-right text-sm text-emerald-700 dark:text-emerald-400">
                    {cargoTotals.net.toLocaleString()} kg
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-400">-</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section 5: Route Legs (if any) */}
        {formData.legs && formData.legs.length > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                {tt("multi_leg_transit_route_count", "Multi-Leg Transit Route ({n})").replace("{n}", String(formData.legs.length))}
              </div>
              <button
                type="button"
                onClick={() => onGoToSubStep("1C")}
                className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline print:hidden"
              >
                {tt("edit_legs_1c", "Edit Legs (1C)")}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {formData.legs.map((leg, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40 space-y-1"
                >
                  <div className="font-black text-blue-700 dark:text-blue-400">
                    {tt("leg_hash", "Leg #{n}:").replace("{n}", String(leg.legNo))} {summaryValue(leg.fromCountryName || leg.fromLocationText)} →{" "}
                    {summaryValue(leg.toCountryName || leg.toLocationText)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {tt("mode_colon", "Mode:")} <strong className="uppercase">{leg.transportMode ? transportModeLabel(lang, leg.transportMode) : "-"}</strong> • {tt("agent_colon", "Agent:")}{" "}
                    <strong>
                      {leg.responsibleClearingAgentId ? agentName(leg.responsibleClearingAgentId) : "-"}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Section 6: Special Remarks & Instructions */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80 shadow-xs space-y-1">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            {tt("special_instructions_logistics", "Special Instructions & Logistics Remarks")}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed">
            {formData.remarks ||
              tt("no_special_instructions_full", "No special instructions noted. All standard customs clearing, tariff verification, and road transit safety protocols apply.")}
          </p>
        </div>

        {/* Section 7: Official Signatures & Verification (Formatted for A4 Print) */}
        <div className="pt-6 border-t-2 border-slate-900 dark:border-slate-100">
          <div className="grid grid-cols-3 gap-6 text-center text-xs">
            <div className="space-y-8">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                {tt("prepared_by_operator", "Prepared By (Operator / Agent)")}
              </span>
              <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto" />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                {tt("signature_date", "Signature & Date")}
              </span>
            </div>

            <div className="space-y-8">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                {tt("fleet_driver_acceptance", "Fleet / Driver Acceptance")}
              </span>
              <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto" />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                {tt("driver_signature_vehicle_stamp", "Driver Signature & Vehicle Stamp")}
              </span>
            </div>

            <div className="space-y-8">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                {tt("customer_authorized_consignee", "Customer / Authorized Consignee")}
              </span>
              <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto" />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                {tt("official_seal_acceptance", "Official Seal & Acceptance")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Actions Bar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>{tt("back_to_1c", "Back to 1C (Goods Entry)")}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => printScreen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-indigo-300 transition"
          >
            <Printer className="h-4 w-4" />
            <span>{tt("print_a4", "Print A4 Sheet")}</span>
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300 transition"
          >
            {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{t(lang, "comv.save_draft", "Save Draft")}</span>
          </button>
          <button
            type="button"
            onClick={onConfirmSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-600/30 hover:bg-emerald-700 transition"
          >
            {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>{tt("confirm_save_order", "Confirm & Save Customer Order")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
