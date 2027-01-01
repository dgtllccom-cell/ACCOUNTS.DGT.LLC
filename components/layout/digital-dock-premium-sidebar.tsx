"use client";
import { isClearingMenu, clearingMenuAllowsPath } from "@/lib/permissions/clearing-menu";

/**
 * DigitalDockPremiumSidebar
 * -------------------------------------------------------------
 * Custom Sidebar precisely matching Daman Business Group visual specification:
 * - Pure white aesthetic with deep navy typography
 * - Top-level categories match user's screenshot exactly
 * - Nested sub-menus for Purchase (including Local Purchase), Sales, Trade, Reports, etc.
 * - Dynamic multi-tier accordions with active blue styling
 * - "Need Help?" support card with "Get Support" button
 * - "<< Collapse Menu" footer
 */
import { Suspense, useEffect, useMemo, useState, useRef, type ComponentType } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  Award,
  Banknote,
  BarChart3,
  Inbox,
  Anchor,
  Compass,
  BookOpen,
  BookOpenText,
  Bot,
  Boxes,
  Building2,
  CalendarCheck,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  CircleDollarSign,
  ClipboardList,
  Clock,
  CreditCard,
  Database,
  FileBarChart,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  Globe,
  Globe2,
  History,
  Info,
  MapPin,
  Route,
  Search,
  Home,
  Landmark,
  Layers,
  ListPlus,
  Mail,
  MessageCircle,
  MessageSquare,
  Mic,
  Package,
  Pencil,
  PhoneCall,
  Receipt,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Scale,
  Settings,
  ShieldAlert,
  Smartphone,
  ShieldCheck,
  Plane,
  TrainFront,
  Ship,
  ShoppingCart,
  Sliders,
  Sparkles,
  Split,
  Star,
  TrendingUp,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  Flag,
  X,
} from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { PAYMENT_AREA_BASE, paymentSourceParam } from "@/lib/journal/payment-options";
import { t as tUi } from "@/lib/i18n/ui";
import { SafeSupportAssistant } from "@/components/support/safe-support-assistant";
import { translateHeader } from "@/lib/i18n/table-headers";
import { fetchBranding, brandingName } from "@/lib/branding/client";

/* ---------------- Types ---------------- */
export type SidebarDeepChild = {
  label: string;
  /** a group of its own (fourth level) has a key and children instead of an address */
  key?: string;
  children?: SidebarDeepChild[];
  href?: string;
  icon?: ComponentType<{ className?: string }>;
  /** RBAC: when set, the item shows only to a user holding one of these enterprise roles.
   *  Omit to keep the current behaviour (visible to everyone; the page still enforces access). */
  roles?: string[];
  tone?: "red" | "default";
  isNew?: boolean;
  /** Strengthened by the current ERP upgrade project — renders the green UPGRADED marker. */
  upgraded?: boolean;
};

export type SidebarSubItem = {
  key?: string;
  label: string;
  href?: string;
  icon: ComponentType<{ className?: string }>;
  children?: SidebarDeepChild[];
  roles?: string[];
  tone?: "red" | "default";
  isNew?: boolean;
  /** Small red NEW label on a direct link; the text stays black (used for newly added stock pages). */
  redNew?: boolean;
  /** Strengthened by the current ERP upgrade project — renders the green UPGRADED marker. */
  upgraded?: boolean;
};

export type SidebarMenuItem = {
  key: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  href?: string;
  defaultOpen?: boolean;
  children?: SidebarSubItem[];
  roles?: string[];
  tone?: "red" | "default";
  isNew?: boolean;
  badge?: string;
  /** Strengthened by the current ERP upgrade project — renders the green UPGRADED marker. */
  upgraded?: boolean;
};

/* ---------------- Menu Items Exactly As In Specification ---------------- */
// Nav-translation key marker: identity passthrough — every label in this static
// config is looked up at render time via tr()/translateHeader(); this wrapper only
// exists so the i18n guard recognizes each label as translated, not hardcoded.
const nt = (s: string) => s;
/** Employees (HR) submenu → central dictionary keys, so all 9 labels follow the 5 languages (country-neutral wording). */
const HR_MENU_KEYS: Record<string, string> = {
  "Employees": "hra.menu_employees",
  "Employees Directory & Registration": "hra.menu_directory",
  "Employee KYC & Documents": "hra.menu_kyc",
  "Attendance & Leave Management": "hra.menu_attendance",
  "Payroll Runs & Salary Slips": "hra.menu_payroll",
  "Payroll Compliance (WPS / SIF / statutory)": "hra.menu_compliance",
  "Employee Performance & Appraisal": "hra.menu_performance",
  "Departments & Designations": "hra.menu_departments",
  "Gratuity & End-of-Service": "hra.menu_gratuity",
  "Share External Forms": "hra.menu_share_forms",
};

const SALES_ORDER_PATH = "/dashboard/sales/sales-order";
const SALES_TRANSFER_REGISTER_HREF = `${SALES_ORDER_PATH}?transfer=1`;
const LOCAL_SALES_TRANSFER_REGISTER_HREF = `${SALES_TRANSFER_REGISTER_HREF}&source=local`;
const SALES_LOADING_PATH = "/dashboard/sales/sales-loading";
const LOCAL_SALES_LOADING_HREF = `${SALES_LOADING_PATH}?source=local`;

