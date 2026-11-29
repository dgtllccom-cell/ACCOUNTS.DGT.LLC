import type { Route } from "next";
import type { EnterpriseRole } from "@/lib/permissions/enterprise-roles";
import type { UiKey } from "@/lib/i18n/ui";

export type SidebarIconKey =
  | "layout-dashboard"
  | "list-plus"
  | "building-2"
  | "users"
  | "gantt"
  | "file-text"
  | "clipboard-list"
  | "book-open"
  | "banknote"
  | "scroll-text"
  | "settings"
  | "bar-chart"
  | "bar-chart-3"
  | "message-square"
  | "mail"
  | "bell"
  | "palette"
  | "search"
  | "truck"
  | "video"
  | "globe"
  | "send"
  | "shield-check"
  | "package"
  | "shopping-bag"
  | "clock"
  | "calendar"
  | "badge"
  | "user-check"
  | "shield"
  | "check-square"
  | "coins"
  | "calculator"
  | "file-spreadsheet"
  | "scale"
  | "phone"
  | "credit-card"
  | "warehouse"
  | "flag"
  | "lock"
  | "trending-up"
  | "rotate-ccw";

export type SidebarNode = {
  key: string;
  labelKey: UiKey;
  iconKey?: SidebarIconKey;
  href?: Route;
  roles?: EnterpriseRole[];
  permission?: PermissionRequirement;
  menuSettingKey?: string;
  children?: SidebarNode[];
  metadata?: Record<string, any>;
};

type PermissionRequirement = {
  resource: string;
  action: string;
};

export type SidebarMenuVisibilityMap = Record<string, boolean>;

