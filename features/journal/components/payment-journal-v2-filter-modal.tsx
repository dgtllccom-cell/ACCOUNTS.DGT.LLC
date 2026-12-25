"use client";

import React from "react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { SearchFiltersModal, SearchFilterField, sfControl, type QuickStatus } from "@/components/filters/search-filters-modal";

/**
 * Payment Journal "Search & Filters" — now a thin wrapper over the ONE shared modal
 * (components/filters/search-filters-modal.tsx); same fields, statuses, preset key and behaviour as before.
 */
export interface PaymentJournalV2FilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  country: string;
  onCountryChange: (val: string) => void;
  countryOptions: { label: string; value: string }[];
  branch: string;
  onBranchChange: (val: string) => void;
  branchOptions: { label: string; value: string }[];
  city: string;
  onCityChange: (val: string) => void;
  cityOptions?: { label: string; value: string }[];
  status: string;
  onStatusChange: (val: string) => void;
  dateRange: { from?: string | null; to?: string | null };
  onDateRangeChange: (from: string, to: string) => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  partyLabel: string; // "Supplier" or "Customer"
  partyValue: string;
  onPartyValueChange: (val: string) => void;
  partyOptions?: { label: string; value: string }[];
  onReset: () => void;
  onApply: () => void;
  onSaveFilter?: () => void;
}

export function PaymentJournalV2FilterModal({
  isOpen, onClose, country, onCountryChange, countryOptions, branch, onBranchChange, branchOptions, city, onCityChange, cityOptions = [],
  status, onStatusChange, dateRange, onDateRangeChange, searchQuery, onSearchQueryChange, partyLabel, partyValue, onPartyValueChange,
  partyOptions = [], onReset, onApply, onSaveFilter
}: PaymentJournalV2FilterModalProps) {
  const lang = useActiveLanguage();
  const statuses: QuickStatus[] = [
    { label: translateHeader(lang, "All"), value: "", tone: "slate" },
    { label: translateHeader(lang, "Paid"), value: "paid", tone: "emerald" },
    { label: translateHeader(lang, "Partial"), value: "partial", tone: "amber" },
    { label: translateHeader(lang, "Pending"), value: "pending", tone: "sky" },
    { label: translateHeader(lang, "Overdue"), value: "overdue", tone: "rose" },
  ];
  const cities = cityOptions.length > 0 ? cityOptions : ["Dubai", "Lahore", "Karachi", "Kabul"].map((c) => ({ label: c, value: c }));
  return (
    <SearchFiltersModal
      isOpen={isOpen}
      onClose={onClose}
      level="super"
      country={country} onCountryChange={onCountryChange} countryOptions={countryOptions}
      branch={branch} onBranchChange={onBranchChange} branchOptions={branchOptions}
      city={city} onCityChange={onCityChange} cityOptions={cities}
      status={status} onStatusChange={onStatusChange} statuses={statuses}
      dateRange={dateRange} onDateRangeChange={onDateRangeChange}
      searchQuery={searchQuery} onSearchQueryChange={onSearchQueryChange}
      searchPlaceholder={translateHeader(lang, "PO No, Invoice, Supplier, Reference...")}
      onReset={onReset}
      onApply={onApply}
      saveKey="dgt_erp_payment_journal_filter_preset"
      preset={{ country, branch, city, status, dateRange, partyValue, searchQuery }}
      onSaveFilter={onSaveFilter}
    >
      <SearchFilterField label={translateHeader(lang, partyLabel)} wide>
        <select value={partyValue} onChange={(e) => onPartyValueChange(e.target.value)} className={sfControl}>
          <option value="">{translateHeader(lang, `All ${partyLabel}s`)}</option>
          {partyOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      </SearchFilterField>
    </SearchFiltersModal>
  );
}