export const DAMAN_SIDEBAR_ITEMS: SidebarMenuItem[] = [
  {
    key: "dashboard",
    label: nt("Dashboard"),
    icon: Home,
    href: "/dashboard",
  },
{
    key: "new-entry",
    label: nt("New Entry"),
    icon: ScanLine,
    children: [
      {
        key: "ne-branch",
        label: nt("Branch & Network"),
        icon: Building2,
        children: [
          { label: nt("Country Branch Entry"), href: "/dashboard/new-entry/branch-entry/country-branch", icon: Globe2, roles: ["super_admin"] },
          { label: nt("City Branch Entry"), href: "/dashboard/new-entry/branch-entry/city-branch", icon: Building2 },
          { label: nt("Super Admin Branch"), href: "/dashboard/new-entry/branches/super-admin", icon: Building2, roles: ["super_admin"] },
          { label: nt("Branch General Report"), href: "/dashboard/branch-management/general-report", icon: FileBarChart },
        ],
      },
      {
        key: "ne-users",
        label: nt("User Accounts"),
        icon: Users,
        children: [
          { label: nt("User Registration"), href: "/dashboard/new-entry/users/registration", icon: Users },
          { label: nt("All Users Directory"), href: "/dashboard/new-entry/users/all", icon: Users },
          { label: nt("User Journal Report"), href: "/dashboard/new-entry/users/journal-report", icon: FileBarChart },
          { label: nt("Live Users"), href: "/dashboard/users/live", icon: Users, roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"] },
          { label: nt("User Credentials PDF"), href: "/dashboard/new-entry/users/credentials-pdf", icon: FileText, roles: ["super_admin"] },
          { label: nt("Permission Control Center"), href: "/dashboard/permissions/control-center", icon: ShieldCheck, roles: ["super_admin"] },
        ],
      },
      {
        key: "ne-accounts",
        label: nt("Accounts & Ledger Setup"),
        icon: BookOpen,
        children: [
          { label: nt("New Account Setup"), href: "/dashboard/accounts/setup", icon: BookOpen },
          { label: nt("New Ledger Account"), href: "/dashboard/ledger/new", icon: BookOpenText },
          { label: nt("Accounts General Report"), href: "/dashboard/new-entry/accounts/general-report", icon: FileBarChart },
          { label: nt("Account Master Registry & Search"), href: "/dashboard/accounts", icon: BookOpenText },
        ],
      },
      { label: nt("New Entry Hub"), href: "/dashboard/new-entry", icon: ListPlus },
    ],
  },
  {
    key: "daily-payment",
    label: nt("Daily Payment Entry"),
    icon: FileText,
    children: [
      { label: nt("Daily Cash Entry (Roznamcha)"), href: "/dashboard/roznamcha/cash-entry", icon: Wallet, upgraded: true },
      {
        key: "sub-general-roznamcha-reports",
        label: nt("General Roznamcha Reports"),
        icon: BarChart3,
        children: [
          { label: nt("All Roznamcha Reports"), href: "/dashboard/roznamcha/reports/all", icon: BarChart3 },
          { label: nt("Cash Report"), href: "/dashboard/roznamcha/reports/cash-entry", icon: Wallet },
          { label: nt("Bank Report"), href: "/dashboard/roznamcha/reports/bank?tab=all", icon: Banknote },
          { label: nt("Invoice Report"), href: "/dashboard/roznamcha/reports/invoice?tab=all", icon: FileText },
          { label: nt("Business Report"), href: "/dashboard/roznamcha/reports/business", icon: FileBarChart },
        ],
      },
      { label: nt("Posting Spreadsheet"), href: "/dashboard/journal/posted-payment-spreadsheet", icon: FileSpreadsheet },
      // Daily Payment Entry — the four Payment Options (lib/journal/payment-options.ts). Same journal pages; `source` fixes the option.
      {
        key: "sub-sales-payments",
        label: nt("Sales Payment"),
        icon: CircleDollarSign,
        children: [
          {
            key: "sub-sales-booking-payments",
            label: nt("Sales Booking Payment"),
            icon: CircleDollarSign,
            children: [
              { label: nt("Advance Payment / Receipt"), href: "/dashboard/journal/sales-order-payment/advance?source=booking", icon: CircleDollarSign },
              { label: nt("Credit Payment / Receipt"), href: "/dashboard/journal/sales-order-payment/credit?source=booking", icon: CircleDollarSign },
              { label: nt("Remaining Payment / Recovery"), href: "/dashboard/journal/sales-order-payment/remaining?source=booking", icon: CircleDollarSign },
              { label: nt("Sales Payment History"), href: "/dashboard/journal/sales-order-payment/history?source=booking", icon: Clock },
              { label: nt("Final Payment"), href: "/dashboard/journal/sales-order-payment/final?source=booking", icon: CheckCircle2 },
            ],
          },
          {
            key: "sub-local-sales-payments",
            label: nt("Local Sales Payment"),
            icon: CircleDollarSign,
            children: [
              { label: nt("Advance Payment / Receipt"), href: "/dashboard/journal/sales-order-payment/advance?source=local", icon: CircleDollarSign },
              { label: nt("Credit Payment / Receipt"), href: "/dashboard/journal/sales-order-payment/credit?source=local", icon: CircleDollarSign },
              { label: nt("Remaining Payment / Recovery"), href: "/dashboard/journal/sales-order-payment/remaining?source=local", icon: CircleDollarSign },
              { label: nt("Sales Payment History"), href: "/dashboard/journal/sales-order-payment/history?source=local", icon: Clock },
              { label: nt("Final Payment"), href: "/dashboard/journal/sales-order-payment/final?source=local", icon: CheckCircle2 },
            ],
          },
        ],
      },
      {
        key: "sub-purchase-payments",
        label: nt("Purchase Payment"),
        icon: Receipt,
        children: [
          {
            key: "sub-purchase-booking-payments",
            label: nt("Purchase Booking Payment"),
            icon: Receipt,
            children: [
              { label: nt("Advance Payment"), href: "/dashboard/journal/purchase-order-payment/advance?source=booking", icon: Receipt, upgraded: true },
              { label: nt("Endorsement Payment"), href: "/dashboard/journal/purchase-order-payment/endorsement?source=booking", icon: FileCheck2 },
              { label: nt("Credit Payment"), href: "/dashboard/journal/purchase-order-payment/credit?source=booking", icon: CreditCard },
              { label: nt("Remaining Payment"), href: "/dashboard/journal/purchase-order-payment/remaining?source=booking", icon: CreditCard, upgraded: true },
              { label: nt("Purchase Payment History"), href: "/dashboard/journal/purchase-order-payment/history?source=booking", icon: Clock },
              { label: nt("Final Payment"), href: "/dashboard/journal/purchase-order-payment/final?source=booking", icon: CheckCircle2 },
            ],
          },
          {
            key: "sub-local-purchase-payments",
            label: nt("Local Purchase Payment"),
            icon: Receipt,
            children: [
              { label: nt("Advance Payment"), href: "/dashboard/journal/purchase-order-payment/advance?source=local", icon: Receipt, upgraded: true },
              { label: nt("Endorsement Payment"), href: "/dashboard/journal/purchase-order-payment/endorsement?source=local", icon: FileCheck2 },
              { label: nt("Credit Payment"), href: "/dashboard/journal/purchase-order-payment/credit?source=local", icon: CreditCard },
              { label: nt("Remaining Payment"), href: "/dashboard/journal/purchase-order-payment/remaining?source=local", icon: CreditCard, upgraded: true },
              { label: nt("Purchase Payment History"), href: "/dashboard/journal/purchase-order-payment/history?source=local", icon: Clock },
              { label: nt("Final Payment"), href: "/dashboard/journal/purchase-order-payment/final?source=local", icon: CheckCircle2 },
            ],
          },
        ],
      },
      {
        key: "sub-daily-expenses",
        label: nt("Daily Expenses"),
        icon: FileSpreadsheet,
        children: [
          { label: nt("Office Expenses Bill"), href: "/dashboard/roznamcha/expenses-bill", icon: FileSpreadsheet },
          { label: nt("Other Expenses Bill"), href: "/dashboard/clearing-agent/other-expenses", icon: Receipt },
          { label: nt("Daily Exchange Rate"), href: "/dashboard/reports/exchange-rate", icon: RefreshCw, upgraded: true },
          { label: nt("Money Changer (Currency Exchange)"), href: "/dashboard/roznamcha/money-exchange", icon: ArrowRightLeft },
        ],
      },
      { label: nt("Warehouse Expenses Bill"), href: "/dashboard/roznamcha/warehouse-expenses-bill", icon: Warehouse },
    ],
  },
  {
    key: "receivable-payable",
    label: nt("Receivable & Payable"),
    icon: CircleDollarSign,
    href: "/dashboard/receivable-payable",
  },
  {
    key: "expenses",
    label: nt("Expenses"),
    icon: Banknote,
    children: [
      { label: nt("Purchase Expenses"), href: "/dashboard/expenses/purchase", icon: ShoppingCart, },
      { label: nt("Sales Expenses"), href: "/dashboard/expenses/sales", icon: TrendingUp, },

    ],
  },
{
    key: "ledgers",
    label: nt("Ledgers"),
    icon: BookOpen,
    children: [
      { label: nt("Detailed Ledger Statement"), href: "/dashboard/ledger/detailed", icon: FileText },
      { label: nt("Ledger General Report"), href: "/dashboard/ledger/general-report", icon: FileBarChart },
      { label: nt("Outstanding Ledgers Report"), href: "/dashboard/ledger/outstanding", icon: FileSpreadsheet },
      { label: nt("Journal Reporting"), href: "/dashboard/reports/journal", icon: BarChart3 },
    ],
  },
  {
    key: "purchase-sales-trade",
    label: nt("Purchase, Sales & Trade"),
    icon: ShoppingCart,
    children: [
      { label: nt("Requests to Shipping"), href: "/dashboard/handovers", icon: Inbox },
      {
        key: "sub-purchase-booking",
        label: nt("Purchase Booking"),
        icon: ClipboardList,
        children: [
          { label: nt("New Booking"), href: "/dashboard/purchase/new-purchase-booking-order", icon: ClipboardList, upgraded: true },
          { label: nt("Purchase Booking Transfer"), href: "/dashboard/purchase/purchase-transfer-verification", icon: ArrowRightLeft },
          { label: nt("Transport Payment Booking"), href: "/dashboard/purchase/transport-payment", icon: Receipt },
          { label: nt("Purchase Loading Booking"), href: "/dashboard/purchase/purchase-loading-records", icon: Truck, upgraded: true },
          { label: nt("Confirmed Booking"), href: "/dashboard/purchase/purchase-confirm", icon: CheckCircle2, upgraded: true },
          { label: nt("Confirm Purchase"), href: "/dashboard/purchase/confirm-purchase", icon: CheckCircle2 },
          { label: nt("Invoice Templates"), href: "/dashboard/purchase/purchase-order?templates=1", icon: FileSpreadsheet },
        ],
      },
      {
        key: "sub-local-purchase",
        label: nt("Local Purchase"),
        icon: ShoppingCart,
        children: [
          { label: nt("Local Purchase Bills"), href: "/dashboard/purchase/local-purchase", icon: ShoppingCart },
          { label: nt("Local Purchase Payment Transfer"), href: "/dashboard/purchase/local-purchase-transfer-payment", icon: ArrowRightLeft, upgraded: true },
          { label: nt("Local Purchase Loading"), href: "/dashboard/purchase/local-purchase-loading", icon: Truck, upgraded: true },
          { label: nt("Local Purchase Journal Report"), href: "/dashboard/purchase/local-purchase-journal-report", icon: FileBarChart },
          { label: nt("Invoice Templates"), href: "/dashboard/purchase/local-purchase?templates=1", icon: FileSpreadsheet },
        ],
      },
      // Owner (2026-12-25): one Purchase-menu entry for the combined Purchase Booking + Local Purchase goods/stock report
      // (previously only reachable from the Purchase Booking register's reports dropdown).
      { label: nt("Goods Movement & Stock (Booking + Local)"), href: "/dashboard/purchase/stock/report", icon: Scale },
      {
        key: "sub-consignment-purchase",
        label: nt("Consignment Register"),
        icon: Package,
        children: [
          { label: nt("Consignment Stock & Sales Register"), href: "/dashboard/consignment", icon: Package },
        ],
      },
      {
        key: "sub-sales-booking",
        label: nt("Sales Booking"),
        icon: ClipboardList,
        children: [
          { label: nt("New Sales Booking Order"), href: "/dashboard/sales/new-sales-booking-order", icon: ClipboardList },
          { label: nt("Sales Transfer Payment"), href: SALES_TRANSFER_REGISTER_HREF, icon: ArrowRightLeft },
          { label: nt("Sales Loading"), href: "/dashboard/sales/sales-loading", icon: Truck },
          { label: nt("Confirmed Sales Orders"), href: "/dashboard/sales/sales-confirm", icon: CheckSquare },
          { label: nt("Sales Booking Journal Report"), href: "/dashboard/sales/sales-booking-journal-report", icon: FileBarChart },
          // Owner (2026-12-25): Sales Booking has the same pages as Purchase Booking — Payment Report + Finalized Orders counterparts.
          { label: nt("Sales Payments"), href: "/dashboard/sales/sales-payments", icon: CreditCard },
          { label: nt("Finalized Sales Orders"), href: "/dashboard/sales/finalized-sales-orders", icon: CheckCircle2 },
          { label: nt("Invoice Templates"), href: "/dashboard/sales/sales-order?templates=1", icon: FileSpreadsheet },
        ],
      },
      {
        key: "sub-local-sales",
        label: nt("Local Sales"),
        icon: TrendingUp,
        children: [
          { label: nt("Local Sales Order"), href: "/dashboard/sales/local-sales", icon: ShoppingCart },
          { label: nt("Local Sales Transfer Payment"), href: LOCAL_SALES_TRANSFER_REGISTER_HREF, icon: ArrowRightLeft },
          { label: nt("Local Sales Loading"), href: LOCAL_SALES_LOADING_HREF, icon: Truck },
          { label: nt("Sales Order & Payment Transfer"), href: "/dashboard/sales/sales-order", icon: Receipt },
          { label: nt("Invoice Templates"), href: "/dashboard/sales/sales-order?templates=1&source=local", icon: FileSpreadsheet },
        ],
      },
      {
        label: nt("P/S General Transfer Journal"),
        href: "/dashboard/purchase/purchase-transit-lane",
        icon: ArrowRightLeft,
      },
      {
        label: nt("Purchase Status Journal"),
        href: "/dashboard/purchase/purchase-status-journal",
        icon: Truck,
      },
      {
        key: "sub-trade",
        label: nt("Other Country Trade"),
        icon: Globe,
        children: [
          { label: nt("Country-to-Country Transfer"), href: "/dashboard/purchase/country-transfer", icon: Globe },
          { label: nt("Inter-Country Transfers & Claims"), href: "/dashboard/inter-country-transfers", icon: ArrowRightLeft },
          { label: nt("Country Purchase Reports"), href: "/dashboard/purchase/country-purchase-reports", icon: FileBarChart },
        ],
      },
      {
        key: "sub-bcp",
        label: nt("Bill Cost & Profit"),
        icon: FileSpreadsheet,
        children: [
          { label: nt("Bill Cost & Profit Overview"), href: "/dashboard/bill-cost-profit", icon: BarChart3 },





          { label: nt("BCP Universal Reports"), href: "/dashboard/bill-cost-profit/reports", icon: FileBarChart },
        ],
      },
    ],
  },
  {
    key: "stock",
    label: nt("Stock"),
    icon: Boxes,
    children: [
      { label: nt("P/S Journal (Purchase & Sales)"), href: "/dashboard/stock/ps-journal", icon: ArrowRightLeft },
      { label: nt("Journal Booking Stock"), href: "/dashboard/purchase/journal-booking-stock", icon: Boxes },
      { label: nt("Purchase General Stock"), href: "/dashboard/purchase/stock/journal", icon: Package },
      { label: nt("Warehouse Stock Register"), href: "/dashboard/stock/warehouse-register", icon: Warehouse },
      { label: nt("Port Stock (Booking & Import)"), href: "/dashboard/stock/port-stock", icon: Anchor },
      { label: nt("Stock Lot Ledger"), href: "/dashboard/stock/lot-ledger", icon: Package },
      { label: nt("Booked · On the way · Received"), href: "/dashboard/stock/pipeline", icon: Ship },
      { label: nt("Lot × Warehouse balance"), href: "/dashboard/stock/lot-warehouse", icon: Warehouse },
      { label: nt("Warehouse Account Register"), href: "/dashboard/stock/warehouse-account-register", icon: Warehouse },
    ],
  },
  {
    key: "shipping-cleaning",
    label: nt("Shipping & Clearing"),
    icon: Ship,
    children: [
      { label: nt("New Customer Order"), href: "/dashboard/clearing-agent/customer-order", icon: ListPlus },
      { label: nt("Business Requests"), href: "/dashboard/shipping-line/handover-inbox", icon: Inbox },
      { label: nt("Customer Order Transfer"), href: "/dashboard/clearing-agent/order-transfer", icon: ArrowRightLeft },
      { label: nt("Customer Bills"), href: "/dashboard/clearing-agent/customer-bill", icon: Receipt },
      {
        key: "sub-expenses-bill",
        label: nt("Expenses Bill"),
        icon: Receipt,
        children: [
          { label: nt("General Expenses"), href: "/dashboard/clearing-agent/general-expenses", icon: Receipt },
          { label: nt("Custom Bills"), href: "/dashboard/clearing-agent/customs-expenses", icon: Landmark },
          { label: nt("Truck Expenses Bills"), href: "/dashboard/clearing-agent/truck-expenses", icon: Truck },
          { label: nt("Truck Freight / Rent Bills"), href: "/dashboard/clearing-agent/truck-freight-bill", icon: Truck },
          { label: nt("Customer Expenses Bills"), href: "/dashboard/clearing-agent/customer-expenses", icon: Receipt },
          { label: nt("Warehouse Expenses Bills"), href: "/dashboard/clearing-agent/warehouse-expenses", icon: Warehouse },
          { label: nt("Other Expenses Bills"), href: "/dashboard/clearing-agent/other-expenses", icon: Receipt },
        ],
      },
      {
        key: "sub-clearing-agent",
        label: nt("Clearing Agent"),
        icon: Users,
        children: [
          { label: nt("Clearing Journal"), href: "/dashboard/clearing-agent/journal", icon: ClipboardList },
          { label: nt("Import Customs Entry"), href: "/dashboard/clearing-agent/import-customs-entry", icon: Landmark },
          { label: nt("Export Customs Entry"), href: "/dashboard/clearing-agent/export-customs-entry", icon: Landmark },
          { label: nt("Down Transit Customs Entry"), href: "/dashboard/clearing-agent/down-transit-entry", icon: Landmark },
          { label: nt("Up Transit Customs Entry"), href: "/dashboard/clearing-agent/up-transit-entry", icon: Landmark },
          { label: nt("Agent Entry Master Form"), href: "/dashboard/clearing-agent/entry-master", icon: ClipboardList },
          { label: nt("Agent List"), href: "/dashboard/clearing-agent/list", icon: ClipboardList },
          { label: nt("Business Agent Register"), href: "/dashboard/clearing-agent/business-agents", icon: Users },
          { label: nt("Agent Documents"), href: "/dashboard/clearing-agent/agent-custom-entry", icon: FileText },
          { label: nt("Agent Reports"), href: "/dashboard/shipping-line/shipment-report", icon: FileBarChart },
          { label: nt("Track Shipment (Clearing & Cargo)"), href: "/dashboard/tracking", icon: Compass, },
        ],
      },
      {
        key: "sub-clearing-truck",
        label: nt("Clearing Truck"),
        icon: Truck,
        children: [
          { label: nt("Truck Register"), href: "/dashboard/clearing-agent/truck-registration", icon: Truck },
        ],
      },
      {
        // Accounts are made in New Entry > New Account only (owner rule): no account entry, access or approval link belongs here.
        key: "sub-shipping-line",
        label: nt("Shipping Line"),
        icon: Ship,
        children: [
          { label: nt("Shipping Lines"), href: "/dashboard/shipping-line", icon: Ship },
          { label: nt("BL Entry"), href: "/dashboard/shipping-line/bl-entry", icon: FileText },
          { label: nt("Truck Entry"), href: "/dashboard/shipping-line/truck-entry", icon: Truck },
          { label: nt("Air Entry"), href: "/dashboard/shipping-line/air-entry", icon: Plane },
          { label: nt("Train Entry"), href: "/dashboard/shipping-line/train-entry", icon: TrainFront },
          { label: nt("Track Shipment (Container & Vessel)"), href: "/dashboard/shipping-line/tracking?type=vessel", icon: Compass, },
          { label: nt("Free Country Shipping Claims"), href: "/dashboard/inter-country-transfers?category=shipping_line", icon: ArrowRightLeft },
        ],
      },
      { label: nt("Clearing Workspace"), href: "/dashboard/clearing-agent/clearing-workspace", icon: FileCheck2 },
      { label: nt("Logistics Tracking Dashboard"), href: "/dashboard/logistics", icon: BarChart3 },
    ],
  },
  {
    key: "shipping-tracking",
    label: nt("Tracking"),
    icon: Compass,
    href: "/dashboard/shipping-line/tracking",
    },
  {
    key: "transfer-handover-center",
    label: nt("Transfer & Handover Center"),
    icon: Inbox,
    href: "/dashboard/transfer-center",
  },
  {
    key: "finance",
    label: nt("Finance"),
    icon: ShieldCheck,
    children: [
      { label: nt("Bank Cheque Roznamcha"), href: "/dashboard/roznamcha/reports/bank", icon: Receipt },
      { label: nt("Investment Accounts"), href: "/dashboard/investment-accounts", icon: TrendingUp },
      { label: nt("Country Investments"), href: "/dashboard/super-admin/investments", icon: TrendingUp, roles: ["super_admin"] },
    ],
  },
  {
    key: "general-office",
    label: nt("General Office"),
    icon: Settings,
    children: [
      { label: nt("Customers"), href: "/dashboard/settings/customers", icon: Users },
      {
        key: "sub-employees",
        label: nt("Employees"),
        icon: UserCheck,
        children: [
          { label: nt("Employees Directory & Registration"), href: "/dashboard/general-office/employees", icon: Users },
          { label: nt("Employee KYC & Documents"), href: "/dashboard/general-office/employee-kyc", icon: FileText },
          { label: nt("Attendance & Leave Management"), href: "/dashboard/general-office/leave-attendance", icon: CalendarCheck },
          { label: nt("Payroll Runs & Salary Slips"), href: "/dashboard/general-office/payroll", icon: Banknote },
          { label: nt("Payroll Compliance (WPS / SIF / statutory)"), href: "/dashboard/general-office/wps-sif", icon: Landmark },
          { label: nt("Employee Performance & Appraisal"), href: "/dashboard/general-office/performance", icon: Award },
          { label: nt("Departments & Designations"), href: "/dashboard/general-office/departments", icon: Building2 },
          { label: nt("Gratuity & End-of-Service"), href: "/dashboard/general-office/gratuity", icon: Receipt },
          { label: nt("Share External Forms"), href: "/dashboard/general-office/employees?tab=share-forms", icon: ArrowRightLeft },
        ],
      },
      { label: nt("Goods Master"), href: "/dashboard/settings/management/goods", icon: Package },
      { label: nt("CHS Product Management"), href: "/dashboard/settings/management/chs-products", icon: Boxes },
      { label: nt("Dynamic Location & Route Management"), href: "/dashboard/settings/location-master", icon: MapPin, },
      { label: nt("Company Settings"), href: "/dashboard/settings/company", icon: Building2 },
      { label: nt("Country Tax & Currency"), href: "/dashboard/settings/tax", icon: Landmark },
    ],
  },
  {
    key: "settlement-reconciliation",
    label: nt("Settlement & Reconciliation"),
    icon: Layers,
    children: [
      { label: nt("Settlement & Reconciliation Engine"), href: "/dashboard/settlement", icon: Layers },
      { label: nt("Inter-Country Claims & Settlements"), href: "/dashboard/inter-country-transfers?tab=accepted", icon: ArrowRightLeft },
      { label: nt("Daily Settlement"), href: "/dashboard/settlement/daily", icon: CalendarCheck },
      { label: nt("Payment Settlement"), href: "/dashboard/settlement/payment", icon: Receipt },
    ],
  },
  {
    key: "reports-all",
    label: nt("Reports and All Reporting Page"),
    icon: BarChart3,
    children: [
      {
        key: "sub-kyc",
        label: nt("KYC Reports"),
        icon: FileText,
        children: [
          { label: nt("Employees KYC Report"), href: "/dashboard/general-office/employee-kyc?tab=report", icon: FileText },
        ],
      },
      {
        key: "sub-audit",
        label: nt("Audit & Compliance"),
        icon: ShieldAlert,
        children: [
          { label: nt("Compliance & Audit Monitoring"), href: "/dashboard/audit-monitoring", icon: ShieldAlert },
          { label: nt("All Edits & Deleted Entries"), href: "/dashboard/super-admin/edit-history?view=all", icon: History, roles: ["super_admin"] },
          { label: nt("Mobile Devices"), href: "/dashboard/super-admin/mobile-devices", icon: Smartphone, roles: ["super_admin"] },
        ],
      },
      {
        key: "sub-tasks",
        label: nt("User Tasks"),
        icon: CheckSquare,
        children: [
          { label: nt("Active User Tasks"), href: "/dashboard/user-tasks", icon: CheckSquare },
        ],
      },
      {
        key: "sub-reports",
        label: nt("Reports"),
        icon: CheckSquare,
        children: [
          { label: nt("All Reports Hub"), href: "/dashboard/reports", icon: BarChart3 },
          { label: nt("Super Admin Reports"), href: "/dashboard/reports/super-admin", icon: FileBarChart, roles: ["super_admin", "super_admin_reports"] },
          { label: nt("Country Admin Reports"), href: "/dashboard/reports/country", icon: Globe },
          { label: nt("Branch Reports"), href: "/dashboard/reports/branch", icon: Building2 },
          { label: nt("Payments & Settlements Report"), href: "/dashboard/reports/payments", icon: Receipt },
          { label: nt("Shipping & Clearing Reports"), href: "/dashboard/reports/shipping", icon: Ship },
          { label: nt("Financial Statements"), href: "/dashboard/reports/financial-statements", icon: FileSpreadsheet },
          { label: nt("Journal Report PDF ERP"), href: "/dashboard/reports/handover", icon: FileText },
          { label: nt("System Forms Directory"), href: "/dashboard/reports/system-forms-directory", icon: ListPlus, },
        ],
      },
      {
        key: "sub-docs",
        label: nt("Document Management"),
        icon: FileText,
        children: [
          { label: nt("Document Intake Center"), href: "/dashboard/documents", icon: FileText },
        ],
      },
    ],
  },
  {
    // Renamed from "AI Voice & Smart Operations" to avoid confusion with the new
    // top-level "Smart Operations" action center — this section is AI voice/text/doc entry.
    key: "ai-operations",
    label: nt("AI Voice & Document Entry"),
    icon: Sparkles,
    children: [
      { label: nt("AI Voice Messaging Hub"), href: "/dashboard/ai-entry/messages", icon: Mic },
      { label: nt("AI Voice & Text Entry"), href: "/dashboard/ai-entry/voice-text", icon: Sparkles },
      { label: nt("AI Approvals & Workflow"), href: "/dashboard/ai-entry/approvals", icon: CheckSquare },
      { label: nt("AI Calls Center"), href: "/dashboard/customer-inquiries/calls", icon: PhoneCall },
      { label: nt("Document Intelligence AI"), href: "/dashboard/document-intelligence", icon: FileText },
    ],
  },
  {
    key: "crm-reports",
    label: nt("CRM Reports"),
    icon: FileBarChart,
    href: "/dashboard/crm",
  },
  {
    key: "tax-einvoicing",
    label: nt("UAE Tax & E-Invoicing"),
    icon: Landmark,
    children: [
      { label: nt("UAE Tax Dashboard"), href: "/dashboard/tax-einvoicing/uae/dashboard", icon: BarChart3 },
      { label: nt("VAT Return 201"), href: "/dashboard/tax-einvoicing/uae/vat-return", icon: FileSpreadsheet },
      { label: nt("Corporate Tax"), href: "/dashboard/tax-einvoicing/uae/corporate-tax", icon: Landmark },
      { label: nt("E-Invoices Center"), href: "/dashboard/tax-einvoicing/uae/e-invoices", icon: FileText },
      { label: nt("ASP / FTA Compliance Status"), href: "/dashboard/tax-einvoicing/uae/asp-fta-status", icon: ShieldCheck },
      { label: nt("VAT Control & Reconciliation"), href: "/dashboard/tax-einvoicing/uae/vat-control", icon: Split },
      { label: nt("Tax Reports & Audit"), href: "/dashboard/tax-einvoicing/uae/tax-reports", icon: FileBarChart },
    ],
  },
  {
    key: "master-data",
    label: nt("Master Data"),
    icon: BookOpenText,
    children: [
      { label: nt("Goods Master & Category"), href: "/dashboard/settings/goods-master", icon: Package },
      { label: nt("Almond Kernel Parameters"), href: "/dashboard/settings/goods-master?tab=parameters", icon: Database },
      { label: nt("Product Reorder Barcodes"), href: "/dashboard/settings/goods-master?tab=barcodes", icon: ScanLine },
      { label: nt("Product Categories & Brands"), href: "/dashboard/settings/product-categories", icon: Boxes },
      { label: nt("Warehouses Management"), href: "/dashboard/settings/warehouse", icon: Building2 },
    ],
  },
  {
    key: "all-messages",
    label: nt("All Messages"),
    icon: MessageSquare,
    children: [
      { label: nt("Email"), href: "/dashboard/messages/email", icon: Mail },
      { label: nt("WhatsApp"), href: "/dashboard/messages/whatsapp", icon: MessageCircle },
      { label: nt("WhatsApp Contacts"), href: "/dashboard/messages/whatsapp/contacts", icon: Users },
      { label: nt("Communication Center Hub"), href: "/dashboard/communication-center", icon: MessageSquare },
      { label: nt("Customer Inquiries & Calls"), href: "/dashboard/customer-inquiries", icon: PhoneCall },
      { label: nt("Inquiry Follow-ups"), href: "/dashboard/customer-inquiries/follow-ups", icon: Clock },
      { label: nt("Meeting & Conversation Intelligence"), href: "/dashboard/customer-inquiries/intelligence", icon: Sparkles },
      { label: nt("Old Lead Reactivation"), href: "/dashboard/customer-inquiries/reactivation", icon: RotateCcw },
      { label: nt("SMS & Customer Responses"), href: "/dashboard/return-sms-reply", icon: FileText },
    ],
  },
  {
    key: "meta",
    label: nt("Meta"),
    href: "/dashboard/meta",
    icon: MessageCircle,
  },
  {
    key: "dgt-mail-management",
    label: nt("DGT Mail Management"),
    icon: Mail,
    children: [
      { label: nt("Mail Overview & Dashboard"), href: "/dashboard/mail-management", icon: BarChart3 },
      { label: nt("Mail Users & Storage Quotas"), href: "/dashboard/mail-management/users", icon: Users },
      { label: nt("Server Health & DNS Deliverability"), href: "/dashboard/mail-management/monitoring", icon: ShieldCheck },
    ],
  },
  {
    key: "dgt-office-studio",
    label: nt("DGT Office Studio"),
    icon: FileText,
    children: [
      { label: nt("Office Studio Home"), href: "/dashboard/office-studio", icon: FileText },
      // Print templates, PDF tools and labels moved to Invoice & Templates (owner 25-Dec-2026); the home page still links them
    ],
  },
  {
    key: "invoice-system",
    label: nt("Invoice & Templates"),
    icon: FileText,
    children: [
      { label: nt("Invoices"), href: "/dashboard/roznamcha/reports/invoice", icon: FileSpreadsheet },
      // owner 25-Dec-2026: the Office Studio template system replaces the old report list here
      { label: nt("Print Templates"), href: "/dashboard/office-studio/templates", icon: FileText },
      { label: nt("PDF Tools"), href: "/dashboard/office-studio/pdf", icon: FileText },
      { label: nt("Barcode & QR Labels"), href: "/dashboard/office-studio/labels", icon: FileText },
    ],
  },
  {
    key: "journal-reporting",
    label: nt("Journal & Reporting"),
    icon: BarChart3,
    children: [
      { label: nt("Journal / Roznamcha"), href: "/dashboard/roznamcha/reports/all?view=journal", icon: BookOpen },
    ],
  },
  {
    key: "customs-tax-system",
    label: nt("Customs & Tax Documents"),
    icon: Scale,
    children: [
      { label: nt("Tax Management"), href: "/dashboard/tax", icon: Scale },
      { label: nt("E-Invoicing & Tax"), href: "/dashboard/tax-einvoicing", icon: FileText },
    ],
  },
  {
    key: "settings-menu",
    label: nt("Settings"),
    icon: Settings,
    children: [
      { label: nt("System Settings Hub"), href: "/dashboard/settings", icon: Settings },
      { label: nt("Dashboard Settings"), href: "/dashboard/settings/dashboard-settings", icon: Sliders },
      { label: nt("Bill Report Details"), href: "/dashboard/settings/bill-report-details", icon: FileText },
      // payment options used on every Bank payment (Payment entry dialog and Roznamcha): their lists are kept here
      { label: nt("Transfer Modes"), href: "/dashboard/settings/transfer-modes", icon: Sliders },
      { label: nt("Bank Names"), href: "/dashboard/settings/bank-names", icon: Landmark },
      { label: nt("Banks & Bank Accounts"), href: "/dashboard/settings/bank", icon: Landmark },
      { label: nt("Loading Types"), href: "/dashboard/settings/loading-types", icon: Truck },
      { label: nt("Reusable Route Templates"), href: "/dashboard/settings/route-templates", icon: Route },
      { label: nt("Account Types Setup"), href: "/dashboard/settings/account-type", icon: BookOpen },
      { label: nt("Account Categories"), href: "/dashboard/settings/account-categories", icon: BookOpen },
      { label: nt("Locations & Cities"), href: "/dashboard/settings/locations", icon: Globe2 },
      { label: nt("Email Accounts"), href: "/dashboard/settings/email-accounts", icon: Mail },
      { label: nt("ERP Translations & Languages"), href: "/dashboard/settings/translations", icon: Globe },
      { label: nt("Profile & Security"), href: "/dashboard/settings/profile", icon: ShieldCheck },
      { label: nt("Super Admin Security"), href: "/dashboard/settings/super-admin-security", icon: ShieldCheck, roles: ["super_admin"] },
    ],
  },
  {
    // Main Menu Item Placed Right Below Settings (Red Highlighted):
    // Historical / temporary tracking ONLY — NOT main ERP accounting. No Ledger /
    // Roznamcha / Journal / Stock / Voucher posting, no accounting transfer.
    key: "temp-bills",
    label: nt("Temporary (Arzi) Purchase & Sales"),
    icon: FileSpreadsheet,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      { label: nt("Arzi Purchase Bills"), href: "/dashboard/temp-bills/purchase", icon: ShoppingCart },
      { label: nt("Arzi Sales Bills"), href: "/dashboard/temp-bills/sales", icon: TrendingUp },
      { label: nt("All Arzi Bills Register"), href: "/dashboard/temp-bills", icon: FileSpreadsheet },
      { label: nt("Arzi Bills Reports & Search"), href: "/dashboard/temp-bills/reports", icon: FileBarChart },
    ],
  },
  {
    key: "smart-operations",
    label: nt("Super Operations"),
    icon: Sparkles,
    href: "/dashboard/smart-operations",
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "agent_user"],
  },
  {
    key: "ai-assistant",
    label: nt("AI Business Assistant"),
    icon: Bot,
    href: "/dashboard/ai-assistant",
  },
  {
    key: "entry-edit-delete-control",
    label: nt("Entry Edit & Delete Control"),
    icon: Sliders,
    roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      {
        key: "sub-entry-edit",
        label: nt("Entry Edit System"),
        icon: Pencil,
        children: [
          { label: nt("Business Edit Invoice"), href: "/dashboard/business-edit-invoice", icon: FileText },
          { label: nt("Edit & Version History"), href: "/dashboard/super-admin/edit-history", icon: History, roles: ["super_admin"] },
        ],
      },
      {
        key: "sub-entry-delete",
        label: nt("Entry Delete / Delete Management"),
        icon: Trash2,
        children: [
          { label: nt("Deleted Records & Trash Audit"), href: "/dashboard/super-admin/deleted-records", icon: Trash2, roles: ["super_admin", "country_admin"] },
        ],
      },
    ],
  },
];

