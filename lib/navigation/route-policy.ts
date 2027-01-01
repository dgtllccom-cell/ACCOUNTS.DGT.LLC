import { isClearingMenu, clearingMenuAllowsPath } from "@/lib/permissions/clearing-menu";
/**
 * Route access policy — the ONE place that decides which /dashboard route a login may open.
 *
 * Used by (1) the sidebar (what to show), (2) the dashboard frame (client guard) and (3) the dashboard layout on the SERVER
 * (so a pasted URL fails with a 403 page, not just a hidden menu entry). It is pure: no React, no DB.
 *
 * Rules
 *  - Super Admin passes everything.
 *  - A route passes when the login holds ANY token its map entry lists (a permission, a role name or a route:<path> grant).
 *  - The most specific (longest) mapped prefix decides for sub-pages.
 *  - Operations / shipping-line logins (roles that are ALL non-financial) are STRICT: financial prefixes are denied outright and
 *    any route the map does not cover is denied (default deny). Every other login keeps the legacy default-allow for unmapped
 *    pages (their data is still protected by the API permission + scope checks).
 */
import { NON_FINANCIAL_ROLES } from "@/lib/permissions/enterprise-roles";
import { isTruckTrial, truckTrialAllowsPath } from "@/lib/permissions/truck-trial";

