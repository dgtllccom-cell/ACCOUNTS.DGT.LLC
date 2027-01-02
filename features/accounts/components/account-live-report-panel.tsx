"use client";

import { accountSectionsFor } from "@/lib/accounts/account-type-sections";
import { useEffect, useState } from "react";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { Building2, Clock, FileText, Landmark, MapPin, Package, ReceiptText, User } from "lucide-react";
import { ACCOUNT_SHEET_CSS, SheetPart, SheetRows, SheetStrip, sheetInitials, type SheetRow } from "./account-sheet";
import { t } from "@/lib/i18n/ui";
import { localizeTerm, localizeName } from "@/lib/i18n/transliteration";
import { getLabel } from "./translations";

export type AccountLiveReportProps = {
  // Wizard States
  accountName: string;
  accountCode: string;
  globalAccountNumber?: string;
  accountTitle: string;
  subType: string;
  category: string;
  manualReferenceNumber?: string;
  currency: string;
  status?: string;
  lang?: SupportedLanguage;
  contacts?: Array<{ type: string; value: string }>;

  // Account Address fields
  addressCountryName?: string;
  addressStateName?: string;
  addressCityName?: string;
  addressPostalCode?: string;
  fullAddress?: string;

  // Operational Branch details
  branchAddress?: string;

  // Connected Master details
  customerDetail?: any;
  companyDetail?: any;
  bankDetail?: any;
  warehouseDetail?: any;
  shippingLineDetail?: any;
  linkedCountries?: string[];
  countriesList?: Array<{ id: string; name: string; iso2?: string | null }>;
  linkedCompanies?: Array<{ id: string; name: string; isPrimary?: boolean; code?: string; country?: string; detail?: any }>;
  linkedBanks?: Array<{ id: string; name: string; isPrimary?: boolean; branchName?: string; accountNumber?: string; currency?: string; detail?: any }>;
  linkedWarehouses?: Array<{ id: string; name: string; isPrimary?: boolean; code?: string; address?: string; detail?: any }>;
  companyRequired?: boolean;
  bankRequired?: boolean;
  warehouseRequired?: boolean;

  // Context metadata
  selectedCountryName?: string;
  selectedCountryCode?: string;
  selectedBranchName?: string;
  selectedBranchCode?: string;

  // Step navigation callbacks
  onEditStep?: (step: number) => void;

  // Audit Info
  auditCreatedBy?: string;
  auditCreatedOn?: string;
  auditLastModifiedBy?: string;
  auditLastModifiedOn?: string;

  // Actions
  onBack?: () => void;
  onPrint?: () => void;
  onPdf?: () => void;
  onExcel?: () => void;
  onEmail?: () => void;
  onWhatsApp?: () => void;
};