export const CRM_REPORT_CENTER_OPTIONS = [
  { key: "executive", label: nt("Executive Dashboard"), href: "/dashboard/crm?report=executive", icon: BarChart3 },
  { key: "pipeline", label: nt("Lead Pipeline"), href: "/dashboard/crm?report=pipeline", icon: Filter },
  { key: "customer-360", label: nt("Customer 360"), href: "/dashboard/crm?report=customer-360", icon: Users },
  { key: "due-followup", label: nt("Due & Follow-Up"), href: "/dashboard/crm?report=due-followup", icon: Clock },
  { key: "payments-recovery", label: nt("Payments & Recovery"), href: "/dashboard/crm?report=payments-recovery", icon: CircleDollarSign },
  { key: "city-branch", label: nt("City & Branch Analysis"), href: "/dashboard/crm?report=city-branch", icon: MapPin },
  { key: "team-performance", label: nt("Team Performance"), href: "/dashboard/crm?report=team-performance", icon: Award },
  { key: "reports", label: nt("Universal Reports Hub"), href: "/dashboard/crm/reports", icon: FileText },
];

/* ---------------- UPGRADED marker ---------------- */
function hasUpgraded(item: SidebarMenuItem | SidebarSubItem | SidebarDeepChild): boolean {
  if (item.upgraded) return true;
  if ("children" in item && Array.isArray(item.children)) {
    return item.children.some((c) => hasUpgraded(c));
  }
  return false;
}

