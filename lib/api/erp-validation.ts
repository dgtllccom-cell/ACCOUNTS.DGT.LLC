import { paymentEntrySchema } from "@/lib/payments/entry-details";
import { isExactPurchaseAppliedAmount } from "@/lib/purchases/payment-request";
import { z } from "zod";
import { approvalActions, approvalStatuses } from "@/lib/approval/approval-actions";
import { paymentEntryTypes, roznamchaTypes } from "@/lib/accounting/roznamcha-flow";
import { enterpriseRoles } from "@/lib/permissions/enterprise-roles";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().uuid();
export const optionalUuidSchema = z.preprocess((val) => {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed || trimmed === "none" || trimmed === "all" || trimmed === "null" || trimmed === "undefined") {
      return null;
    }
    if (UUID_REGEX.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  return null;
}, z.string().uuid().nullable().optional());
export const supportedLanguageSchema = z.enum(["en", "ar", "ur", "fa", "ps"]);

export const scopeSchema = z.object({
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema
});

export const permissionCheckSchema = scopeSchema.extend({
  resource: z.string().min(2).max(80),
  action: z.string().min(2).max(40)
});

export const approvalCreateSchema = scopeSchema.extend({
  resource: z.string().min(2).max(120),
  action: z.enum(approvalActions),
  targetTable: z.string().min(2).max(120),
  targetId: uuidSchema,
  reason: z.string().max(1000).optional(),
  beforeData: z.unknown().optional(),
  afterData: z.unknown().optional()
});

export const approvalDecisionSchema = z.object({
  action: z.enum(["approve", "reject", "cancel", "unlock"]),
  note: z.string().max(1000).optional(),
  countryId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  recordTable: z.string().min(2).max(120).optional(),
  recordId: uuidSchema.optional()
});

export const recordTranslationSchema = z.object({
  recordTable: z.string().min(2).max(120),
  recordId: uuidSchema,
  fieldName: z.string().min(1).max(120),
  originalText: z.string().min(1).max(10_000),
  originalLanguage: supportedLanguageSchema,
  translations: z
    .object({
      en: z.string().max(10_000).optional(),
      ar: z.string().max(10_000).optional(),
      ur: z.string().max(10_000).optional(),
      fa: z.string().max(10_000).optional(),
      ps: z.string().max(10_000).optional()
    })
    .optional(),
  source: z.enum(["auto", "manual", "imported"]).default("manual")
});

const moneySchema = z.coerce.number().finite().min(0).default(0);
const positiveRateSchema = z.coerce.number().finite().positive().default(1);
const accountKindSchema = z.enum(["asset", "liability", "equity", "income", "expense"]);
export const ledgerScopeSchema = z.enum(["super_admin", "country", "main_branch", "city_branch"]);
const normalBalanceSchema = z.enum(["debit", "credit"]);

const ledgerPostingLineCoreSchema = z.object({
  // Backward-compatible: older flows used `accounts.id` as `accountId`.
  // Newer enterprise accounting uses `enterprise_accounts.id` as `enterpriseAccountId`.
  // For posting, at least one should be provided (or the ledger can imply enterpriseAccountId).
  accountId: uuidSchema.optional().nullable(),
  enterpriseAccountId: uuidSchema.optional().nullable(),
  ledgerId: uuidSchema.optional().nullable(),
  description: z.string().max(5000).optional(),
  debit: moneySchema,
  credit: moneySchema,
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
  exchangeRate: positiveRateSchema,
  accountNumber: z.string().trim().max(120).optional().nullable(),
  manualReferenceNumber: z.string().trim().max(120).optional().nullable(),
  customerNumber: z.string().trim().max(120).optional().nullable(),
  countrySerialNumber: z.string().trim().max(120).optional().nullable(),
  branchSerialNumber: z.string().trim().max(120).optional().nullable()
});

export const ledgerPostingLineSchema = ledgerPostingLineCoreSchema.superRefine((input, context) => {
  if (!input.accountId && !input.enterpriseAccountId && !input.ledgerId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accountId"],
      message: "accountId, enterpriseAccountId, or ledgerId is required"
    });
  }
});

export const ledgerPostingSchema = scopeSchema
  .extend({
    mode: z.enum(["validate", "post"]).default("validate"),
    scope: ledgerScopeSchema.default("city_branch"),
    entryDate: z.string().date(),
    referenceNo: z.string().max(120).optional(),
    narration: z.string().max(1000).optional(),
    lines: z.array(ledgerPostingLineSchema).min(2)
  })
  .superRefine((input, context) => {
    if (input.mode === "post" && input.lines.some((line) => !line.ledgerId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lines"],
        message: "ledgerId is required on every line when posting"
      });
    }
  });