const BASE_ROUTE_PERMISSION_MAP: Record<string, string[]> = {
  "/dashboard": ["dashboard:read", "route:/dashboard"],
  "/dashboard/smart-operations": ["dashboard:read", "route:/dashboard/smart-operations"],
  "/dashboard/ai-assistant": ["dashboard:read", "route:/dashboard/ai-assistant"],
  // the global dashboard: Super Admin only (dashboard:read used to let every login through to the page's own redirect)
  "/dashboard/super-admin": ["super_admin", "route:/dashboard/super-admin"],
  "/dashboard/super-admin/shipping-line": ["super_admin", "shipping_super_admin", "global_operations_admin", "route:/dashboard/super-admin/shipping-line"],
  "/dashboard/country": ["dashboard:read", "country_admin", "country_user", "route:/dashboard/country"],
  "/dashboard/country/shipping-line": ["country_admin", "country_operations_admin", "shipping_super_admin", "global_operations_admin", "route:/dashboard/country/shipping-line"],
  "/dashboard/city": ["dashboard:read", "main_branch_admin", "city_branch_admin", "staff_user", "accountant", "cashier", "route:/dashboard/city"],
  "/dashboard/city/shipping-line": ["dashboard:read", "city_branch_admin", "city_operations_admin", "shipping_line_admin", "shipping_line_user", "agent_user", "route:/dashboard/city/shipping-line"],
  "/dashboard/shipping-line/branch": ["dashboard:read", "city_branch_admin", "city_operations_admin", "shipping_line_admin", "shipping_line_user", "agent_user", "route:/dashboard/shipping-line/branch"],
  "/dashboard/branch-management/permissions": ["users:read", "users:update", "city_branch_admin", "country_admin", "super_admin", "route:/dashboard/branch-management/permissions"],
  "/dashboard/reports/branch-reports": ["reports:read", "city_branch_admin", "shipping_line_admin", "shipping_line_user", "route:/dashboard/reports/branch-reports"],
  "/dashboard/logistics": ["shipping_records:read", "route:/dashboard/logistics"],
  "/dashboard/new-entry/users/registration": ["users:create", "users:read", "route:/dashboard/new-entry/users/registration"],
  "/dashboard/new-entry/users/all": ["users:read", "route:/dashboard/new-entry/users/all"],
  "/dashboard/new-entry/users/branch": ["users:create", "users:read", "route:/dashboard/new-entry/users/branch"],
  "/dashboard/new-entry/users/country": ["country_admin", "main_branch_admin", "city_branch_admin", "business_super_admin", "route:/dashboard/new-entry/users/country"],
  "/dashboard/new-entry/users/credentials-pdf": ["super_admin", "route:/dashboard/new-entry/users/credentials-pdf"],
  "/dashboard/new-entry/users/super-admin": ["super_admin", "route:/dashboard/new-entry/users/super-admin"],
  "/dashboard/users/credentials-pdf": ["super_admin", "route:/dashboard/users/credentials-pdf"],
  "/dashboard/new-entry/branch-entry/country-branch": ["super_admin", "route:/dashboard/new-entry/branch-entry/country-branch"],
  "/dashboard/new-entry/branch-entry/city-branch": ["city_branches:create", "city_branches:read", "route:/dashboard/new-entry/branch-entry/city-branch"],
  "/dashboard/new-entry/branches/super-admin": ["super_admin", "route:/dashboard/new-entry/branches/super-admin"],
  "/dashboard/branch-management/general-report": ["country_branches:read", "city_branches:read", "route:/dashboard/branch-management/general-report"],
  "/dashboard/accounts/setup": ["accounts:read", "accounts:create", "accounts:update", "accounts.setup", "accounts.new_entry", "route:/dashboard/accounts/setup"],
  "/dashboard/ledger/new": ["ledgers:read", "ledgers:create", "ledgers.new", "route:/dashboard/ledger/new"],
  "/dashboard/new-entry/accounts/general-report": ["accounts:read", "accounts.reports", "reports:read", "route:/dashboard/new-entry/accounts/general-report"],
  "/dashboard/new-entry": ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "business_super_admin", "shipping_super_admin", "shipping_line_admin", "shipping_line_user", "route:/dashboard/new-entry"],
  "/dashboard/business-edit-invoice": ["transactions:update", "purchases:update", "route:/dashboard/business-edit-invoice"],
  "/dashboard/super-admin/mobile-devices": ["super_admin", "route:/dashboard/super-admin/mobile-devices"],
  "/dashboard/super-admin/edit-history": ["super_admin", "route:/dashboard/super-admin/edit-history"],
  "/dashboard/super-admin/deleted-records": ["super_admin", "route:/dashboard/super-admin/deleted-records"],
  "/dashboard/ledger/detailed": ["ledgers:read", "route:/dashboard/ledger/detailed"],
  "/dashboard/ledger/general-report": ["ledgers:read", "reports:read", "route:/dashboard/ledger/general-report"],
  "/dashboard/ledger/outstanding": ["ledgers:read", "reports:read", "route:/dashboard/ledger/outstanding"],
  "/dashboard/roznamcha/cash-entry": ["roznamcha:read", "roznamcha:create", "route:/dashboard/roznamcha/cash-entry"],
  "/dashboard/journal/posted-payment-spreadsheet": ["purchases:read", "sales:read", "roznamcha:read", "route:/dashboard/journal/posted-payment-spreadsheet"],
  "/dashboard/journal/purchase-order-payment/advance": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/advance"],
  "/dashboard/journal/purchase-order-payment/endorsement": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/endorsement"],
  "/dashboard/journal/purchase-order-payment/charges": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/charges"],
  "/dashboard/journal/purchase-order-payment/credit": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/credit"],
  "/dashboard/journal/purchase-order-payment/remaining": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/remaining"],
  "/dashboard/journal/purchase-order-payment/history": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/history"],
  "/dashboard/journal/purchase-order-payment/final": ["transactions:read", "purchases:read", "route:/dashboard/journal/purchase-order-payment/final"],
  "/dashboard/journal/sales-order-payment/advance": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/advance"],
  "/dashboard/journal/sales-order-payment/charges": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/charges"],
  "/dashboard/journal/sales-order-payment/credit": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/credit"],
  "/dashboard/journal/sales-order-payment/remaining": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/remaining"],
  "/dashboard/journal/sales-order-payment/history": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/history"],
  "/dashboard/journal/sales-order-payment/final": ["transactions:read", "sales:read", "route:/dashboard/journal/sales-order-payment/final"],
  "/dashboard/roznamcha/daily-expenses-bill": ["expenses:read", "expenses:create", "route:/dashboard/roznamcha/daily-expenses-bill"],
  "/dashboard/roznamcha/expenses-bill": ["expenses:read", "expenses:create", "route:/dashboard/roznamcha/expenses-bill"],
  "/dashboard/purchase/new-purchase-booking-order": ["purchases:read", "purchases:create", "route:/dashboard/purchase/new-purchase-booking-order"],
  "/dashboard/purchase/purchase-confirm": ["purchases:read", "purchases:update", "route:/dashboard/purchase/purchase-confirm"],
  "/dashboard/purchase/confirm-purchase": ["purchases:read", "purchases:update", "route:/dashboard/purchase/confirm-purchase"],
  "/dashboard/purchase/purchase-booking-journal-report": ["purchases:read", "reports:read", "route:/dashboard/purchase/purchase-booking-journal-report"],
  "/dashboard/purchase/purchase-order": ["purchases:read", "purchases:create", "route:/dashboard/purchase/purchase-order"],
  "/dashboard/purchase/purchase-order-tracking": ["purchases:read", "route:/dashboard/purchase/purchase-order-tracking"],
  "/dashboard/purchase/completed-purchase-bills": ["purchases:read", "route:/dashboard/purchase/completed-purchase-bills"],
  "/dashboard/purchase/purchase-loading-records": ["purchases:read", "purchases:update", "purchase_logistics:read", "route:/dashboard/purchase/purchase-loading-records"],
  "/dashboard/purchase/purchase-transfer-verification": ["purchases:read", "route:/dashboard/purchase/purchase-transfer-verification"],
  "/dashboard/purchase/transport-payment": ["purchases:read", "expenses:read", "expenses:create", "route:/dashboard/purchase/transport-payment"],
  "/dashboard/purchase/purchase-transit-lane": ["purchases:read", "sales:read", "purchase_logistics:read", "route:/dashboard/purchase/purchase-transit-lane"],
  "/dashboard/purchase/purchase-status-journal": ["purchases:read", "purchase_logistics:read", "route:/dashboard/purchase/purchase-status-journal"],
  "/dashboard/purchase/local-purchase": ["purchases:read", "purchases:create", "route:/dashboard/purchase/local-purchase"],
  "/dashboard/purchase/local-goods-received": ["purchases:read", "inventory:read", "route:/dashboard/purchase/local-goods-received"],
  "/dashboard/purchase/local-purchase-transfer-payment": ["purchases:read", "transactions:read", "route:/dashboard/purchase/local-purchase-transfer-payment"],
  "/dashboard/purchase/local-purchase-warehouse-transfer": ["purchases:read", "warehouses:read", "route:/dashboard/purchase/local-purchase-warehouse-transfer"],
  "/dashboard/purchase/local-purchase-loading": ["purchases:read", "route:/dashboard/purchase/local-purchase-loading"],
  "/dashboard/purchase/local-purchase-export": ["purchases:read", "shipping_records:read", "route:/dashboard/purchase/local-purchase-export"],
  "/dashboard/purchase/local-purchase-journal-report": ["purchases:read", "reports:read", "route:/dashboard/purchase/local-purchase-journal-report"],
  "/dashboard/consignment": ["purchases:read", "inventory:read", "route:/dashboard/consignment"],
  "/dashboard/sales/new-sales-booking-order": ["sales:read", "sales:create", "route:/dashboard/sales/new-sales-booking-order"],
  "/dashboard/sales/sales-confirm": ["sales:read", "sales:update", "route:/dashboard/sales/sales-confirm"],
  "/dashboard/sales/sales-booking-journal-report": ["sales:read", "reports:read", "route:/dashboard/sales/sales-booking-journal-report"],
  "/dashboard/sales/sales-payments": ["sales:read", "route:/dashboard/sales/sales-payments"],
  "/dashboard/sales/finalized-sales-orders": ["sales:read", "route:/dashboard/sales/finalized-sales-orders"],
  "/dashboard/sales/local-sales": ["sales:read", "sales:create", "route:/dashboard/sales/local-sales"],
  "/dashboard/sales/sales-loading": ["sales:read"],
  "/dashboard/sales/sales-order": ["sales:read", "sales:create", "route:/dashboard/sales/sales-order"],
  "/dashboard/purchase/country-transfer": ["purchases:read", "shipping_transfers:read", "route:/dashboard/purchase/country-transfer"],
  "/dashboard/inter-country-transfers": ["purchases:read", "shipping_records:read", "shipping_transfers:read", "route:/dashboard/inter-country-transfers"],
  "/dashboard/purchase/country-purchase-reports": ["purchases:read", "reports:read", "route:/dashboard/purchase/country-purchase-reports"],
  "/dashboard/bill-cost-profit": ["purchases:read", "expenses:read", "route:/dashboard/bill-cost-profit"],
  "/dashboard/expenses/purchase": ["purchases:read", "expenses:read", "route:/dashboard/expenses/purchase"],
  "/dashboard/expenses/sales": ["sales:read", "expenses:read", "route:/dashboard/expenses/sales"],
  "/dashboard/expenses/bill-expenses": ["expenses:read", "expenses:create", "route:/dashboard/expenses/bill-expenses"],
  "/dashboard/inventory": ["products:read", "inventory:read", "route:/dashboard/inventory"],
  "/dashboard/clearing-agent/customer-order": ["shipping_records:read", "clearing_agents:read", "customer_orders:step_1a:read", "customer_orders:step_1b:read", "customer_orders:step_1c:read", "route:/dashboard/clearing-agent/customer-order"],
  "/dashboard/clearing-agent/customer-bill": ["shipping_records:read", "clearing_bill_customer_charges:read", "route:/dashboard/clearing-agent/customer-bill"],
  "/dashboard/shipping-line": ["shipping_records:read", "route:/dashboard/shipping-line"],
  "/dashboard/shipping-line/bl-entry": ["shipping_records:read", "route:/dashboard/shipping-line/bl-entry"],
  "/dashboard/shipping-line/truck-entry": ["shipping_records:read", "route:/dashboard/shipping-line/truck-entry"],
  "/dashboard/shipping-line/air-entry": ["shipping_records:read", "route:/dashboard/shipping-line/air-entry"],
  "/dashboard/shipping-line/train-entry": ["shipping_records:read", "route:/dashboard/shipping-line/train-entry"],
  "/dashboard/shipping-line/tracking": ["shipping_records:read", "route:/dashboard/shipping-line/tracking"],
  "/dashboard/purchase/shipment-tracking": ["purchases:read", "route:/dashboard/purchase/shipment-tracking"],
  "/dashboard/tracking": ["dashboard:read", "shipping_records:read", "route:/dashboard/tracking"],
  "/dashboard/clearing-agent": ["clearing_agents:read", "route:/dashboard/clearing-agent"],
  "/dashboard/clearing-agent/truck-registration": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/truck-registration"],
  "/dashboard/shipping-line/handover-inbox": ["shipping_records:read", "shipping_transfers:read", "route:/dashboard/shipping-line/handover-inbox"],
  "/dashboard/shipping-line/account-access": ["accounts:read", "route:/dashboard/shipping-line/account-access"],
  // approval queue of Shipping Line accounts (Country Admin -> Operations Country Admin); the API decides who may act on each stage
  "/dashboard/shipping-line/account-approvals": ["accounts:read", "accounts:create", "approvals:read", "country_admin", "country_operations_admin", "global_operations_admin", "route:/dashboard/shipping-line/account-approvals"],
  "/dashboard/clearing-agent/general-expenses": ["shipping_records:read", "expenses:read", "route:/dashboard/clearing-agent/general-expenses"],
  "/dashboard/clearing-agent/business-agents": ["reports:read", "route:/dashboard/clearing-agent/business-agents"],
  "/dashboard/clearing-agent/journal": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/journal"],
  "/dashboard/clearing-agent/entry-master": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/entry-master"],
  "/dashboard/clearing-agent/import-customs-entry": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/import-customs-entry"],
  "/dashboard/clearing-agent/export-customs-entry": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/export-customs-entry"],
  "/dashboard/clearing-agent/down-transit-entry": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/down-transit-entry"],
  "/dashboard/clearing-agent/up-transit-entry": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/up-transit-entry"],
  "/dashboard/clearing-agent/warehouse-expenses": ["shipping_records:read", "expenses:read", "route:/dashboard/clearing-agent/warehouse-expenses"],
  "/dashboard/clearing-agent/truck-expenses": ["expenses_truck:read", "expenses:read", "route:/dashboard/clearing-agent/truck-expenses"],
  "/dashboard/clearing-agent/customer-expenses": ["expenses_customer:read", "expenses:read", "route:/dashboard/clearing-agent/customer-expenses"],
  "/dashboard/clearing-agent/customs-expenses": ["expenses_customs:read", "expenses:read", "route:/dashboard/clearing-agent/customs-expenses"],
  "/dashboard/clearing-agent/other-expenses": ["expenses_other:read", "expenses:read", "route:/dashboard/clearing-agent/other-expenses"],
  "/dashboard/clearing-agent/truck-freight-bill": ["expenses:read", "expenses:create", "route:/dashboard/clearing-agent/truck-freight-bill"],
  "/dashboard/settings/bank": ["banks:read", "route:/dashboard/settings/bank"],
  "/dashboard/settings/transfer-modes": ["settings:read", "route:/dashboard/settings/transfer-modes"],
  "/dashboard/settings/bank-names": ["settings:read", "route:/dashboard/settings/bank-names"],
  "/dashboard/settings/bill-report-details": ["settings:read", "route:/dashboard/settings/bill-report-details"],
  "/dashboard/settings/loading-types": ["settings:read", "route:/dashboard/settings/loading-types"],
  "/dashboard/roznamcha/reports/bank": ["banks:read", "roznamcha:read", "route:/dashboard/roznamcha/reports/bank"],
  "/dashboard/roznamcha/money-exchange": ["exchange_rates:read", "route:/dashboard/roznamcha/money-exchange"],
  "/dashboard/reports/exchange-rate": ["exchange_rates:read", "roznamcha:read", "route:/dashboard/reports/exchange-rate"],
  "/dashboard/investment-accounts": ["roznamcha:read", "route:/dashboard/investment-accounts"],
  "/dashboard/super-admin/investments": ["super_admin", "route:/dashboard/super-admin/investments"],
  "/dashboard/settings/customers": ["customers:read", "route:/dashboard/settings/customers"],
  "/dashboard/general-office/employees": ["users:read", "employees:read", "route:/dashboard/general-office/employees"],
  "/dashboard/general-office/employee-kyc": ["users:read", "employees:read", "route:/dashboard/general-office/employee-kyc"],
  "/dashboard/general-office/leave-attendance": ["users:read", "employees:read", "route:/dashboard/general-office/leave-attendance"],
  "/dashboard/general-office/payroll": ["users:read", "payroll:read", "route:/dashboard/general-office/payroll"],
  "/dashboard/general-office/wps-sif": ["users:read", "payroll:read", "route:/dashboard/general-office/wps-sif"],
  "/dashboard/general-office/performance": ["users:read", "employees:read", "tasks:read", "dashboard:read", "country_admin", "country_user", "main_branch_admin", "city_branch_admin", "city_branch_user", "hr_admin", "hr_manager", "route:/dashboard/general-office/performance"],
  "/dashboard/general-office/departments": ["users:read", "route:/dashboard/general-office/departments"],
  "/dashboard/general-office/gratuity": ["users:read", "payroll:read", "route:/dashboard/general-office/gratuity"],
  "/dashboard/settlement": ["transactions:read", "route:/dashboard/settlement"],
  "/dashboard/settlement/daily": ["transactions:read", "route:/dashboard/settlement/daily"],
  "/dashboard/settlement/payment": ["transactions:read", "route:/dashboard/settlement/payment"],
  "/dashboard/reports": ["reports:read", "route:/dashboard/reports"],
  "/dashboard/audit-monitoring": ["audit_logs:read", "super_admin", "super_admin_reports", "auditor_viewer", "business_super_admin", "shipping_super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "shipping_line_admin", "global_operations_admin", "country_operations_admin", "city_operations_admin", "route:/dashboard/audit-monitoring"],
  "/dashboard/documents": ["documents:read", "route:/dashboard/documents"],
  "/dashboard/ai-entry/messages": ["communication:read", "route:/dashboard/ai-entry/messages"],
  "/dashboard/ai-entry/voice-text": ["communication:read", "route:/dashboard/ai-entry/voice-text"],
  "/dashboard/messages/whatsapp": ["communication:read", "whatsapp:read", "route:/dashboard/messages/whatsapp"],
  "/dashboard/messages/email": ["communication:read", "route:/dashboard/messages/email"],
  "/dashboard/settings/email-accounts": ["communication:read", "settings:read", "route:/dashboard/settings/email-accounts"],
  "/dashboard/settings/super-admin-security": ["super_admin", "route:/dashboard/settings/super-admin-security"],
  "/dashboard/mail-management": ["communication:read", "route:/dashboard/mail-management"],
  "/dashboard/mail-management/users": ["users:read", "communication:read", "route:/dashboard/mail-management/users"],
  "/dashboard/mail-management/monitoring": ["audit_logs:read", "route:/dashboard/mail-management/monitoring"],
  "/dashboard/permissions/control-center": ["super_admin", "permissions:read", "route:/dashboard/permissions/control-center"],
  "/dashboard/reports/journal": ["reports:read", "ledgers:read", "route:/dashboard/reports/journal"],
  "/dashboard/bill-cost-profit/purchase": ["purchases:read", "expenses:read", "route:/dashboard/bill-cost-profit/purchase"],
  "/dashboard/bill-cost-profit/sales": ["sales:read", "expenses:read", "route:/dashboard/bill-cost-profit/sales"],
  "/dashboard/bill-cost-profit/expenses": ["expenses:read", "route:/dashboard/bill-cost-profit/expenses"],
  "/dashboard/bill-cost-profit/reports": ["reports:read", "expenses:read", "route:/dashboard/bill-cost-profit/reports"],
  "/dashboard/inventory/stock-reports/branch": ["inventory:read", "products:read", "route:/dashboard/inventory/stock-reports/branch"],
  "/dashboard/inventory/stock-reports/country": ["inventory:read", "products:read", "route:/dashboard/inventory/stock-reports/country"],
  "/dashboard/inventory/stock-reports/salesman": ["inventory:read", "products:read", "route:/dashboard/inventory/stock-reports/salesman"],
  "/dashboard/purchase/stock": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock"],
  "/dashboard/purchase/stock/report": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/report"],
  "/dashboard/purchase/stock/journal": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/journal"],
  "/dashboard/purchase/journal-booking-stock": ["purchases:read", "inventory:read", "sales:read", "route:/dashboard/purchase/journal-booking-stock"],
  "/dashboard/stock/ps-journal": ["purchases:read", "sales:read", "inventory:read", "route:/dashboard/stock/ps-journal"],
  "/dashboard/purchase/stock/loading": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/loading"],
  "/dashboard/purchase/stock/warehouse": ["inventory:read", "purchases:read", "warehouses:read", "route:/dashboard/purchase/stock/warehouse"],
  "/dashboard/purchase/stock/booking": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/booking"],
  "/dashboard/purchase/stock/confirmed": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/confirmed"],
  "/dashboard/purchase/stock/export": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/export"],
  "/dashboard/purchase/stock/local-market": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/local-market"],
  "/dashboard/purchase/stock/transfer": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/transfer"],
  "/dashboard/purchase/stock/history": ["purchases:read", "inventory:read", "route:/dashboard/purchase/stock/history"],
  "/dashboard/purchase/stock/import": ["purchases:read", "shipping_records:read", "route:/dashboard/purchase/stock/import"],
  "/dashboard/purchase/stock/in-transit": ["purchases:read", "shipping_records:read", "route:/dashboard/purchase/stock/in-transit"],
  "/dashboard/inventory/stock-reports": ["inventory:read", "products:read", "route:/dashboard/inventory/stock-reports"],
  "/dashboard/inventory/journal-stock": ["inventory:read", "purchases:read", "route:/dashboard/inventory/journal-stock"],
  "/dashboard/inventory/journal-report/branch": ["inventory:read", "reports:read", "route:/dashboard/inventory/journal-report/branch"],
  "/dashboard/clearing-agent/clearing-workspace": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/clearing-agent/clearing-workspace"],
  "/dashboard/transfer-center": ["shipping_transfers:read", "shipping_records:read", "route:/dashboard/transfer-center"],
  "/dashboard/user-tasks": ["tasks:read", "dashboard:read", "route:/dashboard/user-tasks"],
  "/dashboard/reports/super-admin": ["super_admin", "super_admin_reports", "route:/dashboard/reports/super-admin"],
  "/dashboard/reports/country": ["country_admin", "reports:read", "route:/dashboard/reports/country"],
  "/dashboard/reports/branch": ["reports:read", "route:/dashboard/reports/branch"],
  "/dashboard/reports/payments": ["reports:read", "route:/dashboard/reports/payments"],
  "/dashboard/reports/shipping": ["reports:read", "shipping_reports:read", "shipping_records:read", "route:/dashboard/reports/shipping"],
  "/dashboard/reports/financial-statements": ["reports:read", "ledgers:read", "route:/dashboard/reports/financial-statements"],
  "/dashboard/reports/handover": ["reports:read", "shipping_transfers:read", "route:/dashboard/reports/handover"],
  "/dashboard/reports/system-forms-directory": ["super_admin", "route:/dashboard/reports/system-forms-directory"],
  "/dashboard/ai-entry/approvals": ["approvals:read", "approvals:approve", "route:/dashboard/ai-entry/approvals"],
  "/dashboard/customer-inquiries/calls": ["communication:read", "customers:read", "route:/dashboard/customer-inquiries/calls"],
  "/dashboard/document-intelligence": ["documents:read", "route:/dashboard/document-intelligence"],
  "/dashboard/crm": ["customers:read", "crm:read", "route:/dashboard/crm"],
  "/dashboard/smart-due": ["smart_due:read", "dashboard:read", "route:/dashboard/smart-due"],
  "/dashboard/crm/customers/new": ["customers:create", "customers:read", "route:/dashboard/crm/customers/new"],
  "/dashboard/crm/reports": ["reports:read", "customers:read", "route:/dashboard/crm/reports"],
  "/dashboard/tax-einvoicing/uae/dashboard": ["uae_tax:read", "route:/dashboard/tax-einvoicing/uae/dashboard"],
  "/dashboard/tax-einvoicing/uae/vat-return": ["uae_tax:read", "uae_tax_filing:read", "route:/dashboard/tax-einvoicing/uae/vat-return"],
  "/dashboard/tax-einvoicing/uae/corporate-tax": ["uae_tax:read", "uae_tax_filing:read", "route:/dashboard/tax-einvoicing/uae/corporate-tax"],
  "/dashboard/tax-einvoicing/uae/e-invoices": ["uae_tax:read", "route:/dashboard/tax-einvoicing/uae/e-invoices"],
  "/dashboard/tax-einvoicing/uae/asp-fta-status": ["uae_tax:read", "route:/dashboard/tax-einvoicing/uae/asp-fta-status"],
  "/dashboard/tax-einvoicing/uae/vat-control": ["uae_tax:read", "route:/dashboard/tax-einvoicing/uae/vat-control"],
  "/dashboard/tax-einvoicing/uae/tax-reports": ["uae_tax:read", "reports:read", "route:/dashboard/tax-einvoicing/uae/tax-reports"],
  "/dashboard/settings/goods-master": ["products:read", "inventory:read", "goods:read", "route:/dashboard/settings/goods-master"],
  "/dashboard/settings/management/goods": ["products:read", "goods:read", "route:/dashboard/settings/management/goods"],
  "/dashboard/settings/management/chs-products": ["chs_products:read", "products:read", "route:/dashboard/settings/management/chs-products"],
  "/dashboard/settings/management": ["settings:read", "products:read", "route:/dashboard/settings/management"],
  "/dashboard/settings/product-categories": ["product_categories:read", "products:read", "route:/dashboard/settings/product-categories"],
  "/dashboard/settings/warehouse": ["warehouses:read", "route:/dashboard/settings/warehouse"],
  "/dashboard/communication-center": ["communication:read", "messages:read", "route:/dashboard/communication-center"],
  "/dashboard/customer-inquiries": ["communication:read", "customers:read", "route:/dashboard/customer-inquiries"],
  "/dashboard/customer-inquiries/follow-ups": ["communication:read", "customers:read", "route:/dashboard/customer-inquiries/follow-ups"],
  "/dashboard/customer-inquiries/intelligence": ["communication:read", "customers:read", "route:/dashboard/customer-inquiries/intelligence"],
  "/dashboard/customer-inquiries/reactivation": ["communication:read", "customers:read", "route:/dashboard/customer-inquiries/reactivation"],
  "/dashboard/return-sms-reply": ["communication:read", "messages:read", "route:/dashboard/return-sms-reply"],
  "/dashboard/settings": ["settings:read", "route:/dashboard/settings"],
  "/dashboard/settings/dashboard-settings": ["settings:read", "route:/dashboard/settings/dashboard-settings"],
  "/dashboard/settings/dashboard-super-admin": ["super_admin", "route:/dashboard/settings/dashboard-super-admin"],
  "/dashboard/settings/dashboard-country-admin": ["super_admin", "route:/dashboard/settings/dashboard-country-admin"],
  "/dashboard/settings/dashboard-branch": ["super_admin", "route:/dashboard/settings/dashboard-branch"],
  "/dashboard/settings/dashboard-shipping-line": ["super_admin", "route:/dashboard/settings/dashboard-shipping-line"],
  "/dashboard/settings/company-setup": ["companies:update", "companies:read", "route:/dashboard/settings/company-setup"],
  "/dashboard/settings/account-type": ["accounts:read", "settings:read", "route:/dashboard/settings/account-type"],
  "/dashboard/settings/account-categories": ["accounts:read", "settings:read", "route:/dashboard/settings/account-categories"],
  "/dashboard/settings/locations": ["countries:read", "settings:read", "route:/dashboard/settings/locations"],
  "/dashboard/settings/tax": ["uae_tax:read", "settings:read", "route:/dashboard/settings/tax"],
  "/dashboard/settings/translations": ["translations:read", "settings:read", "route:/dashboard/settings/translations"],
  "/dashboard/settings/name-dictionary": ["translations:read", "settings:read", "name_dictionary:approve", "route:/dashboard/settings/name-dictionary"],
  "/dashboard/settings/profile": ["profile:read", "users:read", "route:/dashboard/settings/profile"],
  "/dashboard/temp-bills/purchase": ["purchases:read", "route:/dashboard/temp-bills/purchase"],
  "/dashboard/temp-bills/sales": ["sales:read", "route:/dashboard/temp-bills/sales"],
  "/dashboard/temp-bills": ["purchases:read", "sales:read", "route:/dashboard/temp-bills"],
  "/dashboard/temp-bills/reports": ["purchases:read", "sales:read", "reports:read", "route:/dashboard/temp-bills/reports"]
};