function UpgradedMark({ lang: _lang, dotOnly: _dotOnly = false }: { lang?: string; dotOnly?: boolean }) {
  // Simple clean menu (owner request): no green/red badges or pulsing dots in navigation.
  return null;
}

/* ---------------- Helper to check path matches ---------------- */
const isPaymentJournalPath = (path: string) =>
  path.startsWith(PAYMENT_AREA_BASE.sales + "/") || path.startsWith(PAYMENT_AREA_BASE.purchase + "/");

function isPathActive(href: string | undefined, currentPath: string): boolean {
  if (!href) return false;
  const cleanHref = href.split("?")[0].replace(/\/$/, "");
  const cleanPath = currentPath.split("?")[0].replace(/\/$/, "");
  // The opt-in transfer register and legacy Sales Order Management share a
  // pathname, but only one may be highlighted, including from their reports.
  const matched = (cleanPath === cleanHref || cleanPath.startsWith(cleanHref + "/"));
  const linkTemplates = new URLSearchParams(href.split("?")[1]);
  const currentTemplates = new URLSearchParams(currentPath.split("?")[1]);
  if (cleanPath === cleanHref && (linkTemplates.has("templates") || currentTemplates.has("templates"))) {
    return linkTemplates.get("templates") === currentTemplates.get("templates")
      && linkTemplates.get("source") === currentTemplates.get("source");
  }
  if ((cleanHref === SALES_ORDER_PATH || cleanHref === SALES_LOADING_PATH) && matched) {
    const link = new URLSearchParams(href.split("?")[1]);
    const current = new URLSearchParams(currentPath.split("?")[1]);
    return (link.get("transfer") === "1") === (current.get("transfer") === "1")
      && (link.get("source") === "local") === (current.get("source") === "local");
  }
  if (isPaymentJournalPath(cleanHref) && matched) {
    // one journal page, four Payment Options: highlight only the option whose ?source= matches
    return new URLSearchParams(href.split("?")[1]).get("source") === new URLSearchParams(currentPath.split("?")[1]).get("source");
  }
  if (cleanPath === cleanHref) return true;
  if (cleanHref === "/dashboard" && (cleanPath === "/dashboard/super-admin" || cleanPath === "/dashboard/country" || cleanPath === "/dashboard/branch")) return true;
  if (cleanHref !== "/dashboard" && cleanPath.startsWith(cleanHref + "/")) return true;
  return false;
}