export const sidebarTree: SidebarNode[] = [
  {
    key: "dashboard",
    labelKey: "nav.dashboard",
    iconKey: "layout-dashboard",
    href: "/dashboard" as Route,
    children: [
      {
        key: "dash-super",
        labelKey: "nav.super_admin_dashboard",
        href: "/dashboard/super-admin" as Route,
        roles: ["super_admin"]
      },
      {
        key: "dash-country",
        labelKey: "nav.country_dashboard",
        href: "/dashboard/country" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin"]
      },
      {
        key: "dash-city",
        labelKey: "nav.city_dashboard",
        href: "/dashboard/city" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
      },
      {
        key: "dash-logistics",
        labelKey: "nav.shipping_clearing",
        href: "/dashboard/logistics" as Route,
        roles: ["super_admin", "agent_user"]
      }
    ]
  },
  {
    key: "new-entry",
    labelKey: "nav.new_entry" as any,
    iconKey: "list-plus",
    roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      {
        key: "new-entry-branch-group",
        labelKey: "nav.branch_setup_network" as any,
        iconKey: "building-2",
        roles: ["super_admin", "country_admin", "main_branch_admin"],
        children: [
          {
            key: "new-entry-country-branch",
            labelKey: "nav.country_branch" as any,
            href: "/dashboard/new-entry/branch-entry/country-branch" as Route,
            roles: ["super_admin"]
          },
          {
            key: "new-entry-city-branch",
            labelKey: "nav.city_branch" as any,
            href: "/dashboard/new-entry/branch-entry/city-branch" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
          },
          {
            key: "new-entry-super-admin-branch",
            labelKey: "nav.super_admin_branch" as any,
            href: "/dashboard/new-entry/branches/super-admin" as Route,
            roles: ["super_admin"]
          },
          {
            key: "new-entry-branch-general-report",
            labelKey: "nav.branch_general_report" as any,
            href: "/dashboard/branch-management/general-report" as Route,
            roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
          },
          {
            key: "new-entry-location-management",
            labelKey: "nav.locations_management" as any,
            href: "/dashboard/settings/locations" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin"]
          }
        ]
      },
      {
        key: "new-entry-user-group",
        labelKey: "nav.user_entry" as any,
        iconKey: "user-check",
        roles: ["super_admin", "country_admin", "main_branch_admin"],
        children: [
          {
            key: "new-entry-user-registration",
            labelKey: "nav.new_user_registration" as any,
            href: "/dashboard/new-entry/users/registration" as Route,
            roles: ["super_admin"]
          },
          {
            key: "new-entry-users-all-report",
            labelKey: "nav.user_general_report" as any,
            href: "/dashboard/new-entry/users/all" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin"]
          },
          {
            key: "new-entry-user-super-admin",
            labelKey: "nav.super_admin_user" as any,
            href: "/dashboard/new-entry/users/super-admin" as Route,
            roles: ["super_admin"]
          },
          {
            key: "new-entry-user-country",
            labelKey: "nav.country_user" as any,
            href: "/dashboard/new-entry/users/country" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin"]
          },
          {
            key: "new-entry-user-branch",
            labelKey: "nav.branch_user" as any,
            href: "/dashboard/new-entry/users/branch" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
          }
        ]
      },
      {
        key: "new-entry-account-group",
        labelKey: "nav.accounts" as any,
        iconKey: "book-open",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"],
        children: [
          {
            key: "new-entry-account-setup",
            labelKey: "nav.new_account" as any,
            href: "/dashboard/accounts/setup" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          },
          {
            key: "new-entry-account-ledger",
            labelKey: "nav.ledger_account" as any,
            href: "/dashboard/ledger/new" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          },
          {
            key: "new-entry-account-report",
            labelKey: "nav.new_account_general_report" as any,
            href: "/dashboard/new-entry/accounts/general-report" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          }
        ]
      },
      {
        key: "new-entry-employee",
        labelKey: "nav.register_employee" as any,
        iconKey: "users",
        href: "/dashboard/general-office/employees" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "general-office-share-forms",
        labelKey: "nav.share_form_external_link" as any,
        iconKey: "send",
        href: "/dashboard/general-office/employees?tab=share-forms" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "new-entry-hub",
        labelKey: "nav.new_entry_hub" as any,
        iconKey: "gantt",
        href: "/dashboard/new-entry" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      }
    ]
  },
  {
    key: "ledgers",
    labelKey: "nav.ledgers",
    iconKey: "book-open",
    children: [
      {
        key: "ledgers-new",
        labelKey: "nav.new_ledger",
        href: "/dashboard/ledger/new" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "ledgers-detailed",
        labelKey: "nav.ledger_detailed",
        href: "/dashboard/ledger/detailed" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "ledgers-general-report",
        labelKey: "nav.ledger_general_report",
        href: "/dashboard/ledger/general-report" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
      },
      {
        key: "ledgers-outstanding",
        labelKey: "nav.ledger_outstanding",
        href: "/dashboard/ledger/outstanding" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
      }
    ]
  },
  {
    key: "journal",
    labelKey: "nav.journal",
    iconKey: "banknote",
    children: [
      {
        key: "purchase-order-payment",
        labelKey: "nav.purchase_order_payment",
        iconKey: "banknote",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
        children: [
          {
            key: "purchase-booking-payments",
            labelKey: "nav.purchase_booking_payments",
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
            children: [
              {
                key: "purchase-booking-payment-advance",
                labelKey: "nav.purchase_order_payment_advance",
                href: "/dashboard/journal/purchase-order-payment/advance?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "purchase-booking-payment-remaining",
                labelKey: "nav.purchase_order_payment_remaining",
                href: "/dashboard/journal/purchase-order-payment/remaining?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "purchase-booking-payment-charges",
                labelKey: "nav.purchase_order_payment_charges",
                href: "/dashboard/journal/purchase-order-payment/charges?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "purchase-booking-payment-history",
                labelKey: "nav.purchase_order_payment_history",
                href: "/dashboard/journal/purchase-order-payment/history?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              }
            ]
          },
          {
            key: "local-purchase-payments",
            labelKey: "nav.local_purchase_payments",
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
            children: [
              {
                key: "local-purchase-payment-advance",
                labelKey: "nav.purchase_order_payment_advance",
                href: "/dashboard/journal/purchase-order-payment/advance?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-purchase-payment-remaining",
                labelKey: "nav.purchase_order_payment_remaining",
                href: "/dashboard/journal/purchase-order-payment/remaining?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-purchase-payment-charges",
                labelKey: "nav.purchase_order_payment_charges",
                href: "/dashboard/journal/purchase-order-payment/charges?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-purchase-payment-history",
                labelKey: "nav.purchase_order_payment_history",
                href: "/dashboard/journal/purchase-order-payment/history?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              }
            ]
          }
        ]
      },
      {
        key: "sales-order-payment",
        labelKey: "nav.sales_order_payment",
        iconKey: "banknote",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
        children: [
          {
            key: "sales-booking-payments",
            labelKey: "nav.sales_booking_payments",
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
            children: [
              {
                key: "sales-booking-payment-advance",
                labelKey: "nav.sales_order_payment_advance",
                href: "/dashboard/journal/sales-order-payment/advance?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "sales-booking-payment-remaining",
                labelKey: "nav.sales_order_payment_remaining",
                href: "/dashboard/journal/sales-order-payment/remaining?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "sales-booking-payment-charges",
                labelKey: "nav.sales_order_payment_charges",
                href: "/dashboard/journal/sales-order-payment/charges?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "sales-booking-payment-history",
                labelKey: "nav.sales_order_payment_history",
                href: "/dashboard/journal/sales-order-payment/history?source=booking" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              }
            ]
          },
          {
            key: "local-sales-payments",
            labelKey: "nav.local_sales_payments",
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
            children: [
              {
                key: "local-sales-payment-advance",
                labelKey: "nav.sales_order_payment_advance",
                href: "/dashboard/journal/sales-order-payment/advance?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-sales-payment-remaining",
                labelKey: "nav.sales_order_payment_remaining",
                href: "/dashboard/journal/sales-order-payment/remaining?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-sales-payment-charges",
                labelKey: "nav.sales_order_payment_charges",
                href: "/dashboard/journal/sales-order-payment/charges?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              },
              {
                key: "local-sales-payment-history",
                labelKey: "nav.sales_order_payment_history",
                href: "/dashboard/journal/sales-order-payment/history?source=local" as Route,
                roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
              }
            ]
          }
        ]
      },
      {
        key: "final-payments",
        labelKey: "nav.final_payments",
        iconKey: "banknote",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
        children: [
          {
            key: "final-payments-advance-nil",
            labelKey: "nav.final_payments_advance_nil",
            href: "/dashboard/journal/final-payments/advance-nil" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          }
        ]
      },
      {
        key: "roznamcha",
        labelKey: "nav.roznamcha",
        iconKey: "scroll-text",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
        children: [
          {
            key: "roz-cash-entry",
            labelKey: "nav.cash_journal_entry",
            href: "/dashboard/roznamcha/cash-entry" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-daily-expenses-bill",
            labelKey: "nav.daily_operational_expenses",
            href: "/dashboard/roznamcha/daily-expenses-bill" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-expenses-bill",
            labelKey: "nav.office_home_expenses_bill",
            href: "/dashboard/roznamcha/expenses-bill" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-money-exchange",
            labelKey: "nav.money_changer_short",
            href: "/dashboard/roznamcha/money-exchange" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          }
        ]
      },
      {
        key: "general-roznamcha-reports",
        labelKey: "nav.general_roznamcha_reports",
        iconKey: "bar-chart-3",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
        children: [
          {
            key: "roz-report-business",
            labelKey: "nav.business_report",
            href: "/dashboard/roznamcha/reports/business" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-report-bank",
            labelKey: "nav.bank_report_roz",
            href: "/dashboard/roznamcha/reports/bank" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-report-cash-entry",
            labelKey: "nav.cash_entry_report",
            href: "/dashboard/roznamcha/reports/cash-entry" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-report-invoice",
            labelKey: "nav.invoice_report",
            href: "/dashboard/roznamcha/reports/invoice" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-report-transfer",
            labelKey: "report.transfer",
            href: "/dashboard/roznamcha/reports/transfer" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          },
          {
            key: "roz-report-all",
            labelKey: "nav.roznamcha_all_report",
            href: "/dashboard/roznamcha/reports/all" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
          }
        ]
      },
      {
        key: "journal-super-admin-exchange-rate",
        labelKey: "nav.super_admin_exchange_rate",
        href: "/dashboard/reports/exchange-rate" as Route,
        roles: ["super_admin", "country_admin"]
      }
    ]
  },
  {
    key: "purchase",
    labelKey: "nav.purchase",
    iconKey: "shopping-bag",
    href: "/dashboard/purchase/new-purchase-booking-order" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
    children: [
      {
        key: "purchase-new-booking-order",
        labelKey: "nav.new_purchase_booking",
        iconKey: "clipboard-list",
        href: "/dashboard/purchase/new-purchase-booking-order" as Route
      },
      {
        key: "purchase-order-master",
        labelKey: "nav.purchase_transfer_payment",
        iconKey: "send",
        href: "/dashboard/purchase/purchase-order" as Route
      },
      {
        key: "purchase-confirmed-orders",
        labelKey: "nav.booking_purchase_confirmation",
        iconKey: "check-square",
        href: "/dashboard/purchase/purchase-confirm" as Route
      },
      {
        key: "purchase-order-tracking",
        labelKey: "nav.purchase_order_tracking",
        iconKey: "gantt",
        href: "/dashboard/purchase/purchase-order-tracking" as Route
      },
      {
        key: "bill-expenses",
        labelKey: "nav.bill_expenses",
        iconKey: "coins",
        href: "/dashboard/expenses/bill-expenses" as Route
      },
      {
        key: "business-edit-invoice",
        labelKey: "nav.business_edit_invoice" as UiKey,
        iconKey: "file-spreadsheet",
        href: "/dashboard/business-edit-invoice" as Route,
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "staff_user"],
        permission: { resource: "reports", action: "read" }
      },
      {
        key: "local-purchase-menu",
        labelKey: "nav.local_purchase",
        iconKey: "globe",
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"],
        children: [
          {
            key: "local-purchase-bills",
            labelKey: "nav.local_purchase_bills",
            iconKey: "clipboard-list",
            href: "/dashboard/purchase/local-purchase" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          },
          {
            key: "local-purchase-transfer-loading",
            labelKey: "nav.local_purchase_transfer_loading",
            iconKey: "send",
            href: "/dashboard/purchase/local-purchase-transfer-payment" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          },
          {
            key: "local-purchase-journal-report",
            labelKey: "nav.local_purchase_journal_report",
            iconKey: "file-text",
            href: "/dashboard/purchase/local-purchase-journal-report" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
          }
        ]
      }
    ]
  },
  {
    key: "sales",
    labelKey: "nav.sales",
    iconKey: "gantt",
    children: [
      {
        key: "sales-order-management",
        labelKey: "nav.sales_order_management",
        iconKey: "clipboard-list",
        children: [
          {
            key: "sales-new-booking",
            labelKey: "nav.new_sales_booking",
            href: "/dashboard/sales/new-sales-booking-order" as Route
          },
          {
            key: "sales-order",
            labelKey: "nav.sales_transfer_payment",
            href: "/dashboard/sales/sales-order" as Route
          },
          {
            key: "sales-confirm",
            labelKey: "nav.confirmed_sales",
            href: "/dashboard/sales/sales-confirm" as Route
          },
          {
            key: "sales-booking-register",
            labelKey: "nav.sales_booking_register",
            href: "/dashboard/sales/sales-booking-journal-report" as Route
          }
        ]
      },
      {
        key: "sales-loading",
        labelKey: "nav.sales_loading",
        iconKey: "truck",
        children: [
          {
            key: "sales-loading-register",
            labelKey: "sales_loading.list",
            href: "/dashboard/sales/sales-loading" as Route
          }
        ]
      },
      {
        key: "local-sales-management",
        labelKey: "nav.local_sales_management",
        iconKey: "clipboard-list",
        children: [
          {
            key: "sales-local",
            labelKey: "nav.local_sales",
            href: "/dashboard/sales/local-sales" as Route
          }
        ]
      }
    ]
  },
  {
    key: "bill-cost-profit",
    labelKey: "nav.bill_cost_profit",
    iconKey: "calculator",
    href: "/dashboard/bill-cost-profit" as Route,
    roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier"],
    permission: { resource: "reports", action: "read" },
    children: [
      {
        key: "bcp-all",
        labelKey: "nav.bcp_overview",
        iconKey: "bar-chart-3",
        href: "/dashboard/bill-cost-profit" as Route
      },
      {
        key: "bcp-purchase",
        labelKey: "nav.bcp_purchase",
        iconKey: "shopping-bag",
        href: "/dashboard/bill-cost-profit/purchase" as Route
      },
      {
        key: "bcp-sales",
        labelKey: "nav.bcp_sales",
        iconKey: "gantt",
        href: "/dashboard/bill-cost-profit/sales" as Route
      },
      {
        key: "bcp-expenses",
        labelKey: "nav.bcp_expenses",
        iconKey: "coins",
        href: "/dashboard/bill-cost-profit/expenses" as Route
      },
      {
        key: "bcp-reports",
        labelKey: "nav.bcp_reports",
        iconKey: "bar-chart-3",
        href: "/dashboard/bill-cost-profit/reports" as Route
      }
    ]
  },
  {
    key: "journal-stock",
    labelKey: "nav.journal_stock",
    iconKey: "clipboard-list",
    href: "/dashboard/purchase/stock/journal" as Route
  },
  {
    key: "logistics",
    labelKey: "nav.shipping_clearing",
    iconKey: "truck",
    children: [
      {
        key: "clearing-customer-order",
        labelKey: "nav.customer_order",
        href: "/dashboard/clearing-agent/customer-order" as Route,
        roles: ["super_admin", "agent_user"],
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "clearing-route-border-insurance-report",
        labelKey: "nav.route_border_insurance_report",
        href: "/dashboard/clearing-agent/route-border-insurance-report" as Route,
        roles: ["super_admin", "agent_user"],
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "shipping-handover-inbox",
        labelKey: "dintake.hi_nav" as any,
        href: "/dashboard/shipping-line/handover-inbox" as Route,
        roles: ["super_admin", "agent_user"],
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "shipping-shipment-details",
        labelKey: "nav.shipment_details",
        href: "/dashboard/shipping-line/shipment-details" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "shipping-bl-entry",
        labelKey: "nav.bl_entry",
        href: "/dashboard/shipping-line/bl-entry" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "shipping-shipment-report",
        labelKey: "nav.shipment_report",
        href: "/dashboard/shipping-line/shipment-report" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "shipping-agent",
        labelKey: "nav.shipping_agent_entry",
        href: "/dashboard/shipping-line/agent-entry" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "clearing-truck-registration",
        labelKey: "nav.truck_registration",
        href: "/dashboard/clearing-agent/truck-registration" as Route,
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "clearing-truck-recreation",
        labelKey: "nav.truck_recreation",
        href: "/dashboard/clearing-agent/truck-recreation" as Route,
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "clearing-truck-loading",
        labelKey: "nav.truck_loading",
        href: "/dashboard/clearing-agent/truck-loading" as Route,
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "clearing-cross-stuffing",
        labelKey: "nav.cross_stuffing",
        href: "/dashboard/clearing-agent/cross-stuffing" as Route,
        permission: { resource: "shipping_records", action: "read" }
      },
      {
        key: "clearing-custom",
        labelKey: "nav.agent_custom_entry",
        href: "/dashboard/clearing-agent/agent-custom-entry" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "clearing-bill",
        labelKey: "nav.clearing_bill_entry",
        href: "/dashboard/clearing-agent/bill-entry" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "clearing-transit-entry",
        labelKey: "nav.agent_custom_entry",
        href: "/dashboard/clearing-agent/transit-entry" as Route,
        roles: ["super_admin", "agent_user", "country_admin", "main_branch_admin"]
      },
      {
        key: "clearing-payment-bill",
        labelKey: "nav.payment_bill_entry",
        href: "/dashboard/clearing-agent/payment-bill-entry" as Route,
        roles: ["super_admin", "agent_user"]
      },
      {
        key: "shipping-customer-receipts",
        labelKey: "nav.customer_receipts",
        href: "/dashboard/shipping/customer-receipts" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "agent_user"],
        permission: { resource: "customer_receipts", action: "read" }
      },
      {
        key: "shipping-customer-statement",
        labelKey: "nav.customer_statement",
        href: "/dashboard/reports/customer-statement" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "agent_user"]
      },
      {
        key: "shipping-job-cost",
        labelKey: "nav.shipping_job_cost",
        href: "/dashboard/reports/shipping-job-cost" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "agent_user"],
        permission: { resource: "shipping_transfers", action: "read" }
      }
    ]
  },
  {
    key: "kyc-reports-top",
    labelKey: "nav.kyc_reports",
    iconKey: "clipboard-list",
    href: "/dashboard/kyc-reports" as Route,
    roles: ["super_admin", "auditor_viewer", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
  },
  {
    key: "user-tasks",
    labelKey: "nav.user_tasks",
    iconKey: "check-square",
    href: "/dashboard/user-tasks" as Route,
    children: [
      { key: "ut-my", labelKey: "nav.my_tasks", iconKey: "clipboard-list", href: "/dashboard/user-tasks" as Route },
      {
        key: "ut-assign",
        labelKey: "nav.assign_task",
        iconKey: "list-plus",
        href: "/dashboard/user-tasks/assign" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
      },
      {
        key: "ut-team",
        labelKey: "nav.team_tasks",
        iconKey: "users",
        href: "/dashboard/user-tasks/team" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
      },
      { key: "ut-overdue", labelKey: "nav.overdue_tasks", iconKey: "gantt", href: "/dashboard/user-tasks/overdue" as Route },
      { key: "ut-completed", labelKey: "nav.completed_tasks", iconKey: "check-square", href: "/dashboard/user-tasks/completed" as Route },
      {
        key: "ut-performance",
        labelKey: "nav.task_performance",
        iconKey: "bar-chart-3",
        href: "/dashboard/user-tasks/performance" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
      },
      {
        key: "ut-audit",
        labelKey: "nav.task_audit",
        iconKey: "scroll-text",
        href: "/dashboard/user-tasks/audit" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
      }
    ]
  },
  {
    key: "customer-inquiries",
    labelKey: "nav.customer_inquiries",
    iconKey: "message-square",
    href: "/dashboard/customer-inquiries" as Route,
    children: [
      { key: "ci-register", labelKey: "nav.inquiry_register", iconKey: "message-square", href: "/dashboard/customer-inquiries" as Route },
      { key: "ci-pipeline", labelKey: "nav.sales_pipeline", iconKey: "trending-up", href: "/dashboard/customer-inquiries/pipeline" as Route },
      { key: "ci-followups", labelKey: "nav.inquiry_follow_ups", iconKey: "clock", href: "/dashboard/customer-inquiries/follow-ups" as Route },
      { key: "ci-reactivation", labelKey: "nav.lead_reactivation", iconKey: "rotate-ccw", href: "/dashboard/customer-inquiries/reactivation" as Route },
      { key: "ci-calls", labelKey: "nav.ai_calls", iconKey: "phone", href: "/dashboard/customer-inquiries/calls" as Route },
    ]
  },
  {
    key: "consignment",
    labelKey: "nav.consignment_register",
    iconKey: "package",
    href: "/dashboard/consignment" as Route,
  },
  {
    key: "general-office",
    labelKey: "nav.general_office_management",
    iconKey: "users",
    href: "/dashboard/general-office/employees" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      { key: "go-employees", labelKey: "nav.employee_management", iconKey: "users", href: "/dashboard/general-office/employees" as Route },
      { key: "go-customers-registry", labelKey: "nav.customers_form", iconKey: "users", href: "/dashboard/settings/customers" as Route },
      { key: "go-company-registry", labelKey: "nav.company_form", iconKey: "building-2", href: "/dashboard/settings/company" as Route },
      { key: "go-bank-registry", labelKey: "nav.bank_form", iconKey: "banknote", href: "/dashboard/settings/bank" as Route },
      { key: "go-departments", labelKey: "nav.departments", iconKey: "building-2", href: "/dashboard/general-office/departments" as Route },
      { key: "go-designations", labelKey: "nav.designations", iconKey: "scroll-text", href: "/dashboard/general-office/designations" as Route },
      { key: "go-employee-lifecycle", labelKey: "nav.employee_lifecycle", iconKey: "scroll-text", href: "/dashboard/general-office/employee-lifecycle" as Route },
      { key: "go-onboarding", labelKey: "nav.onboarding_offboarding", iconKey: "check-square", href: "/dashboard/general-office/onboarding" as Route },
      { key: "go-employee-kyc", labelKey: "nav.employee_kyc", iconKey: "shield-check", href: "/dashboard/general-office/employee-kyc" as Route },
      { key: "go-attendance", labelKey: "nav.attendance", iconKey: "clock", href: "/dashboard/general-office/employees?tab=attendance" as Route },
      { key: "go-leave", labelKey: "nav.leave_management", iconKey: "calendar", href: "/dashboard/general-office/employees?tab=leave" as Route },
      { key: "go-leave-attendance", labelKey: "nav.leave_attendance_setup", iconKey: "calendar", href: "/dashboard/general-office/leave-attendance" as Route },
      { key: "go-payroll", labelKey: "nav.payroll_salary", iconKey: "banknote", href: "/dashboard/general-office/employees?tab=payroll" as Route },
      { key: "go-payroll-runs", labelKey: "nav.payroll_runs", iconKey: "banknote", href: "/dashboard/general-office/payroll" as Route },
      { key: "go-payroll-recon", labelKey: "hrm.recon_nav" as any, iconKey: "scale", href: "/dashboard/general-office/payroll-reconciliation" as Route },
      { key: "go-payroll-tax", labelKey: "nav.payroll_tax_config", iconKey: "calculator", href: "/dashboard/general-office/payroll-tax" as Route },
      { key: "go-wps-sif", labelKey: "nav.wps_sif" as any, iconKey: "banknote", href: "/dashboard/general-office/wps-sif" as Route },
      { key: "go-performance", labelKey: "nav.performance_appraisal" as any, iconKey: "users", href: "/dashboard/general-office/performance" as Route },
      { key: "go-gratuity", labelKey: "nav.gratuity_settlement", iconKey: "banknote", href: "/dashboard/general-office/gratuity" as Route },
      { key: "go-contract-control", labelKey: "nav.contract_control", iconKey: "scroll-text", href: "/dashboard/general-office/contracts" as Route, permission: { resource: "contracts", action: "read" } },
      { key: "go-assets", labelKey: "nav.office_assets", iconKey: "clipboard-list", href: "/dashboard/general-office/employees?tab=assets" as Route },
      { key: "go-documents", labelKey: "nav.office_documents", iconKey: "file-text", href: "/dashboard/general-office/employees?tab=documents" as Route },
      { key: "go-id-cards", labelKey: "nav.employee_id_cards", iconKey: "badge", href: "/dashboard/general-office/employees?tab=id-cards" as Route },
      { key: "go-reports", labelKey: "nav.employee_reports", iconKey: "bar-chart", href: "/dashboard/general-office/employees?tab=reports" as Route },
      { key: "go-hr-reports", labelKey: "nav.hr_reports_hub", iconKey: "bar-chart", href: "/dashboard/general-office/hr-reports" as Route },
      { key: "go-hr-reports-my-profile", labelKey: "nav.my_employee_profile", iconKey: "user-check", href: "/dashboard/general-office/my-profile" as Route },
      { key: "go-location-master", labelKey: "nav.location_route_management", iconKey: "globe", href: "/dashboard/settings/location-master" as Route, permission: { resource: "location_master", action: "read" } },
      { key: "go-route-templates", labelKey: "nav.route_templates", iconKey: "truck", href: "/dashboard/settings/route-templates" as Route, permission: { resource: "route_templates", action: "read" } }
    ]
  },
  {
    key: "settlement-reconciliation-group",
    labelKey: "settlement.title" as any,
    iconKey: "scale",
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"],
    children: [
      {
        key: "settlement-dashboard",
        labelKey: "settlement.dashboard" as any,
        iconKey: "layout-dashboard",
        href: "/dashboard/settlement" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
      },
      {
        key: "settlement-daily",
        labelKey: "settlement.daily" as any,
        iconKey: "clock",
        href: "/dashboard/settlement/daily" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-cash",
        labelKey: "settlement.cash" as any,
        iconKey: "banknote",
        href: "/dashboard/settlement/cash" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-bank",
        labelKey: "settlement.bank" as any,
        iconKey: "building-2",
        href: "/dashboard/settlement/bank" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-party",
        labelKey: "settlement.party" as any,
        iconKey: "users",
        href: "/dashboard/settlement/party" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-purchase",
        labelKey: "settlement.purchase" as any,
        iconKey: "shopping-bag",
        href: "/dashboard/settlement/purchase" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-sales",
        labelKey: "settlement.sales" as any,
        iconKey: "coins",
        href: "/dashboard/settlement/sales" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-payment",
        labelKey: "settlement.payment" as any,
        iconKey: "check-square",
        href: "/dashboard/settlement/payment" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-expense",
        labelKey: "settlement.expense" as any,
        iconKey: "file-text",
        href: "/dashboard/settlement/expense" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-fx",
        labelKey: "settlement.fx" as any,
        iconKey: "calculator",
        href: "/dashboard/settlement/fx" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "accountant"]
      },
      {
        key: "settlement-unsettled",
        labelKey: "settlement.unsettled" as any,
        iconKey: "clipboard-list",
        href: "/dashboard/settlement/unsettled" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "settlement-reports",
        labelKey: "settlement.reports" as any,
        iconKey: "bar-chart-3",
        href: "/dashboard/settlement/reports" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
      },
      {
        key: "settlement-doc-pdf",
        labelKey: "settlement.system_doc" as any,
        iconKey: "file-text",
        href: "/docs/Settlement-and-Reconciliation-System-Report.pdf" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
      },
      {
        key: "settlement-audit",
        labelKey: "settlement.audit" as any,
        iconKey: "shield-check",
        href: "/dashboard/settlement/audit" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "auditor_viewer"]
      }
    ]
  },
  {
    key: "ai-intelligence-tools",
    labelKey: "nav.ai_intelligence_tools" as any,
    iconKey: "message-square",
    roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"],
    children: [
      {
        key: "ai-voice-text-entry",
        labelKey: "nav.ai_voice_text_entry" as any,
        iconKey: "phone",
        href: "/dashboard/ai-entry/voice-text" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "ai-document-intake",
        labelKey: "dintake.nav_center" as any,
        iconKey: "file-text",
        href: "/dashboard/document-intelligence" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "ai-approval-queue",
        labelKey: "nav.ai_approval_queue" as any,
        iconKey: "check-square",
        href: "/dashboard/ai-entry/approvals" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "ai-messages",
        labelKey: "nav.ai_messages" as any,
        iconKey: "message-square",
        href: "/dashboard/ai-entry/messages" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      }
    ]
  },
  {
    key: "document-intelligence-group",
    labelKey: "dintake.nav_group" as any,
    iconKey: "file-text",
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user", "staff_user", "auditor_viewer"],
    children: [
      {
        key: "document-intelligence-center",
        labelKey: "dintake.nav_center" as any,
        iconKey: "file-text",
        href: "/dashboard/document-intelligence" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user", "staff_user", "auditor_viewer"]
      },
      {
        key: "business-shipping-handovers",
        labelKey: "dintake.nav_handovers" as any,
        iconKey: "send",
        href: "/dashboard/handovers" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      }
    ]
  },
  {
    key: "tax-setup-rules-group",
    labelKey: "tax_einv.setup_rules_title",
    iconKey: "calculator",
    roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"],
    children: [
      {
        key: "tax-all-taxes",
        labelKey: "tax_einv.all_taxes",
        iconKey: "list-plus",
        href: "/dashboard/tax-einvoicing" as Route,
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"],
      },
      {
        key: "tax-einv-uae",
        labelKey: "tax_einv.uae",
        iconKey: "globe",
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"],
        children: [
          { key: "tax-uae-dashboard", labelKey: "tax_einv.nav_dashboard", iconKey: "layout-dashboard", href: "/dashboard/tax-einvoicing/uae/dashboard" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"] },
          { key: "tax-uae-vat-control", labelKey: "tax_einv.nav_vat_control", iconKey: "scale", href: "/dashboard/tax-einvoicing/uae/vat-control" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"] },
          { key: "tax-uae-purchase-input-vat", labelKey: "tax_einv.nav_purchase_input_vat", iconKey: "shopping-bag", href: "/dashboard/tax-einvoicing/uae/purchase-input-vat" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-sales-output-vat", labelKey: "tax_einv.nav_sales_output_vat", iconKey: "coins", href: "/dashboard/tax-einvoicing/uae/sales-output-vat" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-daily-expenses-vat", labelKey: "tax_einv.nav_daily_expenses_vat", iconKey: "file-text", href: "/dashboard/tax-einvoicing/uae/daily-expenses-vat" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-local-purchase-tax", labelKey: "tax_einv.nav_local_purchase_tax", iconKey: "shopping-bag", href: "/dashboard/tax-einvoicing/uae/local-purchase-tax" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-local-sales-tax", labelKey: "tax_einv.nav_local_sales_tax", iconKey: "coins", href: "/dashboard/tax-einvoicing/uae/local-sales-tax" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-booking-purchase-tax", labelKey: "tax_einv.nav_booking_purchase_tax", iconKey: "shopping-bag", href: "/dashboard/tax-einvoicing/uae/booking-purchase-tax" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-booking-sales-tax", labelKey: "tax_einv.nav_booking_sales_tax", iconKey: "coins", href: "/dashboard/tax-einvoicing/uae/booking-sales-tax" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-import-vat", labelKey: "tax_einv.nav_import_vat", iconKey: "package", href: "/dashboard/tax-einvoicing/uae/import-vat" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-export-reexport", labelKey: "tax_einv.nav_export_reexport", iconKey: "send", href: "/dashboard/tax-einvoicing/uae/export-reexport" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-free-zone", labelKey: "tax_einv.nav_free_zone", iconKey: "building-2", href: "/dashboard/tax-einvoicing/uae/free-zone" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "main_branch_admin", "accountant"] },
          { key: "tax-uae-vat-recovery", labelKey: "tax_einv.nav_vat_recovery", iconKey: "credit-card", href: "/dashboard/tax-einvoicing/uae/vat-recovery" as Route, roles: ["super_admin", "country_admin", "accountant"] },
          { key: "tax-uae-e-invoices", labelKey: "tax_einv.nav_e_invoices", iconKey: "file-spreadsheet", href: "/dashboard/tax-einvoicing/uae/e-invoices" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-credit-notes", labelKey: "tax_einv.nav_credit_notes", iconKey: "scroll-text", href: "/dashboard/tax-einvoicing/uae/credit-notes" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
          { key: "tax-uae-vat-return", labelKey: "tax_einv.nav_vat_return", iconKey: "clipboard-list", href: "/dashboard/tax-einvoicing/uae/vat-return" as Route, roles: ["super_admin", "country_admin", "accountant"] },
          { key: "tax-uae-corporate-tax", labelKey: "tax_einv.nav_corporate_tax" as any, iconKey: "clipboard-list", href: "/dashboard/tax-einvoicing/uae/corporate-tax" as Route, roles: ["super_admin", "country_admin", "accountant"] },
          { key: "tax-uae-tax-documentation", labelKey: "tax_einv.nav_tax_documentation", iconKey: "book-open", href: "/dashboard/tax-einvoicing/uae/tax-documentation" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"] },
          { key: "tax-uae-asp-fta-status", labelKey: "tax_einv.nav_asp_fta_status", iconKey: "shield-check", href: "/dashboard/tax-einvoicing/uae/asp-fta-status" as Route, roles: ["super_admin", "country_admin", "accountant"] },
          { key: "tax-uae-tax-reports", labelKey: "tax_einv.nav_tax_reports", iconKey: "bar-chart-3", href: "/dashboard/tax-einvoicing/uae/tax-reports" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant", "auditor_viewer"] },
          { key: "tax-uae-audit-logs", labelKey: "tax_einv.nav_audit_logs", iconKey: "shield-check", href: "/dashboard/tax-einvoicing/uae/audit-logs" as Route, roles: ["super_admin", "country_admin", "main_branch_admin", "auditor_viewer"] },
          { key: "tax-uae-settings", labelKey: "tax_einv.nav_settings", iconKey: "settings", href: "/dashboard/tax-einvoicing/uae/settings" as Route, roles: ["super_admin", "country_admin"] }
        ]
      },
      {
        key: "tax-einv-pakistan",
        labelKey: "tax_einv.country_pakistan",
        iconKey: "globe",
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"],
        children: [
          { key: "tax-pk-income-tax", labelKey: "tax_einv.nav_income_tax", iconKey: "clipboard-list", href: "/dashboard/tax-einvoicing/pakistan/income-tax" as Route, roles: ["super_admin", "country_admin", "accountant"] },
          { key: "tax-pk-sales-tax", labelKey: "tax_einv.nav_sales_tax", iconKey: "coins", href: "/dashboard/tax-einvoicing/pakistan/sales-tax" as Route, roles: ["super_admin", "country_admin", "accountant"] }
        ]
      },
      { key: "tax-einv-afghanistan", labelKey: "tax_einv.country_afghanistan", iconKey: "globe", href: "/dashboard/tax-einvoicing/coming-soon?country=afghanistan" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
      { key: "tax-einv-india", labelKey: "tax_einv.country_india", iconKey: "globe", href: "/dashboard/tax-einvoicing/coming-soon?country=india" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] },
      { key: "tax-einv-other", labelKey: "tax_einv.country_other", iconKey: "globe", href: "/dashboard/tax-einvoicing/coming-soon?country=other" as Route, roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "accountant"] }
    ]
  },
  {
    key: "tax",
    labelKey: "nav.tax",
    iconKey: "banknote",
    href: "/dashboard/tax" as Route
  },
  {
    key: "crm-main-group",
    labelKey: "crm.title" as any,
    iconKey: "calendar",
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"],
    children: [
      {
        key: "crm-dashboard",
        labelKey: "crm.menu_dashboard",
        iconKey: "layout-dashboard",
        href: "/dashboard/crm" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "crm-today-action",
        labelKey: "crm.menu_today_action" as any,
        iconKey: "check-square",
        href: "/dashboard/crm?tab=today" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "crm-smart-due",
        labelKey: "crm.menu_due_followup" as any,
        iconKey: "clock",
        href: "/dashboard/smart-due" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "crm-cheques",
        labelKey: "crm.menu_cheques" as any,
        iconKey: "credit-card",
        href: "/dashboard/crm?tab=cheques" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier"]
      },
      {
        key: "crm-purchase-due",
        labelKey: "crm.menu_purchase_due" as any,
        iconKey: "shopping-bag",
        href: "/dashboard/crm?tab=purchases" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "crm-sales-recovery",
        labelKey: "crm.menu_sales_recovery" as any,
        iconKey: "coins",
        href: "/dashboard/crm?tab=sales" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "crm-shipping-due",
        labelKey: "crm.menu_shipping_due" as any,
        iconKey: "truck",
        href: "/dashboard/crm?tab=shipping" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "agent_user"]
      },
      {
        key: "crm-customer-followup",
        labelKey: "crm.menu_customers" as any,
        iconKey: "users",
        href: "/dashboard/crm?tab=customers" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "crm-reports",
        labelKey: "crm.menu_reports" as any,
        iconKey: "bar-chart-3",
        href: "/dashboard/crm/reports" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "crm-insights",
        labelKey: "cinsights.title" as any,
        iconKey: "flag",
        href: "/dashboard/crm/insights" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      },
      {
        key: "crm-pipeline-nav",
        labelKey: "nav.sales_pipeline" as any,
        iconKey: "trending-up",
        href: "/dashboard/customer-inquiries/pipeline" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "agent_user"]
      },
      {
        key: "crm-stock-availability",
        labelKey: "cstock.title" as any,
        iconKey: "package",
        href: "/dashboard/crm/stock-availability" as Route,
        roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user"]
      }
    ]
  },
  {
    key: "enterprise-audit-group",
    labelKey: "nav.enterprise_audit_monitoring" as any,
    iconKey: "shield-check",
    roles: ["super_admin", "country_admin", "main_branch_admin"],
    children: [
      {
        key: "audit-edit-version-history",
        labelKey: "nav.edit_version_history" as any,
        href: "/dashboard/audit/edit-history" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin"]
      },
      {
        key: "audit-deleted-records",
        labelKey: "nav.deleted_records",
        href: "/dashboard/audit/deleted-records" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin"]
      },
      {
        key: "audit-monitoring-center",
        labelKey: "nav.enterprise_audit_monitoring" as any,
        href: "/dashboard/audit-monitoring" as Route,
        roles: ["super_admin"]
      }
    ]
  },
  {
    key: "my-employee-profile",
    labelKey: "nav.my_employee_profile",
    iconKey: "user-check",
    href: "/dashboard/general-office/my-profile" as Route,
    roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "agent_user", "staff_user", "auditor_viewer"]
  },
  {
    key: "smart-due-center",
    labelKey: "nav.smart_due_center" as any,
    iconKey: "clock",
    href: "/dashboard/smart-due" as Route,
    roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "agent_user"]
  },
  {
    key: "super-admin-menu",
    labelKey: "nav.super_admin_menu" as any,
    iconKey: "shield-check",
    href: "/dashboard/super-admin" as Route,
    roles: ["super_admin", "super_admin_reports"],
    children: [
      {
        key: "sa-all-release-entries",
        labelKey: "nav.all_release_entries",
        iconKey: "list-plus",
        href: "/dashboard/all-release-entries" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-entry-register",
        labelKey: "nav.entry_register" as any,
        iconKey: "scroll-text",
        href: "/dashboard/new-entry" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-enterprise-audit",
        labelKey: "nav.enterprise_audit_monitoring" as any,
        iconKey: "shield-check",
        href: "/dashboard/audit-monitoring" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-health-center",
        labelKey: "nav.health_center" as any,
        iconKey: "shield",
        href: "/dashboard/super-admin/health" as Route,
        roles: ["super_admin"]
      },
      {
        key: "sa-edit-version-history",
        labelKey: "nav.edit_version_history" as any,
        iconKey: "clock",
        href: "/dashboard/audit-monitoring?tab=edits" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-deleted-records",
        labelKey: "nav.deleted_records_vault",
        iconKey: "clipboard-list",
        href: "/dashboard/audit-monitoring?tab=deleted" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-user-activity",
        labelKey: "nav.user_activity_productivity" as any,
        iconKey: "users",
        href: "/dashboard/audit-monitoring?tab=users" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-daily-branch-activity",
        labelKey: "nav.daily_branch_activity" as any,
        iconKey: "calendar",
        href: "/dashboard/audit-monitoring?tab=daily" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-security-events",
        labelKey: "nav.security_events" as any,
        iconKey: "shield",
        href: "/dashboard/settings/security-events" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-audit-logs",
        labelKey: "nav.audit_logs" as any,
        iconKey: "file-text",
        href: "/dashboard/settings/audit-logs" as Route,
        roles: ["super_admin", "super_admin_reports"]
      },
      {
        key: "sa-super-admin-panel",
        labelKey: "nav.super_admin_reports",
        iconKey: "bar-chart",
        href: "/dashboard/reports/super-admin" as Route,
        roles: ["super_admin", "super_admin_reports"]
      }
    ]
  },
  {
    key: "documents-hub",
    labelKey: "nav.document_management",
    iconKey: "file-text",
    href: "/dashboard/documents" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"]
  },
  {
    key: "reports",
    labelKey: "nav.reports",
    iconKey: "bar-chart",
    href: "/dashboard/reports" as Route,
    roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "agent_user", "staff_user", "auditor_viewer"],
    children: [
      {
        key: "reports-super-admin-panel",
        labelKey: "nav.super_admin_reports",
        iconKey: "bar-chart",
        href: "/dashboard/reports/super-admin" as Route,
        roles: ["super_admin", "super_admin_reports"],
        permission: { resource: "reports", action: "read" }
      },
      {
        key: "reports-country-panel",
        labelKey: "nav.country_reports",
        iconKey: "globe",
        href: "/dashboard/reports/country" as Route,
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin"],
        permission: { resource: "reports", action: "read" }
      },
      {
        key: "reports-branch-panel",
        labelKey: "nav.branch_reports",
        iconKey: "building-2",
        href: "/dashboard/reports/branch" as Route,
        roles: ["super_admin", "super_admin_reports", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "cashier", "staff_user", "auditor_viewer"],
        permission: { resource: "reports", action: "read" }
      },
      {
        key: "reports-shipping-panel",
        labelKey: "nav.shipping_clearing",
        iconKey: "truck",
        href: "/dashboard/reports/shipping" as Route,
        roles: ["super_admin", "super_admin_reports", "country_admin", "agent_user", "staff_user", "main_branch_admin", "city_branch_admin"],
        permission: { resource: "reports", action: "read" }
      },
      {
        key: "reports-system-documentation",
        labelKey: "nav.system_report" as UiKey,
        iconKey: "file-text",
        href: "/dashboard/system-report" as Route,
        roles: ["super_admin"],
        permission: { resource: "reports", action: "read" }
      }
    ]
  },
  {
    key: "message-system",
    labelKey: "nav.message_system",
    iconKey: "message-square",
    children: [
      {
        key: "msg-whatsapp",
        labelKey: "nav.messages_whatsapp",
        iconKey: "message-square",
        permission: { resource: "whatsapp", action: "read" },
        children: [
          {
            key: "msg-whatsapp-inbox",
            labelKey: "nav.whatsapp_inbox",
            href: "/dashboard/messages/whatsapp" as Route,
            permission: { resource: "whatsapp", action: "read" }
          },
          {
            key: "msg-whatsapp-setup",
            labelKey: "nav.whatsapp_setup",
            href: "/dashboard/messages/whatsapp/setup" as Route,
            permission: { resource: "whatsapp", action: "delete" }
          }
        ]
      },
      {
        key: "msg-return-sms",
        labelKey: "nav.return_sms_reply",
        iconKey: "message-square",
        href: "/dashboard/return-sms-reply" as Route
      },
      {
        key: "msg-ai-mobile",
        labelKey: "nav.ai_mobile_reply",
        iconKey: "message-square",
        href: "/mobile" as Route
      },
      {
        key: "msg-internal",
        labelKey: "nav.messages_internal",
        iconKey: "message-square",
        href: "/dashboard/messages/internal" as Route
      },
      {
        key: "msg-notifications",
        labelKey: "nav.notification_center",
        iconKey: "bell",
        href: "/dashboard/messages/notifications" as Route
      }
    ]
  },
  {
    key: "dgt-mail-management",
    labelKey: "nav.dgt_mail_management",
    iconKey: "lock",
    href: "/dashboard/dgt-mail-management" as Route,
    roles: ["super_admin"]
  },
  {
    key: "public-dgt-mail",
    labelKey: "nav.public_dgt_mail",
    iconKey: "globe",
    href: "/dashboard/public-dgt-mail" as Route,
    roles: ["super_admin"],
    metadata: { highlight: "red" }
  },
  {
    key: "settings",
    labelKey: "nav.settings",
    iconKey: "settings",
    href: "/dashboard/settings" as Route,
    children: [
      {
        key: "settings-master-forms",
        labelKey: "nav.master_forms",
        iconKey: "settings",
        children: [
          {
            key: "mgmt-location-workspace",
            labelKey: "nav.location_form",
            href: "/dashboard/settings/locations" as Route
          },
          {
            key: "mgmt-company-registration-type",
            labelKey: "nav.company_registration_type",
            href: "/dashboard/settings/company-registration-type" as Route
          },
          {
            key: "mgmt-contact-type",
            labelKey: "nav.contact_type",
            href: "/dashboard/settings/contact-type" as Route
          },
          {
            key: "mgmt-document-type",
            labelKey: "nav.document_type",
            href: "/dashboard/settings/document-type" as Route
          },
          {
            key: "mgmt-account-type",
            labelKey: "nav.account_type",
            href: "/dashboard/settings/account-type" as Route
          },
          {
            key: "mgmt-account-categories",
            labelKey: "nav.account_categories",
            href: "/dashboard/settings/account-categories" as Route
          },
          {
            key: "mgmt-goods-group",
            labelKey: "nav.goods_master",
            iconKey: "clipboard-list",
            children: [
              {
                key: "mgmt-goods-master",
                labelKey: "nav.goods_master",
                href: "/dashboard/settings/management/goods" as Route
              },
              {
                key: "mgmt-chs-products",
                labelKey: "nav.chs_products",
                href: "/dashboard/settings/management/chs-products" as Route
              },
              {
                key: "mgmt-product-units",
                labelKey: "nav.product_units",
                href: "/dashboard/settings/product-units" as Route,
                permission: { resource: "product_units", action: "read" }
              },
              {
                key: "mgmt-product-brands",
                labelKey: "nav.product_brands",
                href: "/dashboard/settings/product-brands" as Route,
                permission: { resource: "product_brands", action: "read" }
              },
              {
                key: "mgmt-product-categories",
                labelKey: "nav.product_categories",
                href: "/dashboard/settings/product-categories" as Route,
                permission: { resource: "product_categories", action: "read" }
              }
            ]
          },
          {
            key: "mgmt-warehouses",
            labelKey: "nav.warehouses",
            href: "/dashboard/settings/warehouse" as Route,
            permission: { resource: "warehouses", action: "read" }
          },
          {
            key: "mgmt-port-master",
            labelKey: "nav.port_master",
            href: "/dashboard/settings/ports" as Route
          },
          {
            key: "mgmt-tax-setup",
            labelKey: "nav.tax_settings",
            href: "/dashboard/settings/tax" as Route
          }
        ]
      },
      {
        key: "settings-system-settings",
        labelKey: "nav.system_settings",
        iconKey: "layout-dashboard",
        children: [
          {
            key: "settings-dashboard-settings",
            labelKey: "nav.dashboard_settings",
            href: "/dashboard/settings/dashboard-settings" as Route,
            roles: ["super_admin"]
          },
          {
            key: "settings-translations-management",
            labelKey: "nav.translations_management",
            href: "/dashboard/settings/translations" as Route,
            roles: ["super_admin"]
          },
          {
            key: "settings-user-login-management",
            labelKey: "nav.user_login_management",
            href: "/dashboard/users" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin"]
          },
          {
            key: "settings-user-live-activity",
            labelKey: "nav.user_live_activity",
            href: "/dashboard/users/live" as Route,
            roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]
          },
          {
            key: "settings-form-settings",
            labelKey: "nav.form_settings",
            iconKey: "palette",
            children: [
              {
                key: "settings-template-color",
                labelKey: "nav.template_color",
                href: "/dashboard/settings/template-color" as Route
              },
              {
                key: "template-purple",
                labelKey: "nav.template_purple",
                href: "/dashboard/settings/template-color/purple" as Route
              },
              {
                key: "template-blue",
                labelKey: "nav.template_blue",
                href: "/dashboard/settings/template-color/blue" as Route
              },
              {
                key: "template-green",
                labelKey: "nav.template_green",
                href: "/dashboard/settings/template-color/green" as Route
              },
              {
                key: "template-gold",
                labelKey: "nav.template_gold",
                href: "/dashboard/settings/template-color/gold" as Route
              },
              {
                key: "template-cyan",
                labelKey: "nav.template_cyan",
                href: "/dashboard/settings/template-color/cyan" as Route
              }
            ]
          }
        ]
      }
    ]
  },
  {
    key: "master-system-journal-pdf",
    labelKey: "nav.master_system_journal_pdf",
    iconKey: "file-text",
    href: "/dashboard/handover-report" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "auditor_viewer"]
  },
  {
    // Kept at the very bottom, visually separate from the operational sections:
    // this is a TEMPORARY / historical register only — NOT the main Purchase/Sales
    // accounting module. No Ledger / Roznamcha / Journal / Stock / Voucher posting.
    key: "temp-bills",
    labelKey: "nav.temp_bills" as UiKey,
    iconKey: "clipboard-list",
    href: "/dashboard/temp-bills" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      { key: "temp-bills-purchase", labelKey: "nav.temp_bills_purchase" as UiKey, iconKey: "shopping-bag", href: "/dashboard/temp-bills/purchase" as Route },
      { key: "temp-bills-sales", labelKey: "nav.temp_bills_sales" as UiKey, iconKey: "badge", href: "/dashboard/temp-bills/sales" as Route },
      { key: "temp-bills-all", labelKey: "nav.temp_bills_all" as UiKey, iconKey: "list-plus", href: "/dashboard/temp-bills" as Route },
      { key: "temp-bills-reports", labelKey: "nav.temp_bills_reports" as UiKey, iconKey: "search", href: "/dashboard/temp-bills/reports" as Route }
    ]
  },
  {
    // Central operational control center — read-only aggregation of the real ERP
    // (Smart Due engine + approvals + user tasks). Every item deep-links to the
    // original record; nothing here posts to accounting.
    key: "smart-operations",
    labelKey: "nav.smart_operations" as UiKey,
    iconKey: "gantt",
    href: "/dashboard/smart-operations" as Route,
    roles: ["super_admin", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "accountant", "agent_user"]
  },
  {
    key: "entry-edit-delete-control",
    labelKey: "nav.entry_edit_delete_control" as any,
    iconKey: "settings",
    roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"],
    children: [
      {
        key: "entry-edit-invoice",
        labelKey: "nav.business_edit_invoice" as any,
        iconKey: "file-text",
        href: "/dashboard/business-edit-invoice" as Route,
        roles: ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "accountant"]
      },
      {
        key: "entry-edit-history",
        labelKey: "nav.edit_history" as any,
        iconKey: "clock",
        href: "/dashboard/super-admin/edit-history" as Route,
        roles: ["super_admin"]
      },
      {
        key: "entry-delete-records",
        labelKey: "nav.deleted_records" as any,
        iconKey: "scale",
        href: "/dashboard/super-admin/deleted-records" as Route,
        roles: ["super_admin", "country_admin"]
      }
    ]
  },
  {
    key: "walkthrough-video",
    labelKey: "nav.walkthrough_video",
    iconKey: "video",
    href: "/dashboard/walkthrough-video" as Route
  }
];