export const roznamchaLineSchema = ledgerPostingLineCoreSchema
  .extend({
    paymentEntryType: z.enum(paymentEntryTypes),
    // How this line's USD equivalent is set: "approved" = the country's approved daily rate,
    // "manual" = the rate typed inline for this entry (no approved rate), "base" = base-currency line.
    rateSource: z.enum(["base", "approved", "manual"]).optional().nullable(),
    // The currency the user selected for the entry (for example USD converted into the account currency).
    entryCurrency: z.string().trim().length(3).transform((value) => value.toUpperCase()).optional().nullable()
  })
  .superRefine((input, context) => {
    if (!input.accountId && !input.enterpriseAccountId && !input.ledgerId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accountId"],
        message: "accountId, enterpriseAccountId, or ledgerId is required"
      });
    }
  });

export const roznamchaPostingSchema = scopeSchema
  .extend({
    mode: z.enum(["validate", "post"]).default("validate"),
    type: z.enum(roznamchaTypes),
    entryDate: z.string().date(),
    journalNo: z.string().min(1).max(120),
    voucherNo: z.string().min(1).max(120),
    paymentMethodId: optionalUuidSchema,
    referenceNo: z.string().max(120).optional(),
    narration: z.string().max(5000).optional(),
    lines: z.array(roznamchaLineSchema).min(1),
    paymentDetails: z.record(z.string(), z.unknown()).optional().nullable(),
    sourceModule: z.string().max(60).optional().nullable(),
    sourceTransactionType: z.string().max(60).optional().nullable(),
    sourceTransactionId: optionalUuidSchema,
    sourceReferenceNo: z.string().max(120).optional().nullable(),
    roznamchaCategory: z.enum(["business", "bank", "cash", "invoice", "transfer", "shipping"]).optional().nullable(),
    // Source domain of THIS transaction. Only consulted when the ledger's account is a shared
    // ("both") Account Master row; single-domain accounts always keep their own domain.
    operationalDomain: z.enum(["business", "shipping"]).optional().nullable(),
    originalLanguage: supportedLanguageSchema.default("en"),
    translations: z.record(z.string(), z.record(supportedLanguageSchema, z.string().trim())).optional()
  })
  .superRefine((input, context) => {
    if (input.mode === "post" && input.lines.some((line) => !line.ledgerId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lines"],
        message: "ledgerId is required on every line when posting"
      });
    }
  });

export const rolesQuerySchema = z.object({
  includeMatrix: z.coerce.boolean().default(true)
});

export const roleNameSchema = z.enum(enterpriseRoles);
export const approvalStatusSchema = z.enum(approvalStatuses);

/**
 * Access-profile fields of a user_role_assignments row (RBAC v2). The STORED role keeps deciding the scope level; the access
 * profile narrows it to an operational / shipping-line role (lib/permissions/enterprise-roles deriveEffectiveRole).
 *   financialAccess: role_default = the role template decides; deny = finance_amounts:deny; allow = finance_amounts:read.
 */
export const assignmentAccessFields = {
  accessProfile: z.enum(["operations", "shipping_line"]).nullable().optional(),
  // absent must stay ABSENT (undefined): optionalUuidSchema turns undefined into null, which made every user edit (even a
  // plain deactivation) look like "remove the shipping line" and fail for a Shipping Line login
  shippingLineId: z.preprocess(
    (v) => (v === undefined ? undefined : v === null || v === "" || v === "none" || v === "null" ? null : v),
    uuidSchema.nullable().optional()
  ),
  warehouseIds: z.array(uuidSchema).max(50).nullable().optional(),
  effectiveFrom: z.string().date().nullable().optional(),
  effectiveTo: z.string().date().nullable().optional(),
  financialAccess: z.enum(["role_default", "deny", "allow"]).optional()
};