/** Parent entries appended AFTER the specific ones: they cover sub-pages that previously had no entry at all. */
export const EXTRA_ROUTE_PERMISSIONS: Record<string, string[]> = {
  "/dashboard/ledger": ["ledgers:read", "route:/dashboard/ledger"],
  "/dashboard/roznamcha": ["roznamcha:read", "route:/dashboard/roznamcha"],
  "/dashboard/accounts": ["accounts:read", "route:/dashboard/accounts"],
  "/dashboard/journal": ["transactions:read", "purchases:read", "sales:read", "route:/dashboard/journal"],
  "/dashboard/tax-einvoicing": ["uae_tax:read", "pk_tax:read", "route:/dashboard/tax-einvoicing"],
  "/dashboard/tax": ["uae_tax:read", "pk_tax:read", "route:/dashboard/tax"],
  // NOT purchase_logistics: the parent prefix would open every unmapped purchase page (prices, payables) to an operations login;
  // Loading and Transit & Lane are mapped individually above.
  "/dashboard/purchase": ["purchases:read", "route:/dashboard/purchase"],
  "/dashboard/purchases": ["purchases:read", "route:/dashboard/purchases"],
  "/dashboard/purchase-loading-records": ["purchases:read", "purchase_logistics:read", "route:/dashboard/purchase-loading-records"],
  "/dashboard/sales": ["sales:read", "route:/dashboard/sales"],
  "/dashboard/stock": ["inventory:read", "route:/dashboard/stock"],
  "/dashboard/loading": ["shipping_records:read", "purchase_logistics:read", "route:/dashboard/loading"],
  "/dashboard/users": ["users:read", "route:/dashboard/users"],
  "/dashboard/employees": ["employees:read", "users:read", "route:/dashboard/employees"],
  "/dashboard/general-office": ["users:read", "employees:read", "payroll:read", "route:/dashboard/general-office"],
  "/dashboard/companies": ["companies:read", "route:/dashboard/companies"],
  "/dashboard/customers": ["customers:read", "route:/dashboard/customers"],
  "/dashboard/handovers": ["shipping_transfers:read", "record_transfers:read", "route:/dashboard/handovers"],
  "/dashboard/handover-report": ["shipping_transfers:read", "record_transfers:read", "route:/dashboard/handover-report"],
  "/dashboard/audit": ["audit_logs:read", "route:/dashboard/audit"],
  "/dashboard/all-release-entries": ["super_admin", "route:/dashboard/all-release-entries"],
  "/dashboard/branch-management": ["country_branches:read", "city_branches:read", "route:/dashboard/branch-management"],
  "/dashboard/clearing-agents": ["clearing_agents:read", "route:/dashboard/clearing-agents"],
  "/dashboard/shipping-lines": ["shipping_records:read", "route:/dashboard/shipping-lines"],
  "/dashboard/shipping": ["shipping_records:read", "route:/dashboard/shipping"],
  "/dashboard/kyc-reports": ["kyc:read", "route:/dashboard/kyc-reports"],
  "/dashboard/system-report": ["super_admin", "route:/dashboard/system-report"],
  "/dashboard/data": ["super_admin", "route:/dashboard/data"],
  "/dashboard/super": ["super_admin", "route:/dashboard/super"],
  "/dashboard/meta": ["super_admin", "route:/dashboard/meta"],
  "/dashboard/qvc": ["reports:read", "route:/dashboard/qvc"],
  "/dashboard/dgt-mail-management": ["communication:read", "route:/dashboard/dgt-mail-management"],
  "/dashboard/email": ["communication:read", "route:/dashboard/email"],
  "/dashboard/communication": ["communication:read", "route:/dashboard/communication"],
  "/dashboard/public-dgt-mail": ["communication:read", "route:/dashboard/public-dgt-mail"],
  "/dashboard/admin": ["settings:read", "super_admin", "route:/dashboard/admin"],
  "/dashboard/print-reports": ["reports:read", "route:/dashboard/print-reports"],
  // device-side print, PDF and label tools; each page reads only the login's own branding
  "/dashboard/office-studio": ["documents:read", "reports:read", "route:/dashboard/office-studio"],
  "/dashboard/agent": ["shipping_records:read", "clearing_agents:read", "route:/dashboard/agent"],
  "/dashboard/expenses": ["expenses:read", "route:/dashboard/expenses"],
  "/dashboard/clearing-agent": ["clearing_agents:read", "shipping_records:read", "route:/dashboard/clearing-agent"],
  "/dashboard/shipping-line": ["shipping_records:read", "route:/dashboard/shipping-line"],
  "/dashboard/general-office/my-profile": ["dashboard:read", "profile:read", "route:/dashboard/general-office/my-profile"],
  "/dashboard/walkthrough-video": ["dashboard:read", "route:/dashboard/walkthrough-video"],
  "/dashboard/support": ["dashboard:read", "route:/dashboard/support"],
  "/dashboard/search": ["dashboard:read", "route:/dashboard/search"]
};