export function AccountLiveReportPanel({
  accountName,
  accountCode,
  globalAccountNumber,
  accountTitle,
  subType,
  category,
  manualReferenceNumber,
  currency,
  status = "In Progress",
  lang = "en",
  contacts,
  addressCountryName,
  addressStateName,
  addressCityName,
  addressPostalCode,
  fullAddress,
  branchAddress,
  customerDetail,
  companyDetail,
  bankDetail,
  warehouseDetail,
  linkedCompanies,
  linkedBanks,
  linkedWarehouses,
  companyRequired = true,
  bankRequired = false,
  warehouseRequired = false,
  selectedCountryName,
  selectedBranchName,
  selectedBranchCode,
  onEditStep,
  auditCreatedBy = "-", // never an invented creator: the form passes the real one when it has it
  auditCreatedOn,
  auditLastModifiedBy,
  auditLastModifiedOn
}: AccountLiveReportProps) {
  // Names (branch, company, bank, account title) are data: show the saved name or the approved variant the API sent, never a re-spelling.
  const showName = (val: string | null | undefined) => (val ? localizeName(val, lang) : "-");
  const trTerm = (val: string | null | undefined) => (val ? localizeTerm(val, lang) : "-");

  // The clock is read after the page has opened, so the server's text and the browser's text are never different
  const [defaultCreatedOn, setDefaultCreatedOn] = useState("");
  useEffect(() => {
    const now = new Date();
    setDefaultCreatedOn(`${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}`);
  }, []);

  const displayCreatedOn = auditCreatedOn || defaultCreatedOn;

  // Multi-link fallback resolution
  const primaryCompItem = linkedCompanies?.find((c) => c.isPrimary) || linkedCompanies?.[0];
  const effectiveCompany = companyDetail || primaryCompItem?.detail || primaryCompItem || null;

  const primaryBankItem = linkedBanks?.find((b) => b.isPrimary) || linkedBanks?.[0];
  const effectiveBank = bankDetail || primaryBankItem?.detail || primaryBankItem || null;

  const primaryWhItem = linkedWarehouses?.find((w) => w.isPrimary) || linkedWarehouses?.[0];
  const effectiveWarehouse = warehouseDetail || primaryWhItem?.detail || primaryWhItem || null;

  // What applies is decided by the selected Account Type + linked-master toggles
  const hasData = (o: any) => Boolean(o && typeof o === "object" && Object.values(o).some((v) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));
  const show = accountSectionsFor({
    accountTitle, subType, category,
    companyRequired, bankRequired, warehouseRequired,
    hasCustomer: hasData(customerDetail?.customer ?? customerDetail),
    hasCompany: Boolean(linkedCompanies?.length) && companyRequired,
    hasBank: Boolean(linkedBanks?.length) && bankRequired,
    hasWarehouse: Boolean(linkedWarehouses?.length) && warehouseRequired
  });

  // Contact resolution
  const primaryPhone =
    contacts?.find((c) => c.type?.toLowerCase().includes("mobile") || c.type?.toLowerCase().includes("phone"))?.value ||
    customerDetail?.mobile ||
    customerDetail?.phone ||
    effectiveCompany?.phone ||
    "-";

  const primaryEmail =
    contacts?.find((c) => c.type?.toLowerCase().includes("email"))?.value ||
    customerDetail?.email ||
    effectiveCompany?.email ||
    "-";

  const L = (k: Parameters<typeof getLabel>[0]) => getLabel(k, lang), more = (required: boolean, n?: number) => (!required ? L("skippedInFlow") : n && n > 1 ? `+${n - 1}` : undefined);
  const edit = (step: number) => ({ editLabel: L("edit"), onEdit: onEditStep ? () => onEditStep(step) : undefined });
  const row = (k: Parameters<typeof getLabel>[0], value?: string | null, wide?: boolean, ltr?: boolean): SheetRow => [L(k), value, wide, ltr];

  return (
    <div className="acs" data-testid="account-live-report">
      <style dangerouslySetInnerHTML={{ __html: ACCOUNT_SHEET_CSS }} />
      <div className="top">
        <span className="av" aria-hidden>{accountName.trim() ? sheetInitials(accountName) : <FileText />}</span>
        <div className="nm"><h2><bdi>{accountName || L("liveSummaryTitle")}</bdi></h2><p>{accountName ? L("liveSummaryTitle") : L("liveSummarySubtitle")}</p></div>
        <span className="pill"><i />{L("inProgress")}</span>
      </div>
      <SheetStrip items={[[L("localAccountCodeAuto"), accountCode], ...(globalAccountNumber ? [[L("globalAccountNumber"), globalAccountNumber] as [string, string]] : []), [L("referenceNo"), manualReferenceNumber]]} />

      <SheetPart color="#173a86" icon={ReceiptText} title={L("step1Label")} {...edit(1)}>
        <SheetRows rows={[row("accountName", accountName, true), row("accountType", trTerm(accountTitle)), row("subType", trTerm(subType)), row("category", category.trim().length <= 3 ? category : trTerm(category)), row("country", trTerm(selectedCountryName)), row("cityBranch", showName(selectedBranchName), true)]} />
      </SheetPart>

      <SheetPart color="#0e6b62" icon={MapPin} title={L("accountAddress")} {...edit(0)}>
        <SheetRows rows={[row("country", addressCountryName || trTerm(selectedCountryName)), row("stateProvince", addressStateName), row("city", addressCityName), row("zipPostalCode", addressPostalCode, false, true), row("fullFinalAddress", fullAddress, true)]} />
      </SheetPart>

      <SheetPart color="#3d4f9e" icon={Building2} title={L("operationalBranchFromMaster")} note={L("automaticFromBranchMaster")}>
        <SheetRows rows={[row("branchName", showName(selectedBranchName), true), row("branchCode", selectedBranchCode, false, true), row("branchAddress", branchAddress)]} />
      </SheetPart>

      {show.customer && (
        <SheetPart color="#8a4208" icon={User} title={L("customerInformation")} {...edit(2)}>
          <SheetRows rows={[row("customerName", customerDetail?.customer_name, true), row("customerType", trTerm(customerDetail?.gender || subType)), row("industry", trTerm(customerDetail?.industry)), row("contactPerson", customerDetail?.contact_person), row("phone", primaryPhone, false, true),
            row("email", primaryEmail, true, true), row("address", customerDetail?.address, true), row("taxNumber", customerDetail?.tax_number, true, true)]} />
        </SheetPart>
      )}

      {show.company && (
        <SheetPart color="#1f5f9c" icon={Building2} title={L("step3Label")} note={more(companyRequired, linkedCompanies?.length)} {...edit(3)}>
          <SheetRows rows={[row("companyName", showName(effectiveCompany?.name || effectiveCompany?.legal_name || effectiveCompany?.companyName), true), row("registrationNo", effectiveCompany?.registration_no || effectiveCompany?.registration_number, false, true),
            row("businessType", trTerm(effectiveCompany?.company_type || effectiveCompany?.business_type)), row("industry", trTerm(effectiveCompany?.industry)), row("branch", showName(effectiveCompany?.city_name || effectiveCompany?.country || selectedBranchName)),
            row("registeredAddress", effectiveCompany?.address || effectiveCompany?.registered_address, true)]} />
        </SheetPart>
      )}

      {show.bank && (
        <SheetPart color="#12703c" icon={Landmark} title={L("step4Label")} note={more(bankRequired, linkedBanks?.length)} {...edit(4)}>
          <SheetRows rows={[row("bankName", showName(effectiveBank?.bank_name || effectiveBank?.bankName || effectiveBank?.name), true), row("accountTitle", effectiveBank ? showName(effectiveBank.account_title || accountName) : "", true), row("accountNumber", effectiveBank?.account_number || effectiveBank?.accountNumber, true, true),
            row("iban", effectiveBank?.iban_number || effectiveBank?.iban, true, true), row("bankBranch", showName(effectiveBank?.branch_name || effectiveBank?.branchName || selectedBranchName)), row("swiftCode", effectiveBank?.swift_bic || effectiveBank?.swift_code, false, true)]} />
        </SheetPart>
      )}

      {show.warehouse && (
        <SheetPart color="#6b3fa0" icon={Package} title={L("warehouseDetails")} note={more(warehouseRequired, linkedWarehouses?.length)} {...edit(5)}>
          <SheetRows rows={[row("warehouse", effectiveWarehouse?.warehouse_name || effectiveWarehouse?.name, true), row("location", effectiveWarehouse?.city_name || effectiveWarehouse?.location || effectiveWarehouse?.address || effectiveWarehouse?.full_address, true),
            row("defaultStock", effectiveWarehouse?.is_default || effectiveWarehouse?.isPrimary ? t(lang, "common.yes", "Yes") : ""), row("remarks", effectiveWarehouse?.description || effectiveWarehouse?.remarks)]} />
        </SheetPart>
      )}

      <SheetPart color="#7a5a10" icon={Clock} title={L("auditInformation")}>
        <SheetRows rows={[row("createdBy", auditCreatedBy), row("createdOn", displayCreatedOn), row("lastModifiedBy", auditLastModifiedBy), row("lastModifiedOn", auditLastModifiedOn), row("status", L("inProgress"), true)]} />
      </SheetPart>
    </div>
  );
}