export const userCreateSchema = scopeSchema.extend({
  mode: z.enum(["create_login", "assign_scope"]).default("create_login"),
  assignExistingUserId: z.string().trim().nullable().optional(),
  role: roleNameSchema,
  fullName: z.string().trim().min(2).max(200),
  username: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().max(255).optional().or(z.literal("")),
  password: z.string().max(200).optional().or(z.literal("")),
  preferredLanguage: supportedLanguageSchema.default("en"),
  userCode: z.string().trim().min(2).max(80).nullable().optional(),
  permissions: z.array(z.string().trim().min(3).max(120)).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  companyId: optionalUuidSchema,
  idType: z.string().trim().max(80).nullable().optional(),
  idValue: z.string().trim().max(120).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  cnicPassportNo: z.string().trim().max(120).nullable().optional(),
  idExpiryDate: z.string().trim().max(50).nullable().optional(),
  kycStatus: z.string().trim().max(50).nullable().optional(),
  residentialAddress: z.string().trim().max(500).nullable().optional(),
  employeeId: optionalUuidSchema,
  personMasterId: optionalUuidSchema,
  firstName: z.string().trim().max(100).nullable().optional(),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().max(100).nullable().optional(),
  photoUrl: z.string().trim().max(10_000_000).nullable().optional(),
  // Mandatory operational domain — decides which data world the user belongs to.
  // "business" = Purchase/Sales/Ledger/Accounting; "shipping" = Clearing Agent / Shipping Line.
  // Omitted = "business", except a Super Admin, which defaults to "both" (Global Super Admin); a Super Admin created with
  // "business" / "shipping" is a Business / Shipping Line Super Admin (deriveEffectiveRole).
  operationalDomain: z.enum(["business", "shipping", "both"]).optional(),
  // Only meaningful for the shipping domain — binds the login to one clearing agent.
  clearingAgentId: optionalUuidSchema,
  // "scoped" (business default), "shipping_only" (clearing/shipping default), "full" (explicit grant).
  ledgerVisibility: z.enum(["scoped", "shipping_only", "full"]).optional(),
  // Simplified mobile working interface (reuses this same user id / login / scope):
  // "standard" = full ERP; "mobile_cash_ledger" = Brother User (cash entry + ledger/
  // roznamcha/journal viewing); "mobile_field" = Munshi / field (assigned forms + jobs).
  mobileProfile: z.enum(["standard", "mobile_cash_ledger", "mobile_field"]).default("standard"),
  ...assignmentAccessFields
}).superRefine((data, ctx) => {
  if (data.mode === "assign_scope") {
    if (!data.assignExistingUserId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "assignExistingUserId is required when mode is assign_scope", path: ["assignExistingUserId"] });
    }
  } else {
    if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Valid email address is required to create a new user login", path: ["email"] });
    }
    if (!data.password || data.password.length < 8) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Password of at least 8 characters is required to create a new user login", path: ["password"] });
    }
  }
});

export const userUpdateSchema = z.object({
  userId: z.string().trim(),
  userCode: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
  fullName: z.string().trim().min(2).max(200).optional(),
  companyId: optionalUuidSchema,
  role: z.string().trim().max(64).optional(),
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  mobileProfile: z.enum(["standard", "mobile_cash_ledger", "mobile_field"]).optional(),
  permissions: z.array(z.string()).optional(),
  email: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().trim().email().optional()),
  phone: z.string().trim().max(50).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  cnicPassportNo: z.string().trim().max(120).nullable().optional(),
  idExpiryDate: z.string().trim().max(50).nullable().optional(),
  kycStatus: z.string().trim().max(50).nullable().optional(),
  residentialAddress: z.string().trim().max(500).nullable().optional(),
  employeeId: optionalUuidSchema,
  personMasterId: optionalUuidSchema,
  firstName: z.string().trim().max(100).nullable().optional(),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().max(100).nullable().optional(),
  photoUrl: z.string().trim().max(10_000_000).nullable().optional(),
  purpose: z.string().trim().max(500).nullable().optional(),
  username: z.string().trim().max(100).nullable().optional(),
  operationalDomain: z.enum(["business", "shipping", "both"]).optional(),
  clearingAgentId: optionalUuidSchema,
  ledgerVisibility: z.enum(["scoped", "shipping_only", "full"]).optional(),
  preferredLanguage: supportedLanguageSchema.optional(),
  ...assignmentAccessFields
});

export const accountCreateSchema = scopeSchema.extend({
  companyId: uuidSchema,
  branchId: optionalUuidSchema,
  parentId: optionalUuidSchema,
  code: z.string().trim().min(2).max(50),
  startDate: z.string().date(),
  endDate: z.string().date()
});

export const financialPeriodUpdateSchema = z.object({
  status: z.enum(["open", "locked", "closed"]),
  reason: z.string().max(1000).optional(),
  approvalRequestId: uuidSchema.optional()
});

export const openingBalanceSchema = z.object({
  ledgerId: uuidSchema,
  financialPeriodId: uuidSchema,
  openingBalance: z.coerce.number().finite(),
  approvalRequestId: uuidSchema.optional()
});

export const ledgerStatementQuerySchema = z.object({
  fromDate: z.string().date(),
  toDate: z.string().date()
});

export const trialBalanceQuerySchema = scopeSchema.extend({
  scope: ledgerScopeSchema,
  asOfDate: z.string().date()
});

export const financialStatementQuerySchema = scopeSchema.extend({
  scope: ledgerScopeSchema,
  fromDate: z.string().date(),
  toDate: z.string().date()
});

export const purchaseOrderStatusSchema = z.enum(["pending", "partial", "completed", "cancelled"]);
export const purchaseOrderPaymentKindSchema = z.enum(["advance", "remaining", "credit", "booking"]);