export const ROUTE_PERMISSION_MAP: Record<string, string[]> = {
  ...BASE_ROUTE_PERMISSION_MAP,
  ...Object.fromEntries(Object.entries(EXTRA_ROUTE_PERMISSIONS).filter(([k]) => !(k in BASE_ROUTE_PERMISSION_MAP)))
};

/** Pages every authenticated login may open (their own data / generic shells). */
export const SHARED_ROUTES: readonly string[] = [
  "/dashboard", "/dashboard/search", "/dashboard/settings/profile", "/dashboard/general-office/my-profile", "/dashboard/walkthrough-video", "/dashboard/support", "/dashboard/user-tasks"
];

/** User-management pages (inside FINANCIAL_ROUTE_PREFIXES for ordinary strict logins). */
const USER_ADMIN_ROUTE_PREFIXES: readonly string[] = ["/dashboard/new-entry/users", "/dashboard/users"];

/** Financial / HR-money / system areas an operations or shipping-line login never opens, whatever its map entry says. */
export const FINANCIAL_ROUTE_PREFIXES: readonly string[] = [
  "/dashboard/ledger", "/dashboard/roznamcha", "/dashboard/accounts", "/dashboard/journal", "/dashboard/tax", "/dashboard/tax-einvoicing",
  "/dashboard/bill-cost-profit", "/dashboard/expenses", "/dashboard/settlement", "/dashboard/smart-due", "/dashboard/settings/bank",
  "/dashboard/general-office/payroll", "/dashboard/general-office/wps-sif", "/dashboard/general-office/gratuity",
  "/dashboard/general-office/payroll-tax", "/dashboard/general-office/payroll-reconciliation", "/dashboard/general-office/employees",
  "/dashboard/employees", "/dashboard/new-entry/users", "/dashboard/users", "/dashboard/super-admin", "/dashboard/super", "/dashboard/all-release-entries",
  "/dashboard/investment-accounts", "/dashboard/reports/payments", "/dashboard/reports/financial-statements", "/dashboard/reports/journal", "/dashboard/reports/exchange-rate",
  "/dashboard/crm", "/dashboard/customer-inquiries", "/dashboard/permissions", "/dashboard/system-report", "/dashboard/data", "/dashboard/audit",
  "/dashboard/audit-monitoring", "/dashboard/purchase/purchase-payments", "/dashboard/sales", "/dashboard/temp-bills", "/dashboard/ai-entry"
];