function hasRole(roles: EnterpriseRole[] | null, requiredRoles?: EnterpriseRole[]) {
  if (!requiredRoles || requiredRoles.length === 0) return true;
  if (!roles) return true; // demo mode / preview
  return requiredRoles.some((role) => roles.includes(role));
}

function impliedPermission(node: SidebarNode): PermissionRequirement | null {
  const href = String(node.href ?? "");
  const key = node.key;

  if (href.includes("/new-entry/users/registration")) return { resource: "users", action: "create" };
  if (href.includes("/new-entry/users/journal-report")) return { resource: "users", action: "read" };

  // Tax & e-Invoicing menu visibility is gated by `roles` on each node (same as
  // the settlement and CRM groups). Data access is enforced server-side by
  // authorizeApiScope(session, { resource: "uae_tax" | "uae_tax_filing" | "uae_tax_settings" }).

  if (href.includes("/branch-management/general-report")) return { resource: "reports", action: "read" };
  if (href.includes("/branch-management/org-chart")) return { resource: "reports", action: "read" };
  if (href.includes("/branch-entry/country-branch")) return { resource: "country_branches", action: "create" };
  if (href.includes("/branch-entry/city-branch")) return { resource: "city_branches", action: "create" };
  if (href.includes("/new-entry/branches/super-admin")) return { resource: "countries", action: "create" };

  if (href.includes("/ledger/new")) return { resource: "ledgers", action: "create" };
  if (href.includes("/ledger/")) return { resource: "ledgers", action: "read" };
  if (href.includes("/journal/purchase-order-payment")) return { resource: "purchases", action: "post" };
  if (href.includes("/roznamcha/") && href.includes("/cash-entry")) return { resource: "roznamcha", action: "create" };
  if (href.includes("/roznamcha/")) return { resource: "roznamcha", action: "read" };

  if (href.includes("/expenses/bill-expenses")) return { resource: "reports", action: "read" };
  if (href.includes("/bill-cost-profit")) return { resource: "reports", action: "read" };
  if (href.includes("/user-tasks")) return { resource: "reports", action: "read" };
  if (href.includes("/purchase/")) return { resource: "purchases", action: key.includes("report") ? "read" : "read" };
  if (href.includes("/sales/")) return { resource: "sales", action: "read" };
  if (href.includes("/reports")) return { resource: "reports", action: "read" };
  if (href.includes("/messages/whatsapp/setup")) return { resource: "whatsapp", action: "delete" };
  if (href.includes("/messages/whatsapp")) return { resource: "whatsapp", action: "read" };
  if (href.includes("/messages")) return { resource: "messages", action: "read" };
  if (href.includes("/settings")) return { resource: "settings", action: "read" };
  if (href.includes("/shipping-line")) return { resource: "shipping_records", action: "read" };

  return null;
}