const currencyCodeSchema = z
  .string()
  .trim()
  .length(3)
  .transform((value) => value.toUpperCase());

export const purchaseOrderCreateSchema = scopeSchema.extend({
  // Optional: callers can provide their chosen scope (Super Admin), otherwise server will infer from session.
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,

  // Country-to-Country Purchase: optional destination scope, distinct from the purchasing
  // scope above. Leave unset for a plain same-country purchase.
  destCountryId: optionalUuidSchema,
  destCountryBranchId: optionalUuidSchema,
  destCityBranchId: optionalUuidSchema,

  supplierCompanyId: optionalUuidSchema,
  purchaseContractNo: z.string().trim().max(120).optional(),

  purchaseOrderNo: z.string().trim().optional(),
  advanceAmount: z.coerce.number().finite().min(0).optional(),
  purchaseCurrency: currencyCodeSchema.optional(),
  paymentCurrency: currencyCodeSchema.optional(),

  currencyCode: currencyCodeSchema.default("USD"),
  paymentCurrencyCode: currencyCodeSchema.default("USD"),
  exchangeRate: z.coerce.number().finite().positive().default(1),
  orderTotal: z.coerce.number().finite().min(0).default(0),

  totalGoodsOriginal: z.coerce.number().finite().min(0).default(0),
  totalGoodsLocal: z.coerce.number().finite().min(0).default(0),
  totalGoodsUsd: z.coerce.number().finite().min(0).default(0),
  
  totalExpensesOriginal: z.coerce.number().finite().min(0).default(0),
  totalExpensesLocal: z.coerce.number().finite().min(0).default(0),
  totalExpensesUsd: z.coerce.number().finite().min(0).default(0),
  
  landedCostOriginal: z.coerce.number().finite().min(0).default(0),
  landedCostLocal: z.coerce.number().finite().min(0).default(0),
  landedCostUsd: z.coerce.number().finite().min(0).default(0),

  items: z.array(z.any()).optional(),
  expenses: z.array(z.any()).optional(),

  // Flexible payload (goods, shipping, notes, etc.) until full PO schema is modeled.
  formData: z.unknown().optional(),
  ledgerPostingStatus: z.string().optional(),
  paymentStatus: z.string().optional(),
  originalLanguage: supportedLanguageSchema.default("en"),
  translations: z.record(z.string(), z.record(supportedLanguageSchema, z.string().trim())).optional()
});

export const purchaseOrderUpdateSchema = purchaseOrderCreateSchema.partial().extend({
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  editReason: z.string().trim().min(1).max(500),
  supplierCompanyId: optionalUuidSchema,
  currencyCode: currencyCodeSchema.optional(),
  exchangeRate: z.coerce.number().finite().positive().optional(),
  orderTotal: z.coerce.number().finite().min(0).optional()
});

export const purchaseOrderPaymentPostSchema = scopeSchema.extend({
  kind: purchaseOrderPaymentKindSchema,
  entryDate: z.string().date(),
  amount: z.coerce.number().finite().positive(),
  purchaseAppliedAmount: z.number().finite().positive().refine(isExactPurchaseAppliedAmount, {
    message: "Use an original bill amount with up to four decimal places."
  }).optional(),
  currencyCode: currencyCodeSchema.default("USD"),
  exchangeRate: z.coerce.number().finite().positive().default(1),
  debitLedgerId: uuidSchema,
  creditLedgerId: uuidSchema,
  debitLedgerCode: z.string().trim().optional(),
  creditLedgerCode: z.string().trim().optional(),
  doubleEntry: z.record(z.string(), z.unknown()).optional(),
  referenceNo: z.string().trim().max(120).optional(),
  narration: z.string().trim().max(1000).optional(),
  typeDetails: z.record(z.string(), z.unknown()).optional(),
  // who / which bank / which file: the details typed in the New Roznamcha Entry window
  entry: paymentEntrySchema.optional(),
  // editing a posted payment: reverse this one and post the corrected one in the same transaction
  replacePaymentId: uuidSchema.optional()
});

export const globalConsolidationQuerySchema = z.object({
  fromDate: z.string().date(),
  toDate: z.string().date()
});

export const reversalSchema = z.object({
  sourceType: z.enum(["ledger_batch", "roznamcha"]),
  sourceId: uuidSchema,
  reason: z.string().trim().min(3).max(1000),
  approvalRequestId: uuidSchema.optional()
});

export const customerContactInputSchema = z.object({
  type: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(200),
  isPrimary: z.coerce.boolean().optional()
});

export const customerRegistrationInputSchema = z.object({
  type: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(200)
});