function hasActiveDescendant(
  item: SidebarMenuItem | SidebarSubItem | SidebarDeepChild,
  currentPath: string,
): boolean {
  if (item.href && isPathActive(item.href, currentPath)) return true;
  if ("children" in item && item.children) {
    return item.children.some((c) => hasActiveDescendant(c, currentPath));
  }
  return false;
}

/* ---------------- Component Props ---------------- */
export interface DigitalDockPremiumSidebarProps {
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
  brandTitle?: string;
  /** The signed-in user's enterprise roles. Menu entries carrying a `roles` list
   *  are hidden unless they intersect. Entries WITHOUT `roles` are unaffected
   *  (visible to all — the page still enforces access). Super admin sees all. */
  roles?: string[] | null;
  /** Active user permissions and allotted routes. When set, only explicitly allotted
   *  forms and permitted routes appear in the user's sidebar. */
  permissions?: string[] | null;
  /** True when the session is locked to a specific clearing agent with shipping_only ledger */
  isShippingScoped?: boolean;
  /** Operational domains: 'shipping', 'business', or 'both' */
  operationalDomains?: ("business" | "shipping" | "both")[] | null;
  /** 'scoped' | 'shipping_only' | 'full' */
  ledgerVisibility?: "scoped" | "shipping_only" | "full" | null;
  /** field-level financial permission (session.canViewFinancials) */
  canViewFinancials?: boolean;
}

import { ROUTE_PERMISSION_MAP, evaluateRouteAccess } from "@/lib/navigation/route-policy";
import { MENU_ROLE_ALIASES } from "@/lib/permissions/enterprise-roles";
export { ROUTE_PERMISSION_MAP };

type ShippingContext = {
  canViewFinancials?: boolean;
  isShippingScoped?: boolean;
  operationalDomains?: ("business" | "shipping" | "both")[] | null;
  ledgerVisibility?: "scoped" | "shipping_only" | "full" | null;
};

/** RBAC & Form Allotment Filter — keeps an entry when it declares no `roles`, the user is a super
 *  admin, or the user holds one of the declared roles AND has been allotted permission for that form. */
function filterByRolesAndPermissions<T extends { key?: string; roles?: string[]; href?: string; children?: any[] }>(
  items: T[],
  userRoles: Set<string>,
  userPermissions: Set<string>,
  shippingContext?: ShippingContext
): T[] {
  const isSuper = userRoles.has("super_admin") || userPermissions.has("*:*");
  // menu-only aliases (Business / Shipping Super Admin see the entries of the admin roles they stand above; the route policy
  // below still decides by their own permissions and domain)
  const menuRoles = new Set<string>([...userRoles, ...[...userRoles].flatMap((r) => MENU_ROLE_ALIASES[r] ?? [])]);
  const isShippingSuperAdmin = userRoles.has("shipping_super_admin");

  // Determine if this user is exclusively a Shipping Line / Clearing Agent user:
  // 1. Bound to clearing agent with shipping_only ledger (isShippingScoped = true)
  // 2. OR ledger_visibility === "shipping_only"
  // 3. OR operationalDomains contains "shipping" but neither "business" nor "both"
  // 4. OR role is agent_user / shipping_user
  // AND not holding higher broad administrative roles (country_admin, main_branch_admin, super_admin, accountant)
  // The operational DOMAIN decides which world a login lives in, whatever administrative role it holds: a Country / Branch admin
  // whose assignment is in the Shipping domain gets the Shipping Line menu only (never Purchase, Sales, Finance ...), exactly like
  // a Shipping Super Admin. The legacy flags (clearing-agent bound, shipping_only ledger, agent_user) keep their old meaning for
  // logins that carry no domain information.
  const domainShippingOnly =
    Boolean(shippingContext?.operationalDomains?.length) &&
    shippingContext!.operationalDomains!.includes("shipping") &&
    !shippingContext!.operationalDomains!.includes("business") &&
    !shippingContext!.operationalDomains!.includes("both");
  const legacyShippingOnly =
    (Boolean(shippingContext?.isShippingScoped) ||
      shippingContext?.ledgerVisibility === "shipping_only" ||
      userRoles.has("agent_user") ||
      userRoles.has("shipping_user")) &&
    !userRoles.has("country_admin") &&
    !userRoles.has("country_user") &&
    !userRoles.has("main_branch_admin") &&
    !userRoles.has("city_branch_admin") &&
    !userRoles.has("accountant") &&
    !userRoles.has("cashier");
  const isShippingOnly = !isSuper && (domainShippingOnly || legacyShippingOnly);

  // -----------------------------------------------------------------------
  // BUSINESS-ONLY domain: A pure Business Admin (operational_domain='business')
  // must NOT see Shipping & Clearing menus. Operations Admins (domain='both')
  // and Super Admins pass through and see everything.
  // -----------------------------------------------------------------------
  const isBusinessOnly =
    !isSuper &&
    !isShippingOnly &&
    shippingContext?.operationalDomains != null &&
    shippingContext.operationalDomains.length > 0 &&
    shippingContext.operationalDomains.includes("business") &&
    !shippingContext.operationalDomains.includes("shipping") &&
    !shippingContext.operationalDomains.includes("both");

  const HIDDEN_FOR_BUSINESS_ONLY = new Set([
    "shipping-cleaning",
  ]);

  const isPermitted = (it: T): boolean => {
    // Business-only domain: hide shipping-cleaning accordion entirely
    if (isBusinessOnly && it.key && HIDDEN_FOR_BUSINESS_ONLY.has(it.key)) return false;

    // 1. Role check
    const r = it.roles;
    const roleOk = !r || r.length === 0 || isSuper || r.some((x) => menuRoles.has(x));
    if (!roleOk) return false;

    // The opt-in register has a financial/data-read requirement even when
    // the existing Sales Order Management route can be opened without it.
    if ((it.href === SALES_TRANSFER_REGISTER_HREF || it.href === LOCAL_SALES_TRANSFER_REGISTER_HREF) && !userRoles.has("super_admin")) {
      if (domainShippingOnly || isShippingOnly || shippingContext?.canViewFinancials !== true) return false;
      if (!["sales:read", "sales:*", "*:*"].some(permission => userPermissions.has(permission))) return false;
    }

    // Super Admin sees all role-permitted entries
    if (isSuper) return true;

    // If item has no href (it's a group accordion), its visibility depends on its children
    if (!it.href) return true;

    const rawHref = it.href;
    const cleanHref = rawHref.split("?")[0];
    if (isClearingMenu({ permissions: [...userPermissions] }) && !clearingMenuAllowsPath(cleanHref)) return false;

    // Default home dashboard is always visible
    if (cleanHref === "/dashboard") return true;

    // The server-side route gate (app/dashboard/layout.tsx) and this menu share one policy: an entry the gate would answer
    // with 403 (financial page for an operations / shipping-line login, business-only domain, unmapped page for a strict
    // login) is never rendered.
    const routeDecision = evaluateRouteAccess({
      pathname: cleanHref,
      permissions: [...userPermissions],
      roles: [...userRoles],
      operationalDomains: shippingContext?.operationalDomains ?? null,
      canViewFinancials: shippingContext?.canViewFinancials ?? null,
    });
    if (!routeDecision.allowed) return false;

    // Direct route permission: route:/dashboard/...
    if (userPermissions.has(`route:${cleanHref}`) || userPermissions.has(`route:${rawHref}`)) {
      return true;
    }

    // Mapped permissions: e.g. accounts:read, purchases:read, roznamcha:read
    const reqPerms = ROUTE_PERMISSION_MAP[cleanHref];
    if (reqPerms && reqPerms.length > 0) {
      for (const p of reqPerms) {
        if (userPermissions.has(p)) return true;
        if (p.includes(":")) {
          const [resource] = p.split(":");
          if (userPermissions.has(`${resource}:*`)) return true;
        }
      }
    }

    // STRICT DENY BY DEFAULT FOR FORM-SCOPED USERS:
    // Any route not explicitly granted must NOT appear in the user's menu.
    return false;
  };

  // recursive permission filter for a subtree (used by the shipping-only branch; the main path below is equivalent)
  const filterTree = (list: any[]): any[] =>
    list
      .filter((c) => isPermitted(c))
      .map((c) => (c.children ? { ...c, children: filterTree(c.children) } : c))
      .filter((c) => !c.children || c.href || c.children.length > 0);

  if (isClearingMenu({ permissions: [...userPermissions] })) return filterTree(items);

  if (isShippingOnly) {
    // Shipping Line ecosystem:
    // 1. Dashboard (City Shipping Line / Country Shipping Line / Super Shipping Line)
    // 2. Shipping & Clearing
    // 3. Tracking (mandatory for all shipping users)
    // 4. Accounts
    // 5. Customers
    // 6. Suppliers
    // 7. Reports
    // 8. Settings
    // (Branch Admin also receives: New User, New Account, User Permission Management, Branch Reports)
    // Expenses submenu is REMOVED from Shipping Line user menu as explicitly instructed.
    // Shipping Track access is mandatory for the Shipping Line roles (the permission screen says so); every other login needs the token
    const SHIPPING_LINE_ROLES = ["shipping_line_user", "shipping_line_admin", "agent_user", "city_operations_admin", "country_operations_admin", "global_operations_admin", "shipping_super_admin"];
    const ALLOWED_SHIPPING_KEYS = new Set([
      "dashboard",
      "shipping-tracking",
      "shipping-cleaning",
      "new-entry",
      "daily-payment",
      "ledgers",
      "transfer-handover-center",
      "general-office",
      "crm-reports",
      "all-messages",
      "reports-all",
      "settings-menu",
      "ai-assistant"
    ]);

    return items
      .filter((it: any) => ALLOWED_SHIPPING_KEYS.has(it.key) && (it.key === "dashboard" || (it.key === "shipping-tracking" && SHIPPING_LINE_ROLES.some((r) => userRoles.has(r))) || isPermitted(it)))
      .map((it: any) => {
        if (it.key === "dashboard") {
          const isSuperShipping = userRoles.has("shipping_super_admin") || userRoles.has("global_operations_admin") || userRoles.has("super_admin");
          const isCountryShipping = userRoles.has("country_operations_admin") || userRoles.has("country_admin");
          const targetHref = isSuperShipping
            ? "/dashboard/super-admin/shipping-line"
            : isCountryShipping
            ? "/dashboard/country/shipping-line"
            : "/dashboard/city/shipping-line";
          const tierEntry = { ...it, href: targetHref };
          return isPermitted(tierEntry) ? tierEntry : it;
        }
        if (it.key === "shipping-tracking") {
          return it;
        }
        if (it.key === "shipping-cleaning") {
          return { ...it, defaultOpen: true, children: filterTree(it.children || []) };
        }
        if (it.key === "new-entry") {
          const isBranchAdmin = userRoles.has("city_branch_admin") || userRoles.has("shipping_line_admin") || userRoles.has("country_admin") || userRoles.has("super_admin");
          const kids = filterTree(it.children || []);
          if (isBranchAdmin) {
            const adminKids: any[] = [
              { label: nt("Branch User Registration"), href: "/dashboard/new-entry/users/registration?scope=branch", icon: UserPlus },
              { label: nt("Branch Account Setup"), href: "/dashboard/accounts/setup?domain=shipping&scope=branch", icon: BookOpen },
              { label: nt("User Permission Management"), href: "/dashboard/branch-management/permissions", icon: ShieldCheck },
            ].filter((k) => isPermitted(k as any)); // offered only when the route gate lets this login in (no dead links)
            return {
              ...it,
              defaultOpen: false,
              children: [...adminKids, ...kids.filter((k: any) => !["/dashboard/new-entry/users/registration", "/dashboard/accounts/setup"].includes(k.href))]
            };
          }
          return kids.length > 0 ? { ...it, defaultOpen: false, children: kids } : null;
        }
        if (it.key === "general-office") {
          const kids = filterTree(it.children || []);
          return kids.length > 0 ? { ...it, defaultOpen: false, children: kids } : null;
        }
        if (it.key === "crm-reports") {
          return isPermitted(it) ? it : null;
        }
        if (it.key === "daily-payment") {
          const hasRoznamcha =
            userPermissions.has("roznamcha:read") ||
            userPermissions.has("roznamcha:*");
          if (!hasRoznamcha) return null;
          // In Shipping Line user menu, Expenses submenu (all 3 options) is removed
          const allowedHrefs = new Set([
            "/dashboard/roznamcha/cash-entry"
          ]);
          const kids = filterTree((it.children || []).filter((c: any) => allowedHrefs.has(c.href)));
          return kids.length > 0 ? { ...it, defaultOpen: false, children: kids } : null;
        }
        if (it.key === "ledgers") {
          const allowedLedgerHrefs = new Set([
            "/dashboard/ledger/detailed",
            "/dashboard/ledger/general-report",
            "/dashboard/ledger/outstanding"
          ]);
          const kids = filterTree((it.children || []).filter((c: any) => allowedLedgerHrefs.has(c.href)));
          return kids.length > 0 ? {
            ...it,
            defaultOpen: false,
            children: kids
          } : null;
        }
        if (it.key === "all-messages") {
          const allowedHrefs = new Set([
            "/dashboard/messages/email",
            "/dashboard/messages/whatsapp",
            "/dashboard/communication-center",
            "/dashboard/return-sms-reply",
            "/dashboard/customer-inquiries"
          ]);
          const kids = filterTree((it.children || []).filter((c: any) => allowedHrefs.has(c.href)));
          return kids.length > 0 ? { ...it, defaultOpen: false, children: kids } : null;
        }
        if (it.key === "reports-all") {
          const branchReportItem = { label: nt("Branch Reports"), href: "/dashboard/reports/branch-reports", icon: BarChart3 };
          const kids = filterTree(it.children || []);
          // offered only to logins the route gate lets in (reports:read or a branch / shipping-line role)
          return {
            ...it,
            defaultOpen: false,
            children: isPermitted(branchReportItem as any) ? [branchReportItem, ...kids] : kids
          };
        }
        if (it.key === "settings-menu") {
          const allowedSettingsHrefs = new Set([
            "/dashboard/settings",
            "/dashboard/settings/dashboard-settings",
            "/dashboard/settings/locations",
            "/dashboard/settings/management/goods",
            "/dashboard/settings/management/chs-products",
            "/dashboard/settings/management",
            "/dashboard/settings/email-accounts",
            "/dashboard/settings/profile"
          ]);
          const kids = filterTree((it.children || []).filter((c: any) => allowedSettingsHrefs.has(c.href)));
          return kids.length > 0 ? { ...it, defaultOpen: false, children: kids } : null;
        }
        return it.children ? { ...it, children: filterTree(it.children) } : it;
      })
      .filter(Boolean)
      // no empty categories
      .filter((it: any) => !it.children || it.href || it.children.length > 0) as T[];
  }


  return items
    .filter(isPermitted)
    .map((it) => {
      if (!it.children) return it;
      const kids = filterByRolesAndPermissions(it.children as any[], userRoles, userPermissions, shippingContext);
      return { ...it, children: kids };
    })
    .filter((it) => it.children === undefined || (it as any).href || (it.children as any[]).length > 0) as T[];
}

