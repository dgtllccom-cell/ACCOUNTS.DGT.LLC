/**
 * PHASE 1 — Multilingual field registry.
 *
 * Single source of truth for which user-facing text columns participate in the
 * multilingual system (stored in the central `record_translations` table).
 *
 * Modes:
 *   - "translate":    descriptive text (category/product/type/unit names, titles,
 *                     descriptions, labels). The translation engine produces real
 *                     translations for dictionary terms; unknown text falls back to
 *                     the original until a real MT engine or human correction is applied.
 *   - "transliterate": proper nouns (person / company / bank / place / vessel names).
 *                     These should be rendered phonetically per script, never "translated".
 *
 * Explicitly EXCLUDED (never auto-processed), by design:
 *   - Technical fields: ids, codes, uuids, foreign keys, timestamps, numbers, amounts,
 *     rates, emails, phones, urls, tokens, statuses/enums, hashes, file paths.
 *   - Free-form financial narration: transaction / journal / ledger / roznamcha line
 *     `description`, `narration`, `remarks`, `notes` — MUST stay exactly as entered
 *     (mistranslating accounting narration is unacceptable).
 *   - Reporting VIEWS (derived, not base tables) and denormalized `*_snapshot` copies.
 *   - The legacy per-language columns on `country_company_profiles` /
 *     `warehouses` / `communication_templates` (superseded by `record_translations`).
 *
 * This registry was generated from the live Production schema and then curated.
 * It is intentionally reviewable — a native speaker / owner can adjust any entry.
 * The automatic save workflow (Phase 2) reads only this registry.
 */

export type TranslateMode = "translate" | "transliterate";

export interface TranslatableField {
  field: string;
  mode: TranslateMode;
}