export const customerCreateSchema = scopeSchema.extend({
  countryId: optionalUuidSchema,
  addressCountryId: uuidSchema.nullable().optional(),
  stateProvinceId: optionalUuidSchema,
  districtId: optionalUuidSchema,
  cityId: optionalUuidSchema,
  areaLocationId: optionalUuidSchema,
  customerName: z.string().trim().min(1).max(300),
  // Structured person identity (person master). customerName stays the display/full name;
  // firstName/lastName are the canonical structured fields synced into it.
  firstName: z.string().trim().max(150).nullable().optional(),
  lastName: z.string().trim().max(150).nullable().optional(),
  fatherName: z.string().trim().max(150).nullable().optional(),
  gender: z.string().trim().max(50).nullable().optional(),
  photoUrl: z.string().trim().nullable().optional(),
  companyName: z.string().trim().max(300).nullable().optional(),
  contactPerson: z.string().trim().max(300).nullable().optional(),
  mobile: z.string().trim().max(100).nullable().optional(),
  whatsapp: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().nullable().optional(),
  address: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  originalLanguage: supportedLanguageSchema.default("en"),
  contacts: z.array(customerContactInputSchema).default([]),
  registrations: z.array(customerRegistrationInputSchema).default([])
});
export const customerUpdateSchema = customerCreateSchema.partial();

const companyContactSchema = z.object({
  id: z.string().trim().max(80).optional(),
  type: z.string().trim().max(80).optional(),
  value: z.string().trim().max(200).optional(),
  isPrimary: z.coerce.boolean().optional()
});

const companyRegistrationSchema = z.object({
  id: z.string().trim().max(80).optional(),
  type: z.string().trim().max(80).optional(),
  value: z.string().trim().max(200).optional()
});

// Repeatable contract details on the company master (migration 20261226) — tracking only.
const companyContractSchema = z.object({
  id: z.string().trim().max(80).optional(),
  type: z.string().trim().max(80).optional(),
  reference: z.string().trim().max(200).optional(),
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
  note: z.string().trim().max(500).optional()
});

export const companyCreateSchema = z.object({
  name: z.string().trim().min(2).max(200),
  legalName: z.string().trim().max(200).nullable().optional(),
  baseCurrency: z
    .string()
    .trim()
    .length(3)
    .transform((value) => value.toUpperCase())
    .default("USD"),
  originalLanguage: supportedLanguageSchema.default("en"),
  ownerName: z.string().trim().max(200).nullable().optional(),
  ownerPersonId: optionalUuidSchema,
  managerPersonId: optionalUuidSchema,
  businessType: z.string().trim().max(300).nullable().optional(),
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  isBranchOperative: z.boolean().default(false),
  addressCountryId: optionalUuidSchema,
  stateProvinceId: optionalUuidSchema,
  districtId: optionalUuidSchema,
  cityId: optionalUuidSchema,
  areaLocationId: optionalUuidSchema,
  countryName: z.string().trim().max(200).nullable().optional(),
  stateName: z.string().trim().max(200).nullable().optional(),
  districtName: z.string().trim().max(200).nullable().optional(),
  cityName: z.string().trim().max(200).nullable().optional(),
  areaName: z.string().trim().max(200).nullable().optional(),
  zipCode: z.string().trim().max(40).nullable().optional(),
  address: z.string().trim().max(1000).nullable().optional(),
  contacts: z.array(companyContactSchema).default([]),
  registrations: z.array(companyRegistrationSchema).default([]),
  contracts: z.array(companyContractSchema).default([]),
  ownerIds: z.array(companyRegistrationSchema).default([]),
  // Legal profile (migration 20261212) — all optional so existing callers keep working.
  companyType: z.enum(["customer", "internal"]).nullable().optional(),
  tradeName: z.string().trim().max(240).nullable().optional(),
  legalStructure: z.string().trim().max(60).nullable().optional(),
  natureOfBusiness: z.string().trim().max(300).nullable().optional(),
  registrationType: z.string().trim().max(60).nullable().optional(),
  registrationNumber: z.string().trim().max(80).nullable().optional(),
  taxNumber: z.string().trim().max(40).nullable().optional(),
  incorporationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal("")),
  licenseExpiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal("")),
  companyStatus: z.enum(["active", "expired", "suspended", "closed"]).nullable().optional(),
  // Internal / Branch company: the branches operating under this legal entity.
  linkedCountryBranchIds: z.array(uuidSchema).max(50).optional(),
  linkedCityBranchIds: z.array(uuidSchema).max(200).optional(),
  // The user saw the duplicate warning and chose to continue (never silent).
  acknowledgeDuplicates: z.boolean().optional()
});

export const companyUpdateSchema = companyCreateSchema.partial();