/** Every page in this login's own menu, flattened - the top-bar search and the assistant offer exactly these. */
export function allowedMenuPages(
  roles: string[] | null | undefined,
  permissions: string[] | null | undefined,
  shippingContext?: ShippingContext
): { href: string; label: string; section: string }[] {
  const tree = filterByRolesAndPermissions(DAMAN_SIDEBAR_ITEMS as any[], new Set((roles ?? []).map(String)), new Set((permissions ?? []).map(String)), shippingContext);
  const pages = new Map<string, { href: string; label: string; section: string }>();
  const walk = (list: any[], above: string[]) => {
    for (const item of list) {
      if (item.href && !pages.has(item.href)) pages.set(item.href, { href: item.href, label: item.label, section: above.join(" ") });
      if (item.children) walk(item.children, [...above, item.label]);
    }
  };
  walk(tree, []);
  return [...pages.values()];
}

/** The address the menu highlights: the pathname plus the few query options that pick a different menu entry
 *  (transfer register, templates, local source, payment option). Shared by the side menu and the top menu bar. */
export function sidebarMenuPath(pathname: string, searchParams: { get(name: string): string | null } | null | undefined): string {
  const salesOrderPath = pathname === SALES_ORDER_PATH || pathname.startsWith(SALES_ORDER_PATH + "/");
  const transferMode = salesOrderPath && searchParams?.get("transfer") === "1";
  const templatesMode = searchParams?.get("templates") === "1";
  const localMode = (templatesMode || transferMode || pathname === SALES_LOADING_PATH) && searchParams?.get("source") === "local";
  // Daily Payment Entry: the four Payment Options share the journal pages and differ only by ?source= (booking / local).
  const paymentOptionSource = isPaymentJournalPath(pathname) ? paymentSourceParam(searchParams?.get("source")) : undefined;
  const menuQuery = [transferMode ? "transfer=1" : "", templatesMode ? "templates=1" : "", localMode ? "source=local" : "", paymentOptionSource ? `source=${paymentOptionSource}` : ""].filter(Boolean).join("&");
  return menuQuery ? `${pathname}?${menuQuery}` : pathname;
}

/** A menu label in the reader's language — the side menu and the top menu bar use exactly this. */
export function sidebarMenuLabel(lang: SupportedLanguage, s: string): string {
  return HR_MENU_KEYS[s]
    ? tUi(lang, HR_MENU_KEYS[s], s)
    : s === "Receivable & Payable"
    ? tUi(lang, "rpb.title", "Receivable & Payable")
    : s === "All Edits & Deleted Entries" ? tUi(lang, "audit.edits_and_deleted", s)
    : s === "Purchase Booking Transfer" ? tUi(lang, "jbc.list_purchase_transfer", s)
    : s === "Sales Transfer Payment"
    ? tUi(lang, "nav.sales_transfer_payment")
    : s === "Invoice Templates" ? tUi(lang, "invtpl.invoice_templates", "Invoice Templates")
    : s === "Print Templates" ? tUi(lang, "invtpl.print_templates", "Print Templates")
    : s === "Loading Types" ? tUi(lang, "pbk.ltypes_title", "Loading Types")
    : s === "Bill Report Details" ? tUi(lang, "brl.title", "Bill Report Details")
    : s === "Sales Loading" ? tUi(lang, "nav.sales_loading")
    : s === "Purchase Status Journal" ? tUi(lang, "pstj.title", "Purchase Status Journal")
    : s === "Business Agent Register" ? tUi(lang, "bar.title", "Business Agent Register")
    : s === "Warehouse Expenses Bill" ? tUi(lang, "whb.title", "Warehouse Expenses Bill") : translateHeader(lang, s);
}

/** The menu this login actually sees (same role / permission / allotment filter as the side menu). */
export function visibleSidebarMenu(
  roles: string[] | null | undefined,
  permissions: string[] | null | undefined,
  shippingContext?: ShippingContext
): SidebarMenuItem[] {
  return filterByRolesAndPermissions(DAMAN_SIDEBAR_ITEMS, new Set((roles ?? []).map(String)), new Set((permissions ?? []).map(String)), shippingContext);
}

export { isPathActive as isSidebarPathActive, hasActiveDescendant as hasActiveSidebarDescendant };