/**
 * Pages whose whole purpose is amounts / balances. A business login with the field-level financial permission DENIED
 * (finance_amounts:deny) never opens them, whatever module permission it holds. Narrower than FINANCIAL_ROUTE_PREFIXES:
 * user management, CRM etc. stay with their module permissions for such a login.
 */
export const AMOUNT_ROUTE_PREFIXES: readonly string[] = [
  "/dashboard/ledger", "/dashboard/roznamcha", "/dashboard/accounts", "/dashboard/journal", "/dashboard/tax", "/dashboard/tax-einvoicing",
  "/dashboard/bill-cost-profit", "/dashboard/expenses", "/dashboard/settlement", "/dashboard/smart-due", "/dashboard/settings/bank",
  "/dashboard/general-office/payroll", "/dashboard/general-office/wps-sif", "/dashboard/general-office/gratuity",
  "/dashboard/general-office/payroll-tax", "/dashboard/general-office/payroll-reconciliation",
  "/dashboard/investment-accounts", "/dashboard/reports/payments", "/dashboard/reports/financial-statements", "/dashboard/reports/journal", "/dashboard/reports/exchange-rate",
  "/dashboard/purchase/purchase-payments", "/dashboard/sales/sales-payments", "/dashboard/temp-bills", "/dashboard/super-admin", "/dashboard/all-release-entries", "/dashboard/crm"
];