export const goodsCreateSchema = z.object({
  chsCode: z.string().trim().max(100).nullable().optional(),
  goodsName: z.string().trim().min(2).max(200),
  originCountryId: uuidSchema.nullable().optional(),
  originalLanguage: supportedLanguageSchema.default("en"),
  minStockLevel: z.coerce.number().min(0).max(9_999_999_999).nullable().optional(),
  reorderLevel: z.coerce.number().min(0).max(9_999_999_999).nullable().optional(),
  barcode: z.string().trim().max(64).nullable().optional(),
  barcodeType: z.enum(["CODE128", "EAN13", "UPC", "QR"]).optional(),
  initialVariation: z.object({
    size: z.string().trim().min(1).max(100),
    brand: z.string().trim().min(1).max(100),
    // Kept (not stripped): the Goods Management form sends these for the first variation.
    variety: z.string().trim().max(150).nullable().optional(),
    extraDetails: z.string().trim().max(2000).nullable().optional()
  }).optional().nullable()
});

export const goodsUpdateSchema = goodsCreateSchema.partial().extend({
  isActive: z.boolean().optional()
});

export const goodsVariationCreateSchema = z.object({
  size: z.string().trim().min(1).max(100),
  brand: z.string().trim().min(1).max(100),
  variety: z.string().trim().max(150).optional().nullable(),
  extraDetails: z.string().trim().max(2000).optional().nullable()
});

export const goodsVariationUpdateSchema = goodsVariationCreateSchema.partial().extend({
  isActive: z.boolean().optional()
});

export const chsProductCreateSchema = scopeSchema.extend({
  chsCode: z.string().trim().min(1).max(120),
  goodsName: z.string().trim().min(2).max(240),
  origin: z.string().trim().max(160).nullable().optional(),
  branch: z.string().trim().max(200).nullable().optional(),
  status: z.enum(["active", "inactive"]).default("active")
});

export const chsProductUpdateSchema = chsProductCreateSchema.partial();

export const productTranslationInputSchema = z.object({
  languageCode: supportedLanguageSchema,
  productName: z.string().trim().min(1).max(240),
  productDescription: z.string().trim().max(2000).nullable().optional(),
  productCategory: z.string().trim().max(160).nullable().optional(),
  productBrand: z.string().trim().max(160).nullable().optional(),
  productSpecifications: z.string().trim().max(4000).nullable().optional()
});

export const productCreateSchema = scopeSchema.extend({
  countryId: uuidSchema,
  stateProvinceId: optionalUuidSchema,
  districtId: optionalUuidSchema,
  cityId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  categoryId: optionalUuidSchema,
  brandId: optionalUuidSchema,
  unitId: optionalUuidSchema,
  productCode: z.string().trim().min(2).max(100),
  sku: z.string().trim().max(120).nullable().optional(),
  productName: z.string().trim().min(2).max(240),
  productDescription: z.string().trim().max(2000).nullable().optional(),
  productSpecifications: z.record(z.string(), z.unknown()).default({}),
  hsCode: z.string().trim().max(40).nullable().optional(),
  size: z.string().trim().max(120).nullable().optional(),
  originCountryId: optionalUuidSchema,
  imageUrl: z.string().trim().url().nullable().optional(),
  minStockLevel: z.coerce.number().min(0).max(9_999_999_999).nullable().optional(),
  reorderLevel: z.coerce.number().min(0).max(9_999_999_999).nullable().optional(),
  barcode: z.string().trim().max(64).nullable().optional(),
  barcodeType: z.enum(["CODE128", "EAN13", "UPC", "QR"]).optional(),
  originalLanguage: supportedLanguageSchema.default("en"),
  translations: z.array(productTranslationInputSchema).default([])
});

export const productUpdateSchema = productCreateSchema.partial().extend({
  countryId: uuidSchema.optional()
});

export const shipmentStatusSchema = z.enum(["draft", "booked", "in_transit", "arrived", "cleared", "delivered", "cancelled"]);