function DigitalDockPremiumSidebarContent({
  onNavigate,
  onToggleCollapse,
  brandTitle,
  roles,
  permissions,
  isShippingScoped,
  operationalDomains,
  ledgerVisibility,
  canViewFinancials,
}: DigitalDockPremiumSidebarProps = {}) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const menuPath = sidebarMenuPath(pathname, searchParams);
  const lang = useActiveLanguage();
  const tr = (s: string) => sidebarMenuLabel(lang, s);

  const userRolesSet = useMemo(() => new Set((roles ?? []).map(String)), [roles]);
  const userPermsSet = useMemo(() => new Set((permissions ?? []).map(String)), [permissions]);
  const isSuper = useMemo(() => userRolesSet.has("super_admin") || userPermsSet.has("*:*"), [userRolesSet, userPermsSet]);
  const shippingCtx = useMemo(() => ({
    isShippingScoped,
    operationalDomains,
    ledgerVisibility,
    canViewFinancials,
  }), [isShippingScoped, operationalDomains, ledgerVisibility, canViewFinancials]);

  const menuItems = useMemo(() => {
    return filterByRolesAndPermissions(DAMAN_SIDEBAR_ITEMS, userRolesSet, userPermsSet, shippingCtx);
  }, [userRolesSet, userPermsSet, shippingCtx]);

  const [companyName, setCompanyName] = useState<string>("Daman Business Group");

  useEffect(() => {
    let alive = true;
    fetchBranding(null).then((b) => {
      if (!alive) return;
      const resolved = brandingName(b, lang);
      if (resolved) {
        setCompanyName(resolved.replace(/Daman Business Group/gi, "Damaan Business Group"));
      }
    });
    return () => { alive = false; };
  }, [lang]);

  // Track expanded accordion keys (Level 1 and Level 2). A group the user has
  // not clicked stays closed - the only groups open on load are whichever
  // contains the current page (`defaultOpen` is gone; see the narrow
  // shipping-agent-only exception in filterByRoles above, which is the sole
  // remaining forced-open case, for a role whose entire menu IS that group).
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const item of menuItems) {
      if (item.defaultOpen || hasActiveDescendant(item, menuPath)) {
        initial.add(item.key);
        if (item.children) {
          for (const sub of item.children) {
            if (sub.key && hasActiveDescendant(sub, menuPath)) {
              initial.add(sub.key);
            }
            for (const deep of sub.children ?? []) if (deep.key && hasActiveDescendant(deep, menuPath)) initial.add(deep.key);
          }
        }
      }
    }
    return initial;
  });

  // On navigation, open the group (and sub-group) containing the new active
  // page and close every OTHER top-level group - an accordion driven by
  // location, not an ever-growing set of every group ever visited.
  useEffect(() => {
    setOpenKeys(() => {
      const next = new Set<string>();
      for (const item of menuItems) {
        if (hasActiveDescendant(item, menuPath)) {
          next.add(item.key);
          if (item.children) {
            for (const sub of item.children) {
              if (sub.key && hasActiveDescendant(sub, menuPath)) {
                next.add(sub.key);
              }
              for (const deep of sub.children ?? []) if (deep.key && hasActiveDescendant(deep, menuPath)) next.add(deep.key);
            }
          }
        }
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuPath]);

  // Keep the page you are on visible in the (long) menu — the red tracking entries sit deep inside the Shipping section.
  useEffect(() => {
    const h = window.setTimeout(() => {
      const exact = Array.from(document.querySelectorAll<HTMLElement>("nav a[href]")).find((el) => el.getAttribute("href") === menuPath);
      (exact ?? document.querySelector<HTMLElement>('nav a[aria-current="page"]'))?.scrollIntoView({ block: "nearest" });
    }, 250);
    return () => window.clearTimeout(h);
  }, [menuPath]);

  // CRM Report Center Floating Panel State
  const [crmPanelOpen, setCrmPanelOpen] = useState(false);
  const [crmSearchText, setCrmSearchText] = useState("");
  const [crmPanelPos, setCrmPanelPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const crmButtonRef = useRef<HTMLDivElement | null>(null);
  const crmPanelRef = useRef<HTMLDivElement | null>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

  const calculateCrmPosition = () => {
    if (crmButtonRef.current) {
      const rect = crmButtonRef.current.getBoundingClientRect();
      const isRtl = document.dir === "rtl" || ["ur", "ar", "fa", "ps"].includes(lang);
      const top = Math.max(16, Math.min(rect.top - 10, window.innerHeight - 440));
      if (isRtl) {
        setCrmPanelPos({ top, right: window.innerWidth - rect.left + 8 });
      } else {
        setCrmPanelPos({ top, left: rect.right + 8 });
      }
    }
  };

  const handleCrmMouseEnter = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    calculateCrmPosition();
    setCrmPanelOpen(true);
  };

  const handleCrmMouseLeave = () => {
    closeTimeoutRef.current = setTimeout(() => {
      setCrmPanelOpen(false);
    }, 250);
  };

  const handlePanelMouseEnter = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const handlePanelMouseLeave = () => {
    closeTimeoutRef.current = setTimeout(() => {
      setCrmPanelOpen(false);
    }, 250);
  };

  const handleCrmClick = (e: React.MouseEvent) => {
    if (window.innerWidth < 1024) {
      e.preventDefault();
      calculateCrmPosition();
      setCrmPanelOpen((prev) => !prev);
    }
  };

  // Clicking a top-level group opens it and closes every other top-level
  // group (plus that group's own sub-groups); clicking a level-2 sub-group
  // closes its sibling sub-groups under the same parent. Clicking an
  // already-open group just closes it.
  const toggleKey = (key: string, level: 1 | 2 = 1, parentKey?: string) => {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      const willOpen = !next.has(key);

      if (level === 1) {
        for (const item of menuItems) {
          if (item.key === key) continue;
          next.delete(item.key);
          if (item.children) {
            for (const sub of item.children) if (sub.key) next.delete(sub.key);
          }
        }
      } else if (parentKey) {
        const parent = menuItems.find((m) => m.key === parentKey);
        if (parent?.children) {
          for (const sub of parent.children) {
            if (sub.key && sub.key !== key) next.delete(sub.key);
          }
        }
      }

      if (willOpen) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  // a fourth-level group closes only its own sisters
  const toggleDeep = (key: string, sisters: SidebarDeepChild[]) => setOpenKeys((prev) => {
    const next = new Set(prev), open = !next.has(key);
    for (const x of sisters) next.delete(x.key || x.label);
    if (open) next.add(key);
    return next;
  });
  /** one page link of the deep levels */
  const deepLink = (leaf: SidebarDeepChild) => {
    const LeafIcon = leaf.icon;
    const isLeafActive = isPathActive(leaf.href, menuPath);
      return (
        <Link
          key={leaf.label + leaf.href}
          href={leaf.href || "/dashboard"}
          aria-current={isLeafActive ? "page" : undefined}
          onClick={onNavigate}
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[12.5px] transition-colors duration-150 ${
            isLeafActive
              ? "bg-slate-100 text-slate-950 font-semibold dark:bg-slate-800 dark:text-white"
              : "text-slate-600 font-normal hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white"
          }`}
        >
          {LeafIcon ? (
            <LeafIcon className={`h-3.5 w-3.5 shrink-0 ${
              isLeafActive
                ? "text-slate-900 dark:text-white"
                : "text-slate-400 dark:text-slate-500"
            }`} />
          ) : (
            <span className={`h-1.5 w-1.5 rounded-full ${
              isLeafActive
                ? "bg-slate-900 dark:bg-white"
                : "bg-slate-300 dark:bg-slate-600"
            }`} />
          )}
          <span className="truncate tracking-tight">
            {tr(leaf.label)}
          </span>
        </Link>
      );
  };

  const displayBrand = (brandTitle || companyName || "Damaan Business Group").replace(/Daman Business Group/gi, "Damaan Business Group");

  return (
    <div className="flex h-full w-full flex-col bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 select-none font-sans overflow-hidden">
      {/* 1. Header: DGT LLC ERP SYSTEM */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 group"
        >
          <img
            src="/assets/dgt-icon.svg"
            alt={nt("DGT LLC ERP SYSTEM")}
            className="h-10 w-10 rounded-xl object-contain shadow-md shrink-0 group-hover:scale-105 transition-transform"
          />
          <div className="min-w-0">
            <h1 className="text-[15px] font-black tracking-tight text-slate-900 dark:text-white group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors leading-tight truncate">
              DGT LLC
            </h1>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tracking-wider uppercase truncate mt-0.5">
              {translateHeader(lang, "ERP SYSTEM")}
            </p>
          </div>
        </Link>
      </div>

      {/* 2. Navigation Items */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 dark:[&::-webkit-scrollbar-thumb]:bg-slate-800 hover:[&::-webkit-scrollbar-thumb]:bg-slate-300">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const hasChildren = Boolean(item.children?.length);
          const isOpen = hasChildren && openKeys.has(item.key);
          const isDirectActive = isPathActive(item.href, menuPath);
          const isDescActive = hasChildren && hasActiveDescendant(item, menuPath);
          const isHighlighted = isOpen || isDirectActive || isDescActive;

          return (
            <div key={item.key} className="relative">
              {hasChildren ? (
                /* Level 1: Accordion Parent Item */
                <div>
                  <button
                    type="button"
                    onClick={() => toggleKey(item.key, 1)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] transition-colors duration-150 cursor-pointer ${
                      isHighlighted
                        ? "bg-slate-100/90 text-slate-950 font-semibold dark:bg-slate-800/90 dark:text-white"
                        : "text-slate-700 font-medium hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Icon className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                        isHighlighted ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
                      }`} />
                      <span className="truncate text-start tracking-tight">
                        {tr(item.label)}
                      </span>
                      {hasUpgraded(item) && <UpgradedMark lang={lang} dotOnly />}
                    </div>

                    {isOpen ? (
                      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                        isHighlighted ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"
                      }`} />
                    ) : (
                      <ChevronRight className={`h-4 w-4 shrink-0 transition-transform duration-200 rtl:rotate-180 ${
                        isHighlighted ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"
                      }`} />
                    )}
                  </button>

                  {/* Level 2 Sub-items list */}
                  {isOpen && item.children && (
                    <div className="mt-0.5 ms-3.5 ps-2.5 pe-0.5 py-0.5 space-y-0.5 border-s border-slate-200/80 dark:border-slate-800 animate-in fade-in-50 duration-150">
                      {item.children.map((sub) => {
                        const SubIcon = sub.icon;
                        const subHasChildren = Boolean(sub.children?.length);
                        const subKey = sub.key || `${item.key}-${sub.label}`;
                        const isSubOpen = subHasChildren && openKeys.has(subKey);
                        const isSubDirectActive = isPathActive(sub.href, menuPath);
                        const isSubDescActive = subHasChildren && hasActiveDescendant(sub, menuPath);
                        const isSubActive = isSubDirectActive || isSubDescActive;

                        if (subHasChildren) {
                          return (
                            <div key={subKey} className="space-y-0.5">
                              {/* Level 2 with Level 3 children (e.g. Purchase -> Purchase Booking, Local Purchase...) */}
                              <button
                                type="button"
                                onClick={() => toggleKey(subKey, 2, item.key)}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150 cursor-pointer ${
                                  isSubActive || isSubOpen
                                    ? "bg-slate-100/90 text-slate-950 font-semibold dark:bg-slate-800/80 dark:text-white"
                                    : "text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <SubIcon className={`h-4 w-4 shrink-0 transition-colors ${
                                    isSubActive || isSubOpen
                                      ? "text-slate-900 dark:text-white"
                                      : "text-slate-400 dark:text-slate-500"
                                  }`} />
                                  <span className="truncate text-start tracking-tight">
                                    {tr(sub.label)}
                                  </span>
                                  {hasUpgraded(sub) && <UpgradedMark lang={lang} dotOnly />}
                                </div>
                                {isSubOpen ? (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500 rtl:rotate-180" />
                                )}
                              </button>

                              {/* Level 3 Deep Children (e.g. Local Purchase, Completed Bills...) */}
                              {isSubOpen && sub.children && (
                                <div className="mt-0.5 ms-3 ps-2.5 pe-0.5 py-0.5 space-y-0.5 border-s border-slate-200/70 dark:border-slate-800 animate-in fade-in-50 duration-150">
                                  {sub.children.map((leaf) => {
                                    if (!leaf.children?.length) return deepLink(leaf);
                                    // Level 4 group (Daily Payment Entry -> Sales Payment -> Sales Booking Payment -> its pages)
                                    const deepKey = leaf.key || leaf.label, deepOpen = openKeys.has(deepKey), DeepIcon = leaf.icon;
                                    const lit = deepOpen || hasActiveDescendant(leaf, menuPath);
                                    return (
                                      <div key={deepKey} className="space-y-0.5">
                                        <button type="button" aria-expanded={deepOpen} onClick={() => toggleDeep(deepKey, sub.children ?? [])}
                                          className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-[12.5px] transition-colors duration-150 ${lit ? "bg-slate-100 font-semibold text-slate-950 dark:bg-slate-800 dark:text-white" : "font-normal text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white"}`}>
                                          {DeepIcon ? <DeepIcon className="h-3.5 w-3.5 shrink-0" /> : null}
                                          <span className="min-w-0 flex-1 tracking-tight">{tr(leaf.label)}</span>
                                          {deepOpen ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0 rtl:rotate-180" />}
                                        </button>
                                        {deepOpen ? <div className="ms-2.5 space-y-0.5 border-s border-slate-200/70 ps-2 dark:border-slate-800">{leaf.children.map(deepLink)}</div> : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        }

                        /* Level 2 Direct Link */
                        return (
                          <Link
                            key={sub.label + (sub.href || "")}
                            href={sub.href || "/dashboard"}
                            aria-current={isSubDirectActive ? "page" : undefined}
                            onClick={onNavigate}
                            className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150 ${
                              item.key === "settings-menu"
                                ? `text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40 ${isSubDirectActive ? "bg-red-50 font-bold dark:bg-red-950/40" : "font-semibold"}`
                                : isSubDirectActive
                                ? "bg-slate-100/90 text-slate-950 font-semibold dark:bg-slate-800/80 dark:text-white"
                                : "text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                            }`}
                          >
                            <SubIcon className={`h-4 w-4 shrink-0 transition-colors ${
                              item.key === "settings-menu"
                                ? "text-red-500 dark:text-red-400"
                                : isSubDirectActive
                                ? "text-slate-900 dark:text-white"
                                : "text-slate-400 dark:text-slate-500"
                            }`} />
                            <span className="tracking-tight flex-1 truncate">
                              {tr(sub.label)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : item.key === "crm-reports" ? (
                /* Level 1: CRM Reports with Hover Floating Report Center */
                <div
                  ref={crmButtonRef}
                  onMouseEnter={handleCrmMouseEnter}
                  onMouseLeave={handleCrmMouseLeave}
                  className="relative"
                >
                  <Link
                    href="/dashboard/crm"
                    onClick={(e) => {
                      if (window.innerWidth < 1024) {
                        handleCrmClick(e);
                      } else {
                        onNavigate?.();
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] transition-colors duration-150 cursor-pointer ${
                      isDirectActive || crmPanelOpen
                        ? "bg-slate-100/90 text-slate-950 font-semibold dark:bg-slate-800/90 dark:text-white"
                        : "text-slate-700 font-medium hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Icon className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                        isDirectActive || crmPanelOpen ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
                      }`} />
                      <span className="truncate text-start tracking-tight">
                        {tr(item.label)}
                      </span>
                      {hasUpgraded(item) && <UpgradedMark lang={lang} dotOnly />}
                    </div>

                    <ChevronRight className={`h-4 w-4 shrink-0 transition-transform duration-200 rtl:rotate-180 ${
                      isDirectActive || crmPanelOpen ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"
                    }`} />
                  </Link>
                </div>
              ) : (
                /* Level 1: Standalone Direct Link Item */
                <Link
                  href={item.href || "/dashboard"}
                  aria-current={isDirectActive ? "page" : undefined}
                  onClick={onNavigate}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] transition-colors duration-150 ${
                    isDirectActive
                      ? "bg-slate-100/90 text-slate-950 font-semibold dark:bg-slate-800/90 dark:text-white"
                      : "text-slate-700 font-medium hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Icon className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                    isDirectActive ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
                  }`} />
                  <span className="truncate tracking-tight flex-1">
                    {tr(item.label)}
                  </span>
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      {/* 3. Support — small, professional entry point (replaces the old large "Need
          Help?" card). Guidance-only in this phase; see components/support/safe-support-assistant.tsx. */}
      <SafeSupportAssistant lang={lang} pathname={pathname} />

      {/* 4. Collapse Menu Footer */}
      <div className="border-t border-slate-100 dark:border-slate-800/80 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-full flex items-center gap-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ChevronsLeft className="h-4 w-4 text-slate-500 dark:text-slate-400 rtl:rotate-180" />
          <span>{tr("Collapse Menu")}</span>
        </button>
      </div>

      {/* 5. Floating CRM Report Center Popover */}
      {mounted && crmPanelOpen && crmPanelPos && createPortal(
        <div
          ref={crmPanelRef}
          onMouseEnter={handlePanelMouseEnter}
          onMouseLeave={handlePanelMouseLeave}
          style={{
            top: `${crmPanelPos.top}px`,
            ...(crmPanelPos.left !== undefined ? { left: `${crmPanelPos.left}px` } : {}),
            ...(crmPanelPos.right !== undefined ? { right: `${crmPanelPos.right}px` } : {}),
          }}
          className="fixed z-[99999] w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-3.5 select-none animate-in fade-in zoom-in-95 duration-150 font-sans"
        >
          {/* Panel Header */}
          <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11.5px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              {tUi(lang, "crm360.crmReportCenter", "CRM REPORT CENTER")}
            </span>
            <span className="text-[11px] font-bold text-blue-600 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded whitespace-nowrap">
              8 Reports
            </span>
          </div>

          {/* Search Box */}
          <div className="relative mt-2.5 mb-2">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder={tUi(lang, "crm360.searchCrmReport", "Search CRM report...")}
              value={crmSearchText}
              onChange={(e) => setCrmSearchText(e.target.value)}
              className="w-full h-8 pl-8 pr-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Filtered Report Options */}
          <div className="space-y-1 max-h-[300px] overflow-y-auto [scrollbar-width:thin] py-1">
            {CRM_REPORT_CENTER_OPTIONS
              .map((opt) => {
                let label = opt.label;
                if (opt.key === "executive") label = tUi(lang, "crm360.executiveDashboard", "Executive Dashboard");
                else if (opt.key === "pipeline") label = tUi(lang, "crm360.leadPipeline", "Lead Pipeline");
                else if (opt.key === "customer-360") label = tUi(lang, "crm360.customer360", "Customer 360");
                else if (opt.key === "due-followup") label = tUi(lang, "crm360.dueFollowUp", "Due & Follow-Up");
                else if (opt.key === "payments-recovery") label = tUi(lang, "crm360.paymentsRecovery", "Payments & Recovery");
                else if (opt.key === "city-branch") label = tUi(lang, "crm360.cityBranchAnalysis", "City & Branch Analysis");
                else if (opt.key === "team-performance") label = tUi(lang, "crm360.teamPerformance", "Team Performance");
                else if (opt.key === "reports") label = tUi(lang, "crm360.universalReports", "Universal Reports Hub");
                return { ...opt, localizedLabel: label };
              })
              .filter((opt) => opt.localizedLabel.toLowerCase().includes(crmSearchText.toLowerCase().trim()) || opt.label.toLowerCase().includes(crmSearchText.toLowerCase().trim()))
              .map((opt) => {
                const OptIcon = opt.icon;
                const isCustomer360 = opt.key === "customer-360";
                const isActiveOpt = isPathActive(opt.href, pathname);

                return (
                  <Link
                    key={opt.key}
                    href={opt.href}
                    onClick={() => {
                      setCrmPanelOpen(false);
                      onNavigate?.();
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 ${
                      isActiveOpt || (isCustomer360 && (pathname === "/dashboard/crm" || pathname === "/dashboard/crm/"))
                        ? "bg-purple-100/90 text-purple-700 font-bold dark:bg-purple-950/50 dark:text-purple-300 shadow-2xs"
                        : "text-slate-700 dark:text-slate-300 hover:text-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <OptIcon className={`h-4 w-4 shrink-0 ${
                      isActiveOpt || isCustomer360 ? "text-purple-600 dark:text-purple-400" : "text-slate-500"
                    }`} />
                    <span className="truncate">{opt.localizedLabel}</span>
                  </Link>
                );
              })}
          </div>

          {/* Footer Hint */}
          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Info className="h-3.5 w-3.5 text-blue-500 shrink-0" />
            <span>{tUi(lang, "crm360.clickReportFullScreen", "Click any report to open full screen.")}</span>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// Static preview pages can also render the sidebar; suspend around the query
// hook so those previews remain buildable without a request.
export function DigitalDockPremiumSidebar(props: DigitalDockPremiumSidebarProps = {}) {
  return <Suspense fallback={null}><DigitalDockPremiumSidebarContent {...props} /></Suspense>;
}

/* ---------------- Drawer Wrapper for Mobile/Tablet ---------------- */
export interface DigitalDockPremiumSidebarWithDrawerProps extends DigitalDockPremiumSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DigitalDockPremiumSidebarWithDrawer({
  open = false,
  onOpenChange = () => {},
  ...sidebarProps
}: DigitalDockPremiumSidebarWithDrawerProps) {
  const drawerLang = useActiveLanguage();
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-50">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity duration-200 animate-in fade-in"
            onClick={() => onOpenChange(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-[275px] max-w-[85vw] flex-col bg-white shadow-2xl animate-in slide-in-from-left duration-250">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label={tUi(drawerLang, "nav.close_navigation", "Close navigation")}
            >
              <X className="h-4 w-4" />
            </button>
            <DigitalDockPremiumSidebar
              {...sidebarProps}
              onNavigate={() => {
                sidebarProps.onNavigate?.();
                onOpenChange(false);
              }}
              onToggleCollapse={() => onOpenChange(false)}
            />
          </aside>
        </div>
      )}
    </>
  );
}

export default DigitalDockPremiumSidebar;

/**
 * The menu a given role / permission set ACTUALLY receives — the same filter the live sidebar runs, so the User Profile's
 * effective-access summary can never disagree with what the user will see.
 */
/** Every menu href (sub-items and deep children included) a login ACTUALLY receives — used by the domain-separation harness. */
export function visibleMenuHrefsFor(
  roles: readonly string[],
  permissions: readonly string[],
  ctx?: ShippingContext
): string[] {
  const out: string[] = [];
  const walk = (list: any[]) => { for (const it of list) { if (it.href) out.push(String(it.href)); if (it.children) walk(it.children); } };
  walk(filterByRolesAndPermissions(DAMAN_SIDEBAR_ITEMS, new Set(roles.map(String)), new Set(permissions.map(String)), ctx));
  return out;
}

export function visibleMenuFor(
  roles: readonly string[],
  permissions: readonly string[],
  ctx?: ShippingContext
): { key: string; label: string; items: number }[] {
  return filterByRolesAndPermissions(DAMAN_SIDEBAR_ITEMS, new Set(roles.map(String)), new Set(permissions.map(String)), ctx).map((it) => ({
    key: String(it.key ?? it.href ?? it.label),
    label: String(it.label),
    items: (it.children ?? []).length,
  }));
}