/**
 * Pages that exist only in the SHIPPING LINE world. A Business-only login (operational domain 'business') never opens them —
 * the sidebar hides them and the server-side route gate answers 403 for a pasted URL. (A login that really works in both
 * worlds holds a 'both' assignment.)
 */
export const SHIPPING_ONLY_ROUTE_PREFIXES: readonly string[] = [
  "/dashboard/shipping-clearing", "/dashboard/shipping", "/dashboard/shipping-line", "/dashboard/shipping-lines",
  "/dashboard/clearing", "/dashboard/clearing-agent", "/dashboard/bl-entry", "/dashboard/manifest", "/dashboard/customs-clearance",
  "/dashboard/logistics", "/dashboard/reports/shipping"
];

/**
 * Pages that exist only in the BUSINESS (commercial trade / corporate finance) world. A Shipping-only login never opens them.
 * The Business-confidential reports match the APIs, which already refuse a Shipping-only login (assertNotShippingOnly).
 */
export const BUSINESS_ONLY_ROUTE_PREFIXES: readonly string[] = [
  "/dashboard/purchase", "/dashboard/sales", "/dashboard/temp-bills", "/dashboard/consignment", "/dashboard/journal",
  "/dashboard/business-edit-invoice", "/dashboard/bill-cost-profit", "/dashboard/inventory",
  "/dashboard/tax-einvoicing", "/dashboard/tax", "/dashboard/settings/tax",
  "/dashboard/general-office/payroll", "/dashboard/general-office/wps-sif", "/dashboard/general-office/gratuity",
  // Daily exchange rates are shared by Business and Shipping Roznamcha.
  "/dashboard/investment-accounts", "/dashboard/reports/payments", "/dashboard/reports/financial-statements", "/dashboard/reports/journal"
];