function hasPermission(permissions: string[] | null, requiredPermission?: PermissionRequirement | null) {
  if (!requiredPermission) return true;
  if (!permissions) return true; // demo mode / preview

  const exact = `${requiredPermission.resource}:${requiredPermission.action}`;
  const resourceWildcard = `${requiredPermission.resource}:*`;
  return permissions.includes(exact) || permissions.includes(resourceWildcard) || permissions.includes("*:*");
}

export function filterSidebarTree(
  nodes: SidebarNode[],
  roles: EnterpriseRole[] | null,
  permissions: string[] | null = null,
  menuVisibility: SidebarMenuVisibilityMap | null = null
): SidebarNode[] {
  return nodes
    .map((node) => {
      if (!hasRole(roles, node.roles)) return null;
      if (!hasPermission(permissions, node.permission ?? impliedPermission(node))) return null;
      if (node.menuSettingKey && menuVisibility?.[node.menuSettingKey] === false) return null;

      const children = node.children ? filterSidebarTree(node.children, roles, permissions, menuVisibility) : undefined;
      const trimmed: SidebarNode = {
        key: node.key,
        labelKey: node.labelKey,
        iconKey: node.iconKey,
        href: node.href,
        roles: node.roles,
        permission: node.permission,
        menuSettingKey: node.menuSettingKey,
        ...(children?.length ? { children } : {})
      };

      // If a node has no href and no remaining children, hide it.
      if (!trimmed.href && !trimmed.children) return null;
      return trimmed;
    })
    .filter((node): node is SidebarNode => node !== null);
}