export const TRANSLATABLE_FIELDS: Record<string, TranslatableField[]> = {
  // ── Chart of accounts / ledgers (names can embed party names → transliterate) ──
  account_groups: [{ field: "name", mode: "transliterate" }],
  account_types: [{ field: "name", mode: "translate" }],
  accounts: [{ field: "name", mode: "transliterate" }],
  enterprise_accounts: [{ field: "name", mode: "transliterate" }],
  ledgers: [{ field: "name", mode: "transliterate" }],
  financial_periods: [{ field: "period_name", mode: "transliterate" }],

  // (goods / goods_variations are defined once, further below — a second copy here was a
  //  duplicate object key: TS1117, and the later definition was the one in effect anyway.)

  // ── Locations (place names → transliterate) ──
  countries: [{ field: "name", mode: "transliterate" }],
  states_provinces: [{ field: "name", mode: "transliterate" }],
  districts: [{ field: "name", mode: "transliterate" }],
  cities: [{ field: "name", mode: "transliterate" }],
  areas_locations: [{ field: "name", mode: "transliterate" }],
  postal_codes: [
    { field: "place_name", mode: "transliterate" },
    { field: "admin1_name", mode: "transliterate" },
    { field: "admin2_name", mode: "transliterate" },
    { field: "admin3_name", mode: "transliterate" },
  ],
  loading_ports: [{ field: "port_name", mode: "transliterate" }],
  received_ports: [{ field: "port_name", mode: "transliterate" }],
  ports: [{ field: "port_name", mode: "transliterate" }],
  erp_locations: [{ field: "name", mode: "transliterate" }],
  erp_location_terminals: [{ field: "name", mode: "transliterate" }],
  erp_customs_treatments: [{ field: "office_name", mode: "transliterate" }],
  route_templates: [
    { field: "name", mode: "transliterate" },
    { field: "description", mode: "translate" },
  ],

  // ── Organizations / parties ──
  parent_business_groups: [
    { field: "name", mode: "transliterate" },
    { field: "legal_name", mode: "transliterate" },
  ],
  companies: [
    { field: "name", mode: "transliterate" },
    { field: "legal_name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
    { field: "city_name", mode: "transliterate" },
    { field: "state_name", mode: "transliterate" },
    { field: "district_name", mode: "transliterate" },
    { field: "area_name", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
    { field: "address", mode: "translate" },
  ],
  country_company_profiles: [
    { field: "company_name", mode: "transliterate" },
    { field: "legal_name", mode: "transliterate" },
    { field: "hr_manager_name", mode: "transliterate" },
    { field: "hr_department_name", mode: "translate" },
  ],
  customers: [
    { field: "father_name", mode: "transliterate" },
    { field: "first_name", mode: "transliterate" },
    { field: "last_name", mode: "transliterate" },
    { field: "customer_name", mode: "transliterate" },
    { field: "company_name", mode: "transliterate" },
    { field: "contact_person", mode: "transliterate" },
    { field: "first_name", mode: "transliterate" },
    { field: "last_name", mode: "transliterate" },
    { field: "father_name", mode: "transliterate" },
    { field: "notes", mode: "translate" },
    // the address a customer gave (free text: "مال روڈ چمن") — enrolled so an approved version can be shown to other languages
    { field: "address", mode: "translate" },
  ],
  account_categories: [
    { field: "description", mode: "translate" },
    { field: "name", mode: "transliterate" },
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  employees: [
    { field: "full_name", mode: "transliterate" },
    { field: "designation", mode: "translate" },
    { field: "department", mode: "translate" },
    { field: "category", mode: "translate" },
  ],
  // ── Online Customer Inquiry / Meeting Record ──
  // ONE original row; these free-text fields get translated views via record_translations.
  // "View Original" bypasses localisation. Names transliterate, content translates.
  customer_inquiries: [
    { field: "company_name", mode: "transliterate" },
    { field: "contact_person", mode: "transliterate" },
    { field: "customer_name", mode: "transliterate" },
    { field: "customer_name", mode: "transliterate" },
    { field: "company_name", mode: "transliterate" },
    { field: "contact_person", mode: "transliterate" },
    { field: "business_type", mode: "translate" },
    { field: "inquiry_summary", mode: "translate" },
    { field: "meeting_notes", mode: "translate" },
    { field: "requirements", mode: "translate" },
  ],
  // ── Consignment Stock & Sales Register (tracking only) ──
  consignment: [
    { field: "party_name", mode: "transliterate" },
    { field: "title", mode: "translate" },
    { field: "party_name", mode: "transliterate" },
    { field: "title", mode: "translate" },
    { field: "notes", mode: "translate" },
  ],
  // ── HR masters (descriptive labels → translate) ──
  hr_departments: [
    { field: "description", mode: "translate" },
    { field: "name", mode: "transliterate" },{ field: "name", mode: "translate" }],
  hr_designations: [
    { field: "description", mode: "translate" },
    { field: "title", mode: "translate" },{ field: "title", mode: "translate" }],
  hr_leave_types: [
    { field: "name", mode: "transliterate" },{ field: "name", mode: "translate" }],
  hr_shifts: [
    { field: "name", mode: "transliterate" },{ field: "name", mode: "translate" }],
  hr_holidays: [
    { field: "name", mode: "transliterate" },{ field: "name", mode: "translate" }],

  // ── Temporary Purchase & Sales Bills Register (historical tracking only, NO accounting) ──
  temp_bill: [
    { field: "goods_name", mode: "translate" },
    { field: "party_name", mode: "transliterate" },
    { field: "party_name", mode: "transliterate" },
    { field: "goods_name", mode: "translate" },
    { field: "remarks", mode: "translate" },
  ],
  business_edit_invoices: [
    { field: "party_name", mode: "transliterate" },
    { field: "party_name", mode: "transliterate" },
    { field: "destination", mode: "translate" },
    { field: "notes", mode: "translate" },
    { field: "signature_name", mode: "transliterate" },
  ],
  branches: [
    { field: "name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
  ],
  country_branches: [
    { field: "name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
    { field: "address", mode: "translate" },
    { field: "branding_company_name", mode: "translate" },
    { field: "branding_address", mode: "translate" },
    { field: "branding_report_header", mode: "translate" },
    { field: "branding_report_footer", mode: "translate" },
  ],
  company_registration_types: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  city_branches: [
    { field: "name", mode: "transliterate" },
    { field: "city_name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
    { field: "address", mode: "translate" },
    { field: "branding_company_name", mode: "translate" },
    { field: "branding_address", mode: "translate" },
    { field: "branding_report_header", mode: "translate" },
    { field: "branding_report_footer", mode: "translate" },
  ],
  clearing_agents: [
    { field: "contact_person", mode: "transliterate" },{ field: "name", mode: "transliterate" },
    { field: "notes", mode: "translate" },
  ],
  clearing_agent_branches: [{ field: "name", mode: "transliterate" }],
  banks: [
    { field: "bank_name", mode: "transliterate" },
    { field: "branch_name", mode: "transliterate" },
    { field: "short_name", mode: "transliterate" },
    { field: "account_title", mode: "translate" },
    { field: "remarks", mode: "translate" },
  ],
  transfer_modes: [
    { field: "name", mode: "translate" },
    { field: "reference_label", mode: "translate" },
    { field: "reference_placeholder", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  bank_cheque_transactions: [
    { field: "bank_name", mode: "transliterate" },
    { field: "user_name", mode: "transliterate" },
  ],
  profiles: [{ field: "full_name", mode: "transliterate" }],

  // ── Product / inventory master (descriptive → translate) ──
  products: [
    { field: "product_name", mode: "translate" },
    { field: "product_description", mode: "translate" },
  ],
  product_categories: [
    { field: "category_name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  product_brands: [
    { field: "brand_name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  product_units: [{ field: "unit_name", mode: "translate" }],
  goods: [
    { field: "goods_name", mode: "translate" },
    { field: "variety", mode: "translate" },
    { field: "extra_details", mode: "translate" },
  ],
  goods_variations: [
    { field: "brand", mode: "translate" },
    { field: "variety", mode: "translate" },
    { field: "extra_details", mode: "translate" },
  ],
  warehouses: [
    { field: "warehouse_name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
    { field: "description", mode: "translate" },
  ],

  // ── Settings / master types (descriptive → translate) ──
  contact_types: [{ field: "name", mode: "translate" }],
  payment_methods: [{ field: "name", mode: "translate" }],
  tax_codes: [
    { field: "tax_name", mode: "translate" },
    { field: "country_name", mode: "transliterate" },
  ],
  roles: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  erp_role_templates: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  permissions: [{ field: "description", mode: "translate" }],
  erp_modules: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  management_categories: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  management_parameters: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  report_definitions: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  erp_report_templates: [{ field: "report_title", mode: "translate" }],
  saved_reports: [{ field: "name", mode: "translate" }],

  // ── Logistics / shipping (party & vessel names → transliterate; goods → translate) ──
  // Shipping-line MASTER (company name → transliterate). Distinct from the
  // *_records transaction tables below.
  shipping_lines: [
    { field: "contact_person", mode: "transliterate" },
    { field: "name", mode: "transliterate" },{ field: "name", mode: "transliterate" }],
  shipping_line_records: [
    { field: "shipping_line_name", mode: "transliterate" },
    { field: "vessel_name", mode: "transliterate" },
  ],
  shipping_bl_records: [
    { field: "shipping_line_name", mode: "transliterate" },
    { field: "vessel_name", mode: "transliterate" },
  ],
  shipment_documents: [{ field: "document_type", mode: "translate" }],
  document_types: [
    { field: "name", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  purchase_loading_records: [
    { field: "driver_name", mode: "transliterate" },
    { field: "carrier_name", mode: "transliterate" },
    // Country-to-Country Purchase — Transportation & Receiving.
    { field: "transport_company", mode: "transliterate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "shipping_line", mode: "transliterate" },
    { field: "transport_remarks", mode: "translate" },
    { field: "receiving_remarks", mode: "translate" },
    { field: "remarks", mode: "translate" },
  ],
  purchase_order_items: [
    { field: "goods_name", mode: "translate" },
    { field: "brand", mode: "translate" },
    { field: "unit_name", mode: "translate" },
  ],
  local_purchases: [
    { field: "goods_name", mode: "translate" },
    { field: "brand", mode: "translate" },
    { field: "supplier_name", mode: "transliterate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "warehouse_name", mode: "transliterate" },
    { field: "origin_country_name", mode: "transliterate" },
  ],
  import_truck_loadings: [
    { field: "goods_name", mode: "translate" },
    { field: "supplier_name", mode: "transliterate" },
    { field: "importer_name", mode: "transliterate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "remarks", mode: "translate" },
  ],
  transit_truck_loadings: [
    { field: "goods_name", mode: "translate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "remarks", mode: "translate" },
  ],
  truck_loadings: [
    { field: "goods_name", mode: "translate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "truck_name", mode: "transliterate" },
    { field: "truck_owner_name", mode: "transliterate" },
    { field: "remarks", mode: "translate" },
  ],
  trucks: [
    { field: "owner_address", mode: "transliterate" },
    { field: "owner_cnic_passport", mode: "transliterate" },
    { field: "owner_name_ar", mode: "transliterate" },
    { field: "owner_name_en", mode: "transliterate" },
    { field: "owner_name_fa", mode: "transliterate" },
    { field: "owner_name_ps", mode: "transliterate" },
    { field: "owner_name_ur", mode: "transliterate" },
    { field: "truck_name", mode: "transliterate" },
    { field: "driver_name", mode: "transliterate" },
    { field: "owner_name", mode: "transliterate" },
    { field: "notes", mode: "translate" },
  ],

  // ── Money exchange / expenses (party/place → transliterate; titles → translate) ──
  money_exchange_entries: [
    { field: "receipt_name", mode: "transliterate" },
    { field: "received_office_name", mode: "transliterate" },
    { field: "purchase_city", mode: "transliterate" },
    { field: "received_city", mode: "transliterate" },
  ],
  expenses_bills: [{ field: "bill_title", mode: "translate" }],
  sales_orders: [{ field: "customer_name", mode: "transliterate" }],

  // ── Documents / communication (titles/bodies → translate; names → transliterate) ──
  office_documents: [
    { field: "account_name", mode: "transliterate" },
    { field: "company_name", mode: "transliterate" },
    { field: "document_type", mode: "translate" },
    { field: "person_account_name", mode: "transliterate" },
    { field: "scanner_device_name", mode: "transliterate" },
    { field: "title", mode: "translate" },
    { field: "category", mode: "translate" },
    { field: "country_name", mode: "transliterate" },
    { field: "main_branch_name", mode: "transliterate" },
    { field: "city_branch_name", mode: "transliterate" },
  ],
  communication_templates: [
    { field: "title", mode: "translate" },
    { field: "category", mode: "translate" },
  ],
  communication_center_campaigns: [
    { field: "name", mode: "transliterate" },
    { field: "segment_name", mode: "transliterate" },
    { field: "body", mode: "translate" },
  ],
  communication_center_followups: [
    { field: "title", mode: "translate" },
    { field: "notes", mode: "translate" },
  ],
  communication_center_leads: [
    { field: "lead_name", mode: "transliterate" },
    { field: "company_name", mode: "transliterate" },
    { field: "contact_person", mode: "transliterate" },
    { field: "notes", mode: "translate" },
  ],
  communication_center_profiles: [
    { field: "office_name", mode: "transliterate" },
    { field: "branch_display_name", mode: "translate" },
  ],
  communication_reminder_rules: [{ field: "rule_name", mode: "transliterate" }],
  erp_email_accounts: [{ field: "display_name", mode: "translate" }],
  erp_email_providers: [{ field: "provider_name", mode: "transliterate" }],
  erp_pdf_email_jobs: [{ field: "document_title", mode: "translate" }],
  erp_assignments: [
    { field: "title", mode: "translate" },
    { field: "message", mode: "translate" },
  ],
  whatsapp_accounts: [{ field: "display_name", mode: "translate" }],
  whatsapp_contacts: [
    { field: "display_name", mode: "translate" },
    { field: "notes", mode: "translate" },
  ],
  whatsapp_messages: [{ field: "template_name", mode: "translate" }],

  // ── Transaction & operational descriptive text (narration / description / notes /
  //    remarks / memo). Enrolled as original-fallback (status "pending") — never
  //    machine-mangled; a human/engine translates later. Runtime source of truth is the
  //    DB table `translation_field_registry` (migrations 20260808 + 20260809). ──
  roznamcha_entries: [
    { field: "narration", mode: "translate" },
    { field: "entry_category", mode: "translate" },
  ],
  roznamcha_lines: [{ field: "description", mode: "translate" }],
  journal_entries: [{ field: "memo", mode: "translate" }],
  journal_lines: [{ field: "description", mode: "translate" }],
  ledger_posting_batches: [{ field: "narration", mode: "translate" }],
  ledger_posting_lines: [
    { field: "description", mode: "translate" },
    { field: "remarks", mode: "translate" },
  ],
  transactions: [{ field: "description", mode: "translate" }],
  inter_branch_ledger_transfers: [{ field: "remarks", mode: "translate" }],
  purchase_order_expenses: [{ field: "description", mode: "translate" }],
  purchase_order_payments: [{ field: "narration", mode: "translate" }],
  sales_order_payments: [{ field: "remarks", mode: "translate" }],
  approval_status_history: [{ field: "note", mode: "translate" }],
  clearing_customer_orders: [
    { field: "customer_name", mode: "transliterate" },
    { field: "goods_name", mode: "translate" },
    { field: "goods_variation_label", mode: "translate" },
    { field: "goods_brand", mode: "translate" },
    { field: "goods_size", mode: "translate" },
    { field: "goods_origin_country_name", mode: "transliterate" },
    { field: "route_name", mode: "translate" },
    { field: "exporter_name", mode: "transliterate" },
    { field: "importer_name", mode: "transliterate" },
    { field: "notify_party_name", mode: "transliterate" },
    { field: "buyer_name", mode: "transliterate" },
    { field: "loading_country_name", mode: "transliterate" },
    { field: "receiving_country_name", mode: "transliterate" },
    { field: "loading_port_name", mode: "transliterate" },
    { field: "destination_port_name", mode: "transliterate" },
    { field: "loading_source_name", mode: "transliterate" },
    { field: "cargo_details", mode: "translate" },
    { field: "truck_driver_name", mode: "transliterate" },
    { field: "truck_owner_name", mode: "transliterate" },
    // Operational shipping remarks (not financial ledger narration) — the 5-language
    // cross-country handover spec explicitly requires these to translate.
    { field: "remarks", mode: "translate" },
  ],
  clearing_customer_order_parties: [
    { field: "party_customer_name", mode: "transliterate" },
    { field: "party_company_name", mode: "transliterate" },
    { field: "selected_address_text", mode: "translate" },
  ],
  clearing_customer_order_legs: [
    { field: "from_country_name", mode: "transliterate" },
    { field: "to_country_name", mode: "transliterate" },
    { field: "from_location_text", mode: "transliterate" },
    { field: "to_location_text", mode: "transliterate" },
    { field: "customs_point_text", mode: "transliterate" },
    { field: "duty_payer", mode: "transliterate" },
    { field: "truck_driver_name", mode: "transliterate" },
    { field: "vessel_name", mode: "transliterate" },
    { field: "remarks", mode: "translate" },
    { field: "bill_of_entry_no", mode: "transliterate" },
    { field: "declaration_reference", mode: "transliterate" },
    { field: "pgm_number", mode: "transliterate" },
  ],
  clearing_customer_order_loading_allocations: [
    { field: "source_location_text", mode: "transliterate" },
    { field: "remarks", mode: "translate" },
  ],
  // Shipping billing/receipts plan (Phase 1.8) registered these two in the DB
  // translation_field_registry but this TS registry — the one the real
  // translateMasterRecord() engine actually reads — was never updated to match,
  // so every remarks entry silently stayed English-tagged regardless of the
  // language it was typed in.
  clearing_bill_customer_charges: [{ field: "remarks", mode: "translate" }],
  customer_receipts: [{ field: "remarks", mode: "translate" }],

  // ── Added 2026-09-13: 109-route localization backlog batch ──
  ai_call_number_map: [
    { field: "label", mode: "translate" },
  ],
  bill_expenses: [
    { field: "party_name", mode: "transliterate" },
  ],
  business_edit_invoice_events: [
    { field: "actor_name", mode: "transliterate" },
  ],
  business_edit_invoice_lines: [
    { field: "brand", mode: "translate" },
    { field: "description", mode: "translate" },
    { field: "goods_name", mode: "translate" },
  ],
  business_shipping_handovers: [
    { field: "approved_by_name", mode: "transliterate" },
  ],
  clearing_agent_custom_entries: [
    { field: "agent_name", mode: "transliterate" },
    { field: "consignee_name", mode: "transliterate" },
    { field: "consignor_name", mode: "transliterate" },
    { field: "goods_description", mode: "translate" },
  ],
  clearing_payment_bills: [
    { field: "agent_name", mode: "transliterate" },
    { field: "port_name", mode: "transliterate" },
  ],
  consignment_container: [
    { field: "vessel_name", mode: "transliterate" },
  ],
  consignment_container_good: [
    { field: "goods_name", mode: "translate" },
    { field: "unit_label", mode: "translate" },
  ],
  consignment_event: [
    { field: "actor_name", mode: "transliterate" },
  ],
  consignment_expense: [
    { field: "description", mode: "translate" },
  ],
  consignment_sale: [
    { field: "buyer_name", mode: "transliterate" },
    { field: "goods_name", mode: "translate" },
    { field: "unit_label", mode: "translate" },
  ],
  contract_register_audit: [
    { field: "actor_name", mode: "transliterate" },
  ],
  country_tax_settings: [
    { field: "tax_name", mode: "transliterate" },
  ],
  crm_action_items: [
    { field: "branch_name", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
    { field: "party_name", mode: "transliterate" },
    { field: "responsible_user_name", mode: "transliterate" },
  ],
  crm_followup_notes: [
    { field: "user_name", mode: "transliterate" },
  ],
  customer_inquiry_attachments: [
    { field: "name", mode: "transliterate" },
  ],
  customer_inquiry_events: [
    { field: "actor_name", mode: "transliterate" },
  ],
  daily_branch_summaries: [
    { field: "branch_name", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
  ],
  daily_usd_rates: [
    { field: "branch_name", mode: "transliterate" },
    { field: "user_name", mode: "transliterate" },
  ],
  dgt_conversations: [
    { field: "last_message_preview", mode: "translate" },
    { field: "title", mode: "translate" },
  ],
  dgt_messages: [
    { field: "body", mode: "translate" },
  ],
  document_intake_drafts: [
    { field: "consumed_by_name", mode: "transliterate" },
  ],
  document_intake_events: [
    { field: "actor_name", mode: "transliterate" },
  ],
  document_intake_fields: [
    { field: "validation_message", mode: "translate" },
  ],
  document_intake_jobs: [
    { field: "uploaded_by_name", mode: "transliterate" },
  ],
  document_intake_line_items: [
    { field: "brand", mode: "translate" },
    { field: "description", mode: "translate" },
  ],
  document_intake_matches: [
    { field: "label", mode: "translate" },
  ],
  document_type_registry: [
    { field: "name", mode: "transliterate" },
  ],
  enterprise_audit_events: [
    { field: "branch_name", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
    { field: "party_name", mode: "transliterate" },
    { field: "user_name", mode: "transliterate" },
  ],
  erp_documents: [
    { field: "name", mode: "transliterate" },
  ],
  general_brand_print_settings: [
    { field: "approved_by_label", mode: "translate" },
    { field: "brand_name", mode: "translate" },
    { field: "checked_by_label", mode: "translate" },
    { field: "prepared_by_label", mode: "translate" },
  ],
  hr_checklist_templates: [
    { field: "description", mode: "translate" },
    { field: "task_name", mode: "transliterate" },
  ],
  hr_employee_checklist: [
    { field: "task_name", mode: "transliterate" },
  ],
  hr_employee_kyc_documents: [
    { field: "document_type", mode: "translate" },
  ],
  hr_employee_kyc_requirements: [
    { field: "label", mode: "translate" },
  ],
  hr_employee_position_events: [
    { field: "new_department", mode: "translate" },
    { field: "new_designation", mode: "translate" },
    { field: "prev_department", mode: "translate" },
    { field: "prev_designation", mode: "translate" },
  ],
  hr_employee_transfers: [
    { field: "new_department", mode: "translate" },
    { field: "prev_department", mode: "translate" },
  ],
  hr_gratuity_policy: [
    { field: "name", mode: "transliterate" },
  ],
  hr_payroll_run_events: [
    { field: "actor_name", mode: "transliterate" },
  ],
  hr_payroll_tax_config: [
    { field: "name", mode: "transliterate" },
  ],
  inter_country_transfers: [
    { field: "claim_description", mode: "translate" },
    { field: "customer_party_name", mode: "transliterate" },
  ],
  office_assets: [
    { field: "asset_name", mode: "transliterate" },
  ],
  sale_invoice_types: [
    { field: "description", mode: "translate" },
    { field: "name", mode: "translate" },
  ],
  sales_order_items: [
    { field: "brand", mode: "translate" },
    { field: "goods_name", mode: "translate" },
    { field: "unit_name", mode: "translate" },
  ],
  settlement_transactions: [
    { field: "party_name", mode: "transliterate" },
  ],
  shipping_agent_entries: [
    { field: "agent_name", mode: "transliterate" },
    { field: "city_name", mode: "transliterate" },
    { field: "contact_person", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
    { field: "shipping_line_name", mode: "transliterate" },
  ],
  super_admin_capital_accounts: [
    { field: "description", mode: "translate" },
  ],
  transit_entries: [
    { field: "branch_name", mode: "transliterate" },
    { field: "country_name", mode: "transliterate" },
    { field: "goods_name", mode: "translate" },
    { field: "super_agent_name", mode: "transliterate" },
  ],
  uae_designated_zones: [
    { field: "zone_name", mode: "transliterate" },
  ],
  uae_e_invoices: [
    { field: "buyer_name", mode: "transliterate" },
    { field: "document_type", mode: "translate" },
  ],
  uae_tax_audit_log: [
    { field: "actor_name", mode: "transliterate" },
  ],
  uae_tax_entities: [
    { field: "legal_name", mode: "transliterate" },
    { field: "registered_name", mode: "transliterate" },
  ],
  uae_tax_lines: [
    { field: "account_name", mode: "transliterate" },
    { field: "description", mode: "translate" },
    { field: "party_name", mode: "transliterate" },
  ],
  user_activity_events: [
    { field: "module_name", mode: "transliterate" },
    { field: "user_name", mode: "transliterate" },
  ],
  user_task_attachments: [
    { field: "name", mode: "transliterate" },
  ],
  user_task_notifications: [
    { field: "title", mode: "translate" },
  ],
  user_tasks: [
    { field: "department", mode: "translate" },
    { field: "description", mode: "translate" },
    { field: "related_record_label", mode: "translate" },
    { field: "title", mode: "translate" },
  ],
};

/** Fields for a given table, or an empty array if the table has none registered. */
export function getTranslatableFields(table: string): TranslatableField[] {
  return TRANSLATABLE_FIELDS[table] ?? [];
}

/** All registered table names. */
export function translatableTables(): string[] {
  return Object.keys(TRANSLATABLE_FIELDS);
}