export type RouteAccessInput = {
  pathname: string;
  permissions: readonly string[] | null | undefined;
  roles: readonly string[] | null | undefined;
  operationalDomains?: readonly string[] | null;
  /** session.canViewFinancials — false denies AMOUNT_ROUTE_PREFIXES even to business roles (field-level financial deny) */
  canViewFinancials?: boolean | null;
};

export type RouteDecision = {
  allowed: boolean;
  reason: "super" | "shared" | "permission" | "no_permission" | "financial_denied" | "unmapped_denied" | "unmapped_legacy_allowed" | "domain_blocked";
};

const SORTED_PREFIXES = Object.keys(ROUTE_PERMISSION_MAP).sort((a, b) => b.length - a.length);

function matchesPrefix(path: string, prefix: string) {
  return path === prefix || path.startsWith(prefix + "/");
}

/** True when every role of the login is an operations / shipping-line role (strict, default-deny). */
export function isStrictLogin(roles: readonly string[] | null | undefined): boolean {
  const r = roles ?? [];
  return r.length > 0 && r.every((x) => NON_FINANCIAL_ROLES.includes(x));
}

/**
 * Branch Shipping Line users hold the owner-approved accounting bundle (customers, accounts, roznamcha entry …), so they are NOT
 * "strict" (financial routes stay open to their tokens) — but they remain DEFAULT-DENY: a page nobody mapped is refused to them.
 */