export const shippingBlRecordCreateSchema = scopeSchema.extend({
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  purchaseOrderId: optionalUuidSchema,
  salesOrderId: optionalUuidSchema,
  loadingRecordId: optionalUuidSchema,
  roznamchaEntryId: optionalUuidSchema,
  ledgerId: optionalUuidSchema,
  // Clearing agent (shipping line) this BL belongs to — stamped so shipping-only logins can be
  // scoped to their own agent's records.
  clearingAgentId: optionalUuidSchema,
  // Shipping Line Master this BL belongs to (Person Master Phase 2) — shippingLineName
  // stays as the display/snapshot field, this is the real FK.
  shippingLineId: optionalUuidSchema,
  // a draft may be saved before its carrier is known (checked below)
  shippingLineName: z.string().trim().max(200).default(""),
  blNumber: z.string().trim().min(2).max(120),
  /** nobody wrote a number: the server gives the next serial of the branch */
  autoNumber: z.boolean().optional(),
  // one BL may name ten containers and more
  containerNumber: z.string().trim().max(600).nullable().optional(),
  vesselName: z.string().trim().max(200).nullable().optional(),
  voyageNumber: z.string().trim().max(120).nullable().optional(),
  loadingPort: z.string().trim().max(200).nullable().optional(),
  dischargePort: z.string().trim().max(200).nullable().optional(),
  eta: z.string().date().nullable().optional(),
  etd: z.string().date().nullable().optional(),
  shipmentStatus: shipmentStatusSchema.default("draft"),
  accountNumber: z.string().trim().max(120).nullable().optional(),
  debit: z.coerce.number().finite().min(0).default(0),
  credit: z.coerce.number().finite().min(0).default(0),
  currencyCode: currencyCodeSchema.default("USD"),
  // Bill of Lading party names — required by the entry wizard's own client-side gate,
  // validated again here since they carry real customs/shipment meaning.
  importer: z.string().trim().min(1).max(200),
  exporter: z.string().trim().min(1).max(200),
  notifyParty: z.string().trim().max(200).nullable().optional(),
  remarks: z.string().trim().max(2000).nullable().optional(),
  // Everything the multi-step wizard collects that has no dedicated column yet (goods,
  // booking/route, container-loading details) — stored as-is in report_payload rather
  // than adding new columns for a still-evolving form shape.
  reportPayload: z.record(z.any()).optional(),
  // way of the entry (BL / Truck / Air / Train Entry) and the customer order it was filled from
  transportMode: z.enum(["sea", "road", "air", "rail"]).optional(),
  orderId: optionalUuidSchema,
}).refine((data) => data.shipmentStatus === "draft" || data.shippingLineName.length >= 2, { message: "Write the carrier before the entry leaves the draft.", path: ["shippingLineName"] }).refine(
  (data) => {
    if (data.eta && data.etd) {
      return new Date(data.eta).getTime() >= new Date(data.etd).getTime();
    }
    return true;
  },
  {
    message: "ETA (Arrival Date) must be on or after ETD (Departure Date)",
    path: ["eta"]
  }
);

export const shippingBlRecordUpdateSchema = scopeSchema.extend({
  countryId: optionalUuidSchema,
  countryBranchId: optionalUuidSchema,
  cityBranchId: optionalUuidSchema,
  purchaseOrderId: optionalUuidSchema,
  salesOrderId: optionalUuidSchema,
  loadingRecordId: optionalUuidSchema,
  roznamchaEntryId: optionalUuidSchema,
  ledgerId: optionalUuidSchema,
  clearingAgentId: optionalUuidSchema,
  shippingLineId: optionalUuidSchema,
  shippingLineName: z.string().trim().max(200).optional(),
  blNumber: z.string().trim().min(2).max(120).optional(),
  containerNumber: z.string().trim().max(600).nullable().optional(),
  vesselName: z.string().trim().max(200).nullable().optional(),
  voyageNumber: z.string().trim().max(120).nullable().optional(),
  loadingPort: z.string().trim().max(200).nullable().optional(),
  dischargePort: z.string().trim().max(200).nullable().optional(),
  eta: z.string().date().nullable().optional(),
  etd: z.string().date().nullable().optional(),
  shipmentStatus: shipmentStatusSchema.optional(),
  accountNumber: z.string().trim().max(120).nullable().optional(),
  debit: z.coerce.number().finite().min(0).optional(),
  credit: z.coerce.number().finite().min(0).optional(),
  currencyCode: currencyCodeSchema.optional(),
  importer: z.string().trim().max(200).optional(),
  exporter: z.string().trim().max(200).optional(),
  notifyParty: z.string().trim().max(200).nullable().optional(),
  remarks: z.string().trim().nullable().optional(),
  reportPayload: z.record(z.any()).optional(),
  // way of the entry (BL / Truck / Air / Train Entry) and the customer order it was filled from
  transportMode: z.enum(["sea", "road", "air", "rail"]).optional(),
  orderId: optionalUuidSchema,
}).partial().refine(
  (data) => {
    if (data.eta && data.etd) {
      return new Date(data.eta).getTime() >= new Date(data.etd).getTime();
    }
    return true;
  },
  {
    message: "ETA (Arrival Date) must be on or after ETD (Departure Date)",
    path: ["eta"]
  }
);

// %%% Bank Master %%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
export const bankCreateSchema = z.object({
  bankType: z.string().trim().min(1).max(80),
  accountType: z.string().trim().min(1).max(80),
  bankName: z.string().trim().min(2).max(200),
  branchName: z.string().trim().min(2).max(200),
  branchCode: z.string().trim().min(1).max(80),
  branchCodeType: z.string().trim().min(1).max(80),
  shortName: z.string().trim().min(1).max(20),
  accountTitle: z.string().trim().min(2).max(200),
  accountNumber: z.string().trim().min(2).max(120),
  ibanNumber: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(34).nullable().optional()),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  accountStatus: z.enum(["Active", "Inactive", "Frozen", "Closed"]).default("Active"),
  countryId: optionalUuidSchema,
  stateProvinceId: optionalUuidSchema,
  districtId: optionalUuidSchema,
  cityId: optionalUuidSchema,
  fullAddress: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(500).nullable().optional()),
  phone: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(50).nullable().optional()),
  email: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().email().nullable().optional()),
  swiftBic: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(20).nullable().optional()),
  website: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(255).nullable().optional()),
  remarks: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(2000).nullable().optional())
});

export const bankUpdateSchema = bankCreateSchema.partial();

// %%% Missing Schemas %%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%

export const accountUpdateSchema = scopeSchema.partial().extend({
  branchId: optionalUuidSchema,
  parentId: optionalUuidSchema,
  code: z.string().trim().min(2).max(50).optional(),
  name: z.string().trim().min(2).max(200).optional(),
  kind: accountKindSchema.optional(),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).optional(),
  status: z.string().trim().max(80).optional(),
  isControlAccount: z.coerce.boolean().optional(),
  approvalRequestId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  companyId: optionalUuidSchema,
  bankId: optionalUuidSchema,
  warehouseId: optionalUuidSchema,
  warehouseIds: z.array(z.string()).default([]),
  requirements: z.object({
    companyRequired: z.boolean().default(false),
    bankRequired: z.boolean().default(false),
    warehouseRequired: z.boolean().default(false)
  }).optional(),
  contacts: z.array(z.object({ type: z.string(), value: z.string() })).optional()
});

export const enterpriseAccountCreateSchema = scopeSchema.extend({
  scope: ledgerScopeSchema,
  operationalDomain: z.enum(["business", "shipping", "both"]).default("business"),
  category: z.string().trim().max(120).optional().nullable(),
  categoryId: optionalUuidSchema,
  parentId: optionalUuidSchema,
  code: z.string().trim().min(2).max(120),
  manualReferenceNumber: z.string().trim().max(120).optional().nullable(),
  name: z.string().trim().min(2).max(200),
  kind: accountKindSchema,
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  openingBalance: z.coerce.number().finite().default(0),
  isControlAccount: z.coerce.boolean().default(false),
  customerId: optionalUuidSchema,
  companyId: optionalUuidSchema,
  companyIds: z.array(z.string()).optional().default([]),
  linkedCompanies: z.array(z.any()).optional().default([]),
  bankId: optionalUuidSchema,
  bankIds: z.array(z.string()).optional().default([]),
  linkedBanks: z.array(z.any()).optional().default([]),
  warehouseId: optionalUuidSchema,
  warehouseIds: z.array(z.string()).default([]),
  requirements: z.object({
    companyRequired: z.boolean().default(false),
    bankRequired: z.boolean().default(false),
    warehouseRequired: z.boolean().default(false)
  }).optional(),
  shippingLineId: optionalUuidSchema,
  status: z.string().trim().max(80).optional(),
  /** true = the account waits in red until an authorised login accepts it, whoever prepares it */
  submitForApproval: z.boolean().optional(),
  contacts: z.array(z.object({ type: z.string(), value: z.string() })).default([]),
  linkedCountries: z.array(z.string()).default([]),
  addressCountryId: optionalUuidSchema,
  addressStateId: optionalUuidSchema,
  addressCityId: optionalUuidSchema,
  addressPostalCode: z.string().trim().max(50).optional().nullable(),
  fullAddress: z.string().trim().max(1000).optional().nullable(),
  accountAddress: z.record(z.any()).optional().nullable()
});

export const enterpriseLedgerCreateSchema = scopeSchema.extend({
  scope: ledgerScopeSchema,
  enterpriseAccountId: optionalUuidSchema,
  parentLedgerId: optionalUuidSchema,
  code: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(200),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  openingBalance: z.coerce.number().finite().default(0),
  normalBalance: normalBalanceSchema
});

export const financialPeriodCreateSchema = scopeSchema.extend({
  scope: ledgerScopeSchema,
  periodName: z.string().trim().min(2).max(120),
  startDate: z.string().date(),
  endDate: z.string().date()
});

// %%% Port Masters %%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%
export const portCreateSchema = z.object({
  portName: z.string().trim().min(2).max(200),
  countryId: optionalUuidSchema,
  portCode: z.preprocess((val) => (val === "" || val === undefined ? null : val), z.string().trim().max(80).nullable().optional()),
  transportType: z.enum(["sea", "road", "air"]).default("sea"),
  isActive: z.boolean().default(true)
});

export const portUpdateSchema = portCreateSchema.partial();