export function isDefaultDenyLogin(roles: readonly string[] | null | undefined): boolean {
  const r = roles ?? [];
  return r.length > 0 && r.every((x) => NON_FINANCIAL_ROLES.includes(x) || x === "shipping_line_user");
}

export function evaluateRouteAccess(input: RouteAccessInput): RouteDecision {
  const path = input.pathname.split("?")[0].replace(/\/+$/, "") || "/dashboard";
  const permSet = new Set<string>([...(input.permissions ?? []), ...(input.roles ?? [])]);
  if (permSet.has("super_admin")) return { allowed: true, reason: "super" };
  if (isClearingMenu(input) && !clearingMenuAllowsPath(path)) return { allowed: false, reason: "no_permission" };
  if (isTruckTrial(input) && !truckTrialAllowsPath(path)) return { allowed: false, reason: "no_permission" };
  if (permSet.has("*:*") && !isTruckTrial(input) && !isClearingMenu(input)) return { allowed: true, reason: "super" };

  // Pages whose only authority is Super Admin cannot be opened by a saved route
  // token on a lower role. Keep this in the shared policy, not a client blacklist.
  const mappedPath = ROUTE_PERMISSION_MAP[path] ? path : SORTED_PREFIXES.find((p) => p !== "/dashboard" && matchesPrefix(path, p));
  const required = mappedPath ? ROUTE_PERMISSION_MAP[mappedPath] : null;
  if (required?.includes("super_admin") && required.every((p) => p === "super_admin" || p.startsWith("route:"))) {
    return { allowed: false, reason: "no_permission" };
  }

  // a business-only login never opens the Shipping & Clearing area
  const domains = input.operationalDomains ?? null;
  if (domains && domains.length > 0 && domains.includes("business") && !domains.includes("shipping") && !domains.includes("both")) {
    if (SHIPPING_ONLY_ROUTE_PREFIXES.some((b) => matchesPrefix(path, b))) return { allowed: false, reason: "domain_blocked" };
  }

  // a shipping-only login never opens commercial trade booking (purchases, sales, consignment, corporate tax)
  if (domains && domains.length > 0 && domains.includes("shipping") && !domains.includes("business") && !domains.includes("both")) {
    if (BUSINESS_ONLY_ROUTE_PREFIXES.some((b) => matchesPrefix(path, b))) return { allowed: false, reason: "domain_blocked" };
  }

  const strict = isStrictLogin(input.roles);
  // the Shipping Line Super Admin is strict (no finance) but manages its own branches' users; each user page still needs its
  // own permission below, and the users API keeps it inside its domain
  const strictUserManager = (input.roles ?? []).some((r) => ["shipping_super_admin", "country_operations_admin", "city_operations_admin", "shipping_line_admin", "city_branch_admin"].includes(r)) && USER_ADMIN_ROUTE_PREFIXES.some((p) => matchesPrefix(path, p));
  if (strict && !strictUserManager && FINANCIAL_ROUTE_PREFIXES.some((p) => matchesPrefix(path, p))) return { allowed: false, reason: "financial_denied" };
  if (input.canViewFinancials === false && AMOUNT_ROUTE_PREFIXES.some((p) => matchesPrefix(path, p))) return { allowed: false, reason: "financial_denied" };

  if (SHARED_ROUTES.includes(path)) return { allowed: true, reason: "shared" };

  const grants = (reqs: string[], routeKey: string) => {
    if (permSet.has("route:" + routeKey) || permSet.has("route:" + path)) return true;
    return reqs.some((p) => {
      if (permSet.has(p)) return true;
      const [resource] = p.split(":");
      return p.includes(":") && permSet.has(resource + ":*");
    });
  };

  if (ROUTE_PERMISSION_MAP[path]) {
    return grants(ROUTE_PERMISSION_MAP[path], path) ? { allowed: true, reason: "permission" } : { allowed: false, reason: "no_permission" };
  }
  const prefix = SORTED_PREFIXES.find((p) => p !== "/dashboard" && matchesPrefix(path, p));
  if (prefix) {
    return grants(ROUTE_PERMISSION_MAP[prefix], prefix) ? { allowed: true, reason: "permission" } : { allowed: false, reason: "no_permission" };
  }
  return strict || isDefaultDenyLogin(input.roles) ? { allowed: false, reason: "unmapped_denied" } : { allowed: true, reason: "unmapped_legacy_allowed" };
}
