import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";

export const accountTranslations: Record<string, Record<SupportedLanguage, string>> = {
  newAccountReport: {
    en: "New Account Report",
    ur: "نیا اکاؤنٹ رپورٹ",
    ar: "تقرير الحساب الجديد",
    fa: "گزارش حساب جدید",
    ps: "د نوي حساب راپور"
  },
  draft: {
    en: "Draft",
    ur: "ڈرافٹ",
    ar: "مسودة",
    fa: "پیش‌نویس",
    ps: "مسوده"
  },
  headerSubtitle: {
    en: "Create complete account with all details and live report",
    ur: "مکمل اکاؤنٹ تمام تفصیلات اور لائیو رپورٹ کے ساتھ بنائیں",
    ar: "إنشاء حساب كامل مع كافة التفاصيل والتقرير المباشر",
    fa: "ایجاد حساب کامل با تمام جزئیات و گزارش زنده",
    ps: "د ټولو توضیحاتو او ژوندي راپور سره بشپړ حساب رامینځته کړئ"
  },
  liveReport: {
    en: "Live Report",
    ur: "لائیو رپورٹ",
    ar: "التقرير المباشر",
    fa: "گزارش زنده",
    ps: "ژوندی راپور"
  },
  accountSummary: {
    en: "Account Summary",
    ur: "اکاؤنٹ کا خلاصہ",
    ar: "ملخص الحساب",
    fa: "خلاصه حساب",
    ps: "د حساب لنډیز"
  },
  step1Label: {
    en: "Account Information",
    ur: "اکاؤنٹ کی معلومات",
    ar: "معلومات الحساب",
    fa: "اطلاعات حساب",
    ps: "د حساب معلومات"
  },
  step2Label: {
    en: "Customer Details",
    ur: "کسٹمر کی تفصیلات",
    ar: "تفاصيل العميل",
    fa: "جزئیات مشتری",
    ps: "د پیرودونکي توضیحات"
  },
  step3Label: {
    en: "Company Details",
    ur: "کمپنی کی تفصیلات",
    ar: "تفاصيل الشركة",
    fa: "جزئیات شرکت",
    ps: "د شرکت توضیحات"
  },
  step4Label: {
    en: "Bank Details",
    ur: "بینک کی تفصیلات",
    ar: "تفاصيل البنك",
    fa: "جزئیات بانک",
    ps: "د بانک توضیحات"
  },
  step5Label: {
    en: "Warehouse Details",
    ur: "گودام کی تفصیلات",
    ar: "تفاصيل المستودع",
    fa: "جزئیات انبار",
    ps: "د ګودام توضیحات"
  },
  step6Label: {
    en: "Review & Save",
    ur: "جائزہ اور محفوظ کریں",
    ar: "المراجعة والحفظ",
    fa: "بررسی و ذخیره",
    ps: "بیا کتنه او خوندي کول"
  },
  country: {
    en: "Country",
    ur: "ملک",
    ar: "البلد",
    fa: "کشور",
    ps: "هیواد"
  },
  branchType: {
    en: "Branch Type",
    ur: "برانچ کی قسم",
    ar: "نوع الفرع",
    fa: "نوع شعبه",
    ps: "د څانګې ډول"
  },
  cityBranch: {
    en: "City Branch",
    ur: "سٹی برانچ",
    ar: "فرع المدينة",
    fa: "شعبه شهری",
    ps: "ښاري څانګه"
  },
  selectBranch: {
    en: "Select Branch",
    ur: "برانچ منتخب کریں",
    ar: "اختر الفرع",
    fa: "انتخاب شعبه",
    ps: "څانګه وټاکئ"
  },
  accountTitle: {
    en: "Account Title",
    ur: "اکاؤنٹ کا عنوان",
    ar: "عنوان الحساب",
    fa: "عنوان حساب",
    ps: "د حساب سرلیک"
  },
  selectAccountTitle: {
    en: "Select Account Title",
    ur: "اکاؤنٹ کا عنوان منتخب کریں",
    ar: "اختر عنوان الحساب",
    fa: "انتخاب عنوان حساب",
    ps: "د حساب سرلیک وټاکئ"
  },
  customerAccount: {
    en: "Customer Account",
    ur: "کسٹمر اکاؤنٹ",
    ar: "حساب العميل",
    fa: "حساب مشتری",
    ps: "د پیرودونکي حساب"
  },
  bankAccount: {
    en: "Bank Account",
    ur: "بینک اکاؤنٹ",
    ar: "حساب بنكي",
    fa: "حساب بانکی",
    ps: "د بانک حساب"
  },
  personal: {
    en: "Personal",
    ur: "ذاتی",
    ar: "شخصي",
    fa: "شخصی",
    ps: "شخصي"
  },
  company: {
    en: "Company",
    ur: "کمپنی",
    ar: "شركة",
    fa: "شرکت",
    ps: "شرکت"
  },
  employee: {
    en: "Employee",
    ur: "ملازم",
    ar: "موظف",
    fa: "کارمند",
    ps: "کارکوونکی"
  },
  expensesAccount: {
    en: "Expenses Account",
    ur: "اخراجات کا اکاؤنٹ",
    ar: "حساب المصروفات",
    fa: "حساب هزینه‌ها",
    ps: "د لګښتونو حساب"
  },
  officeExpenses: {
    en: "Office Expenses",
    ur: "دفتر کے اخراجات",
    ar: "مصروفات المكتب",
    fa: "هزینه‌های دفتر",
    ps: "د دفتر لګښتونه"
  },
  operationalExpenses: {
    en: "Operational Expenses",
    ur: "آپریشنل اخراجات",
    ar: "المصروفات التشغيلية",
    fa: "هزینه‌های عملیاتی",
    ps: "عملیاتي لګښتونه"
  },
  utilityBills: {
    en: "Utility & Bills",
    ur: "یوٹیلیٹی اور بلز",
    ar: "المرافق والفواتير",
    fa: "قبوض و خدمات شهری",
    ps: "د اوبو او برېښنا لګښتونه"
  },
  rentLease: {
    en: "Rent & Lease",
    ur: "کرایہ اور لیز",
    ar: "الإيجار وعقود الإيجار",
    fa: "اجاره و کرایه",
    ps: "کرایه او اجاره"
  },
  salariesWages: {
    en: "Salaries & Wages",
    ur: "تنخواہیں اور اجرت",
    ar: "الرواتب والأجور",
    fa: "حقوق و دستمزد",
    ps: "معاشونه او مزدوري"
  },
  travelTransport: {
    en: "Travel & Transport",
    ur: "سفر اور ٹرانسپورٹ",
    ar: "السفر والمواصلات",
    fa: "سفر و ترابری",
    ps: "سفر او ترانسپورت"
  },
  marketingAdvertising: {
    en: "Marketing & Advertising",
    ur: "مارکیٹنگ اور اشتہارات",
    ar: "التسويق والإعلان",
    fa: "بازاریابی و تبلیغات",
    ps: "بازارموندنه او اعلانونه"
  },
  legalProfessional: {
    en: "Legal & Professional",
    ur: "قانونی اور پیشہ ورانہ",
    ar: "الخدمات القانونية والمهنية",
    fa: "حقوقی و حرفه‌ای",
    ps: "حقوقي او مسلکي"
  },
  maintenanceRepairs: {
    en: "Maintenance & Repairs",
    ur: "دیکھ بھال اور مرمت",
    ar: "الصيانة والإصلاحات",
    fa: "نگهداری و تعمیرات",
    ps: "ساتنه او ترمیم"
  },
  miscellaneousExpenses: {
    en: "Miscellaneous Expenses",
    ur: "متفرق اخراجات",
    ar: "مصروفات متنوعة",
    fa: "هزینه‌های متفرقه",
    ps: "متفرقه لګښتونه"
  },
  subType: {
    en: "Sub Type",
    ur: "ذیلی قسم",
    ar: "النوع الفرعي",
    fa: "نوع فرعی",
    ps: "فرعي ډول"
  },
  category: {
    en: "Category",
    ur: "زمرہ",
    ar: "الفئة",
    fa: "دسته‌بندی",
    ps: "کټګوري"
  },
  accountCodeAuto: {
    en: "Account Code (Auto)",
    ur: "اکاؤنٹ کوڈ (خودکار)",
    ar: "رمز الحساب (تلقائي)",
    fa: "کد حساب (خودکار)",
    ps: "د حساب کوډ (اتومات)"
  },
  globalAccountNumber: {
    en: "Global ERP Account Number",
    ur: "گلوبل ERP اکاؤنٹ نمبر",
    ar: "رقم حساب ERP العام",
    fa: "شماره حساب سراسری ERP",
    ps: "د ERP عمومي حساب شمېره"
  },
  localAccountCodeAuto: {
    en: "Local Account Code (Auto)",
    ur: "لوکل اکاؤنٹ کوڈ (خودکار)",
    ar: "رمز الحساب المحلي (تلقائي)",
    fa: "کد حساب محلی (خودکار)",
    ps: "ځایی حساب کوډ (اتومات)"
  },
  autoGeneratedFromSystem: {
    en: "Auto-generated from system",
    ur: "سسٹم سے خودکار تیار کردہ",
    ar: "تلقائي من النظام",
    fa: "تولید خودکار از سیستم",
    ps: "له سیسټم څخه اتومات جوړ شوی"
  },
  accountAddress: {
    en: "Account Address",
    ur: "اکاؤنٹ کا پتہ",
    ar: "عنوان الحساب",
    fa: "آدرس حساب",
    ps: "د حساب پته"
  },
  linkedToLocationMaster: {
    en: "Linked to ERP Location Master",
    ur: "ERP لوکیشن ماسٹر سے منسلک",
    ar: "مرتبط بسجل المواقع في النظام",
    fa: "متصل به اطلاعات پایه موقعیت ERP",
    ps: "د ERP موقعیت ماسټر سره وصل"
  },
  stateProvince: {
    en: "State / Province",
    ur: "صوبہ / ریاست",
    ar: "الولاية / المقاطعة",
    fa: "استان / ایالت",
    ps: "ولایت / صوبه"
  },
  city: {
    en: "City",
    ur: "شہر",
    ar: "المدينة",
    fa: "شهر",
    ps: "ښار"
  },
  zipPostalCode: {
    en: "ZIP / Postal Code",
    ur: "پوسٹل / زپ کوڈ",
    ar: "الرمز البريدي",
    fa: "کد پستی",
    ps: "پوسټل کوډ"
  },
  postalCodePlaceholder: {
    en: "e.g. 12345 / DXB-PO",
    ur: "مثلاً 12345 / DXB-PO",
    ar: "مثال 12345 / DXB-PO",
    fa: "مثال 12345 / DXB-PO",
    ps: "مثال 12345 / DXB-PO"
  },
  fullFinalAddress: {
    en: "Full / Final Address",
    ur: "مکمل حتمی پتہ",
    ar: "العنوان الكامل / النهائي",
    fa: "آدرس کامل / نهایی",
    ps: "بشپړ / وروستی پته"
  },
  fullAddressPlaceholder: {
    en: "Street name, building / office, landmark, area...",
    ur: "گلی کا نام، عمارت / دفتر، معروف مقام، علاقہ...",
    ar: "اسم الشارع، المبنى / المكتب، علامة مميزة، المنطقة...",
    fa: "نام خیابان، ساختمان / دفتر، نشانه، منطقه...",
    ps: "د سړک نوم، ودانۍ / دفتر، نښه، ساحه..."
  },
  operationalBranchFromMaster: {
    en: "Operational Branch (From Branch Master)",
    ur: "آپریشنل برانچ (برانچ ماسٹر سے)",
    ar: "الفرع التشغيلي (من سجل الفروع)",
    fa: "شعبه عملیاتی (از سیستم شعب)",
    ps: "عملیاتي څانګه (د څانګې ماسټر څخه)"
  },
  automaticFromBranchMaster: {
    en: "Automatic from Branch Master",
    ur: "برانچ ماسٹر سے خودکار",
    ar: "تلقائي من سجل الفروع",
    fa: "خودکار از سیستم شعب",
    ps: "د څانګې ماسټر څخه اتومات"
  },
  branchAddress: {
    en: "Branch Address",
    ur: "برانچ کا پتہ",
    ar: "عنوان الفرع",
    fa: "آدرس شعبه",
    ps: "د څانګې پته"
  },
  accountName: {
    en: "Account Name",
    ur: "اکاؤنٹ کا نام",
    ar: "اسم الحساب",
    fa: "نام حساب",
    ps: "د حساب نوم"
  },
  accountCode: {
    en: "Account Code",
    ur: "اکاؤنٹ کوڈ",
    ar: "رمز الحساب",
    fa: "کد حساب",
    ps: "د حساب کوډ"
  },
  accountType: {
    en: "Account Type",
    ur: "اکاؤنٹ کی قسم",
    ar: "نوع الحساب",
    fa: "نوع حساب",
    ps: "د حساب ډول"
  },
  customerName: {
    en: "Customer Name",
    ur: "کسٹمر کا نام",
    ar: "اسم العميل",
    fa: "نام مشتری",
    ps: "د پیرودونکي نوم"
  },
  companyName: {
    en: "Company Name",
    ur: "کمپنی کا نام",
    ar: "اسم الشركة",
    fa: "نام شرکت",
    ps: "د شرکت نوم"
  },
  bankName: {
    en: "Bank Name",
    ur: "بینک کا نام",
    ar: "اسم البنك",
    fa: "نام بانک",
    ps: "د بانک نوم"
  },
  branchName: {
    en: "Branch Name",
    ur: "برانچ کا نام",
    ar: "اسم الفرع",
    fa: "نام شعبه",
    ps: "د څانګې نوم"
  },
  branchCode: {
    en: "Branch Code",
    ur: "برانچ کوڈ",
    ar: "رمز الفرع",
    fa: "کد شعبه",
    ps: "د څانګې کوډ"
  },
  currency: {
    en: "Currency",
    ur: "کرنسی",
    ar: "العملة",
    fa: "ارز",
    ps: "پیسه"
  },
  createdBy: {
    en: "Created By",
    ur: "تخلیق کردہ از",
    ar: "أُنشئ بواسطة",
    fa: "ایجاد شده توسط",
    ps: "جوړ شوی د"
  },
  status: {
    en: "Status",
    ur: "حیثیت",
    ar: "الحالة",
    fa: "وضعیت",
    ps: "حالت"
  },
  actions: {
    en: "Actions",
    ur: "اقدامات",
    ar: "الإجراءات",
    fa: "اقدامات",
    ps: "کړنې"
  },
  branch: {
    en: "Branch",
    ur: "برانچ",
    ar: "الفرع",
    fa: "شعبه",
    ps: "څانګه"
  },
  phone: {
    en: "Phone",
    ur: "فون",
    ar: "الهاتف",
    fa: "تلفن",
    ps: "تلیفون"
  },
  address: {
    en: "Address",
    ur: "پتہ",
    ar: "العنوان",
    fa: "آدرس",
    ps: "پته"
  },
  registrationNo: {
    en: "Registration No.",
    ur: "رجسٹریشن نمبر",
    ar: "رقم التسجيل",
    fa: "شماره ثبت",
    ps: "د راجستر شمېره"
  },
  bankBranch: {
    en: "Bank Branch",
    ur: "بینک برانچ",
    ar: "فرع البنك",
    fa: "شعبه بانک",
    ps: "د بانک څانګه"
  },
  personalInformation: {
    en: "Personal Information",
    ur: "ذاتی معلومات",
    ar: "المعلومات الشخصية",
    fa: "اطلاعات شخصی",
    ps: "شخصي معلومات"
  },
  locationInformation: {
    en: "Location Information",
    ur: "مقام کی معلومات",
    ar: "معلومات الموقع",
    fa: "اطلاعات مکان",
    ps: "د ځای معلومات"
  },
  contactInformation: {
    en: "Contact Information",
    ur: "رابطے کی معلومات",
    ar: "معلومات الاتصال",
    fa: "اطلاعات تماس",
    ps: "د اړیکو معلومات"
  },
  documentInformation: {
    en: "Document Information",
    ur: "دستاویزی معلومات",
    ar: "معلومات المستند",
    fa: "اطلاعات سند",
    ps: "د سند معلومات"
  },
  exportPdf: {
    en: "Export PDF",
    ur: "PDF ایکسپورٹ کریں",
    ar: "تصدير PDF",
    fa: "خروجی PDF",
    ps: "PDF صادرول"
  },
  date: {
    en: "Date",
    ur: "تاریخ",
    ar: "التاريخ",
    fa: "تاریخ",
    ps: "نېټه"
  },
  preparedBy: {
    en: "Prepared By",
    ur: "تیار کنندہ",
    ar: "أُعِدّ بواسطة",
    fa: "تهیه‌کننده",
    ps: "چمتو کوونکی"
  },
  authorizedBy: {
    en: "Authorized By",
    ur: "منظور کنندہ",
    ar: "المخول بالتوقيع",
    fa: "تأییدکننده",
    ps: "اجازه ورکوونکی"
  },
  loadingAccountDetails: {
    en: "Loading account details...",
    ur: "اکاؤنٹ کی تفصیلات لوڈ ہو رہی ہیں...",
    ar: "جارٍ تحميل تفاصيل الحساب...",
    fa: "در حال بارگذاری جزئیات حساب...",
    ps: "د حساب توضیحات بارېږي..."
  },
  whoDoesThisBelongTo: {
    en: "Who does this belong to?",
    ur: "یہ کس سے تعلق رکھتا ہے؟",
    ar: "لمن ينتمي هذا؟",
    fa: "این متعلق به کیست؟",
    ps: "دا د چا پورې اړه لري؟"
  },
  generatedOnSave: {
    en: "Generated on save",
    ur: "محفوظ کرنے پر تیار ہوگا",
    ar: "سيتم إنشاؤه عند الحفظ",
    fa: "هنگام ذخیره تولید می‌شود",
    ps: "د خوندي کولو پر مهال جوړېږي"
  },
  linked: {
    en: "Linked",
    ur: "منسلک",
    ar: "مرتبط",
    fa: "متصل",
    ps: "نښلول شوی"
  },
  disconnect: {
    en: "Disconnect",
    ur: "منقطع کریں",
    ar: "فصل الارتباط",
    fa: "قطع ارتباط",
    ps: "اړیکه پرې کول"
  },
  cancel: {
    en: "Cancel",
    ur: "منسوخ کریں",
    ar: "إلغاء",
    fa: "لغو",
    ps: "لغوه کول"
  },
  manualReference: {
    en: "Manual Reference Number",
    ur: "دستی حوالہ نمبر",
    ar: "رقم المرجع اليدوي",
    fa: "شماره مرجع دستی",
    ps: "د لاسي حوالې شمیره"
  },
  saveNext: {
    en: "Save & Next",
    ur: "محفوظ کریں اور آگے بڑھیں",
    ar: "حفظ والتالي",
    fa: "ذخیره و بعدی",
    ps: "خوندي کول او بل"
  },
  back: {
    en: "Back",
    ur: "واپس",
    ar: "رجوع",
    fa: "بازگشت",
    ps: "بیرته"
  },
  skipNext: {
    en: "Skip & Next",
    ur: "چھوڑیں اور آگے بڑھیں",
    ar: "تخطي والتالي",
    fa: "رد شدن و بعدی",
    ps: "پریښودل او بل"
  },
  next: {
    en: "Next",
    ur: "اگلا",
    ar: "التالي",
    fa: "بعدی",
    ps: "بل"
  },
  createSaveAccount: {
    en: "Create & Save Account",
    ur: "اکاؤنٹ بنائیں اور محفوظ کریں",
    ar: "إنشاء وحفظ الحساب",
    fa: "ایجاد و ذخیره حساب",
    ps: "حساب جوړ او خوندي کړئ"
  },
  saving: {
    en: "Saving...",
    ur: "محفوظ ہو رہا ہے...",
    ar: "جاري الحفظ...",
    fa: "در حال ذخیره...",
    ps: "خوندې کیږي..."
  },
  refresh: {
    en: "Refresh",
    ur: "تازہ کریں",
    ar: "تحديث",
    fa: "بروزرسانی",
    ps: "تازه کول"
  },
  selectEntry: {
    en: "Select Entry",
    ur: "اندراج منتخب کریں",
    ar: "اختر الإدخال",
    fa: "انتخاب ورودی",
    ps: "ننوتنه وټاکئ"
  },
  currentDraftAccount: {
    en: "Current Draft Account",
    ur: "موجودہ ڈرافٹ اکاؤنٹ",
    ar: "حساب المسودة الحالي",
    fa: "حساب پیش‌نویس فعلی",
    ps: "اوسنی مسوده حساب"
  },
  setupProgress: {
    en: "Setup Progress",
    ur: "سیٹ اپ کی پیشرفت",
    ar: "تقدم الإعداد",
    fa: "پیشرفت راه‌اندازی",
    ps: "د تنظیم پرمختګ"
  },
  inProgress: {
    en: "In Progress",
    ur: "جاری ہے",
    ar: "قيد التنفيذ",
    fa: "در حال اجرا",
    ps: "په جریان کې"
  },
  completed: {
    en: "Completed",
    ur: "مکمل ہو گیا",
    ar: "مكتمل",
    fa: "تکمیل شده",
    ps: "بشپړ شوی"
  },
  notStarted: {
    en: "Not Started",
    ur: "شروع نہیں ہوا",
    ar: "لم يبدأ",
    fa: "شروع نشده",
    ps: "نه دی پیل شوی"
  },
  warehouseDisabledTitle: {
    en: "Form Disabled (Set to Zero)",
    ur: "فارم غیر فعال ہے (زیرو پر سیٹ ہے)",
    ar: "النموذج معطل (معدل للصفر)",
    fa: "فرم غیرفعال (تنظیم روی صفر)",
    ps: "فارم غیر فعال دی (صفر ته تنظیم شوی)"
  },
  warehouseDisabledText: {
    en: "Warehouse setup handles inventory locations. Currently, this configuration is disabled (set to zero). No forms or inputs are required. You can click Next to review and save the account.",
    ur: "گودام سیٹ اپ انوینٹری مقامات کو سنبھالتا ہے۔ فی الحال، یہ ترتیب غیر فعال ہے (زیرو پر سیٹ ہے)۔ کوئی فارم یا ان پٹ درکار نہیں ہے۔ آپ اکاؤنٹ کا جائزہ لینے اور محفوظ کرنے کے لیے اگلا پر کلک کر سکتے ہیں۔",
    ar: "يتعامل إعداد المستودع مع مواقع المخزون. حاليًا، تم تعطيل هذا التكوين (تعيينه إلى الصفر). لا يلزم وجود نماذج أو مدخلات. يمكنك النقر فوق التالي لمراجعة الحساب وحفظه.",
    fa: "راه‌اندازی انبار مکان‌های موجودی را مدیریت می‌کند. در حال حاضر، این پیکربندی غیرفعال است (روی صفر تنظیم شده است). هیچ فرم یا ورودی لازم نیست. می‌توانید برای بررسی و ذخیره حساب روی بعدی کلک کنید.",
    ps: "د ګودام تنظیم د لیست ځایونه اداره کوي. اوس مهال، دا ترتیب غیر فعال دی (صفر ته ټاکل شوی). هیڅ فارم یا ان پټ ته اړتیا نشته. تاسو کولی شئ د حساب بیاکتنې او خوندي کولو لپاره بل کلیک وکړئ."
  },
  branchDetails: {
    en: "Branch Details",
    ur: "برانچ کی تفصیلات",
    ar: "تفاصيل الفرع",
    fa: "جزئیات شعبه",
    ps: "د څانګې توضیحات"
  },
  accountInfo: {
    en: "Account Info",
    ur: "اکاؤنٹ کی معلومات",
    ar: "معلومات الحساب",
    fa: "اطلاعات حساب",
    ps: "د حساب معلومات"
  },
  linkedMasterRecords: {
    en: "Linked Master Records",
    ur: "منسلک ماسٹر ریکارڈز",
    ar: "سجلات الماستر المرتبطة",
    fa: "سوابق اصلی لینک شده",
    ps: "تړل شوي ماسټر ریکارډونه"
  },
  savedAccountDetails: {
    en: "Saved Account Details",
    ur: "محفوظ کردہ اکاؤنٹ کی تفصیلات",
    ar: "تفاصيل الحساب المحفوظة",
    fa: "جزئیات حساب ذخیره شده",
    ps: "خوندي شوي حساب توضیحات"
  },
  accountSetupReport: {
    en: "Account Setup Report",
    ur: "اکاؤنٹ سیٹ اپ رپورٹ",
    ar: "تقرير إعداد الحساب",
    fa: "گزارش راه‌اندازی حساب",
    ps: "د حساب تنظیم کولو راپور"
  },
  reportSubtitle: {
    en: "View and filter created accounts across branches.",
    ur: "برانچوں کے درمیان بنائے گئے اکاؤنٹس دیکھیں اور فلٹر کریں۔",
    ar: "عرض وتصفية الحسابات التي تم إنشاؤها عبر الفروع.",
    fa: "مشاهده و فیلتر حساب‌های ایجاد شده در شعب.",
    ps: "په څانګو کې رامینځته شوي حسابونه وګورئ او فلټر کړئ."
  },
  accountsSummaryReport: {
    en: "Accounts Summary Report",
    ur: "اکاؤنٹس کے خلاصے کی رپورٹ",
    ar: "تقرير ملخص الحسابات",
    fa: "گزارش خلاصه حساب‌ها",
    ps: "د حسابونو لنځیز راپور"
  },
  totalAccounts: {
    en: "Total Accounts",
    ur: "کل اکاؤنٹس",
    ar: "إجمالي الحسابات",
    fa: "کل حساب‌ها",
    ps: "ټول حسابونه"
  },
  customers: {
    en: "Customers",
    ur: "کسٹمرز",
    ar: "العملاء",
    fa: "مشتریان",
    ps: "پیرودونکي"
  },
  companies: {
    en: "Companies",
    ur: "کمپنیاں",
    ar: "الشركات",
    fa: "شرکت‌ها",
    ps: "شرکتونه"
  },
  banks: {
    en: "Banks",
    ur: "بینک",
    ar: "البنوك",
    fa: "بانک‌ها",
    ps: "بانکونه"
  },
  filterAccountNo: {
    en: "Search Account No",
    ur: "اکاؤنٹ نمبر تلاش کریں",
    ar: "البحث عن رقم الحساب",
    fa: "جستجوی شماره حساب",
    ps: "د حساب شمیره لټون"
  },
  filterAccountName: {
    en: "Search Account Name",
    ur: "اکاؤنٹ کا نام تلاش کریں",
    ar: "البحث عن اسم الحساب",
    fa: "جستجوی نام حساب",
    ps: "د حساب نوم لټون"
  },
  allCountries: {
    en: "All Countries",
    ur: "تمام ممالک",
    ar: "جميع البلدان",
    fa: "همه کشورها",
    ps: "ټول هیوادونه"
  },
  allBranches: {
    en: "All Branches",
    ur: "تمام برانچیں",
    ar: "جميع الفروع",
    fa: "همه شعب",
    ps: "ټولې څانګې"
  },
  allAccountTypes: {
    en: "All Account Types",
    ur: "تمام اکاؤنٹ کی اقسام",
    ar: "جميع أنواع الحسابات",
    fa: "همه انواع حساب‌ها",
    ps: "د حساب ټول ډولونه"
  },
  allSubTypes: {
    en: "All Sub Types",
    ur: "تمام ذیلی اقسام",
    ar: "جميع الأنواع الفرعية",
    fa: "همه انواع فرعی",
    ps: "ټول فرعي ډولونه"
  },
  apply: {
    en: "Apply",
    ur: "لاگو کریں",
    ar: "تطبيق",
    fa: "اعمال",
    ps: "پلي کول"
  },
  reset: {
    en: "Reset",
    ur: "ری سیٹ",
    ar: "إعادة تعيين",
    fa: "بازنشانی",
    ps: "بیا تنظیمول"
  },
  srNo: {
    en: "Sr#",
    ur: "نمبر شمار",
    ar: "الرقم",
    fa: "شماره",
    ps: "شمیره"
  },
  superAdmin: {
    en: "Super Admin",
    ur: "سپر ایڈمن",
    ar: "المشرف العام",
    fa: "مدیر کل",
    ps: "سپر اډمین"
  },
  accountNo: {
    en: "Account No.",
    ur: "اکاؤنٹ نمبر",
    ar: "رقم الحساب",
    fa: "شماره حساب",
    ps: "د حساب شمیره"
  },
  categoryCol: {
    en: "Category",
    ur: "زمرہ",
    ar: "الفئة",
    fa: "دسته‌بندی",
    ps: "کټګوري"
  },
  contacts: {
    en: "Contacts",
    ur: "رابطے",
    ar: "جهات الاتصال",
    fa: "مخاطبین",
    ps: "اړیکې"
  },
  view: {
    en: "View",
    ur: "دیکھیں",
    ar: "عرض",
    fa: "مشاهده",
    ps: "وګورئ"
  },
  editAccountSetup: {
    en: "Edit Account Setup",
    ur: "\u0627\u06a9\u0627\u0624\u0646\u0679 \u0633\u06cc\u0679 \u0627\u067e \u0645\u06cc\u06ba \u062a\u0631\u0645\u06cc\u0645",
    ar: "\u062a\u0639\u062f\u064a\u0644 \u0625\u0639\u062f\u0627\u062f \u0627\u0644\u062d\u0633\u0627\u0628",
    fa: "\u0648\u06cc\u0631\u0627\u06cc\u0634 \u062a\u0646\u0638\u06cc\u0645 \u062d\u0633\u0627\u0628",
    ps: "\u062f \u062d\u0633\u0627\u0628 \u062a\u0646\u0638\u06cc\u0645 \u0633\u0645\u0648\u0644"
  },
  step: {
    en: "Step",
    ur: "\u0645\u0631\u062d\u0644\u06c1",
    ar: "\u062e\u0637\u0648\u0629",
    fa: "\u0645\u0631\u062d\u0644\u0647",
    ps: "\u06ab\u0627\u0645"
  },
  selectCountry: {
    en: "Select Country",
    ur: "\u0645\u0644\u06a9 \u0645\u0646\u062a\u062e\u0628 \u06a9\u0631\u06cc\u06ba",
    ar: "\u0627\u062e\u062a\u0631 \u0627\u0644\u0628\u0644\u062f",
    fa: "\u06a9\u0634\u0648\u0631 \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f",
    ps: "\u0647\u06d0\u0648\u0627\u062f \u0648\u067c\u0627\u06a9\u0626"
  },
  selectBranchType: {
    en: "Select Branch Type",
    ur: "\u0628\u0631\u0627\u0646\u0686 \u06a9\u06cc \u0642\u0633\u0645 \u0645\u0646\u062a\u062e\u0628 \u06a9\u0631\u06cc\u06ba",
    ar: "\u0627\u062e\u062a\u0631 \u0646\u0648\u0639 \u0627\u0644\u0641\u0631\u0639",
    fa: "\u0646\u0648\u0639 \u0634\u0639\u0628\u0647 \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f",
    ps: "\u062f \u0685\u0627\u0646\u06ab\u06d0 \u0689\u0648\u0644 \u0648\u067c\u0627\u06a9\u0626"
  },
  mainBranch: {
    en: "Main Branch",
    ur: "\u0645\u06cc\u0646 \u0628\u0631\u0627\u0646\u0686",
    ar: "\u0627\u0644\u0641\u0631\u0639 \u0627\u0644\u0631\u0626\u064a\u0633\u064a",
    fa: "\u0634\u0639\u0628\u0647 \u0627\u0635\u0644\u06cc",
    ps: "\u0627\u0635\u0644\u064a \u0685\u0627\u0646\u06ab\u0647"
  },
  selectSubType: {
    en: "Select Sub Type",
    ur: "\u0630\u06cc\u0644\u06cc \u0642\u0633\u0645 \u0645\u0646\u062a\u062e\u0628 \u06a9\u0631\u06cc\u06ba",
    ar: "\u0627\u062e\u062a\u0631 \u0627\u0644\u0646\u0648\u0639 \u0627\u0644\u0641\u0631\u0639\u064a",
    fa: "\u0646\u0648\u0639 \u0641\u0631\u0639\u06cc \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f",
    ps: "\u0641\u0631\u0639\u064a \u0689\u0648\u0644 \u0648\u067c\u0627\u06a9\u0626"
  },
  selectCategory: {
    en: "Select Category",
    ur: "\u06a9\u06cc\u0679\u06cc\u06af\u0631\u06cc \u0645\u0646\u062a\u062e\u0628 \u06a9\u0631\u06cc\u06ba",
    ar: "\u0627\u062e\u062a\u0631 \u0627\u0644\u0641\u0626\u0629",
    fa: "\u062f\u0633\u062a\u0647 \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f",
    ps: "\u06a9\u067c\u06ab\u0648\u0631\u064a \u0648\u067c\u0627\u06a9\u0626"
  },
  simulateCityAdmin: {
    en: "Simulate City Admin (Approval Flow)",
    ur: "\u0633\u0679\u06cc \u0627\u06cc\u0688\u0645\u0646 \u06a9\u06cc \u0645\u0646\u0638\u0648\u0631\u06cc \u06a9\u0627 \u0639\u0645\u0644 \u062f\u06a9\u06be\u0627\u0626\u06cc\u06ba",
    ar: "\u0645\u062d\u0627\u0643\u0627\u0629 \u0645\u0633\u0624\u0648\u0644 \u0627\u0644\u0645\u062f\u064a\u0646\u0629 (\u0645\u0633\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629)",
    fa: "\u0634\u0628\u06cc\u0647\u200c\u0633\u0627\u0632\u06cc \u0645\u062f\u06cc\u0631 \u0634\u0647\u0631 (\u0641\u0631\u0622\u06cc\u0646\u062f \u062a\u0623\u06cc\u06cc\u062f)",
    ps: "\u062f \u069a\u0627\u0631 \u0627\u0689\u0645\u06cc\u0646 \u062f \u0645\u0646\u0638\u0648\u0631\u06cd \u0628\u0647\u06cc\u0631 \u0648\u069a\u0627\u06cc\u0626"
  },
  pendingApprovalHint: {
    en: "This will save the account as Pending Approval for a Super Admin to review.",
    ur: "\u06cc\u06c1 \u0627\u06a9\u0627\u0624\u0646\u0679 \u0633\u067e\u0631 \u0627\u06cc\u0688\u0645\u0646 \u06a9\u06d2 \u062c\u0627\u0626\u0632\u06d2 \u06a9\u06d2 \u0644\u06cc\u06d2 \u0632\u06cc\u0631 \u0645\u0646\u0638\u0648\u0631\u06cc \u0645\u062d\u0641\u0648\u0638 \u06c1\u0648\u06af\u0627\u06d4",
    ar: "\u0633\u064a\u062a\u0645 \u062d\u0641\u0638 \u0647\u0630\u0627 \u0627\u0644\u062d\u0633\u0627\u0628 \u0643\u0642\u064a\u062f \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 \u0644\u0645\u0631\u0627\u062c\u0639\u0629 \u0627\u0644\u0645\u0634\u0631\u0641 \u0627\u0644\u0639\u0627\u0645.",
    fa: "\u0627\u06cc\u0646 \u062d\u0633\u0627\u0628 \u0628\u0631\u0627\u06cc \u0628\u0631\u0631\u0633\u06cc \u0645\u062f\u06cc\u0631 \u06a9\u0644 \u0628\u0647 \u0635\u0648\u0631\u062a \u062f\u0631 \u0627\u0646\u062a\u0638\u0627\u0631 \u062a\u0623\u06cc\u06cc\u062f \u0630\u062e\u06cc\u0631\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f.",
    ps: "\u062f\u0627 \u062d\u0633\u0627\u0628 \u0628\u0647 \u062f \u0633\u0648\u067e\u0631 \u0627\u0689\u0645\u06cc\u0646 \u062f \u06a9\u062a\u0646\u06d0 \u0644\u067e\u0627\u0631\u0647 \u062f \u0645\u0646\u0638\u0648\u0631\u06cd \u067e\u0647 \u062a\u0645\u0647 \u062e\u0648\u0646\u062f\u064a \u0634\u064a."
  },
  submitForApproval: {
    en: "Submit for Approval",
    ur: "\u0645\u0646\u0638\u0648\u0631\u06cc \u06a9\u06d2 \u0644\u06cc\u06d2 \u0628\u06be\u06cc\u062c\u06cc\u06ba",
    ar: "\u0625\u0631\u0633\u0627\u0644 \u0644\u0644\u0645\u0648\u0627\u0641\u0642\u0629",
    fa: "\u0627\u0631\u0633\u0627\u0644 \u0628\u0631\u0627\u06cc \u062a\u0623\u06cc\u06cc\u062f",
    ps: "\u062f \u0645\u0646\u0638\u0648\u0631\u06cd \u0644\u067e\u0627\u0631\u0647 \u0648\u0644\u06d0\u0696\u0626"
  },
  updateAccount: {
    en: "Update Account",
    ur: "اکاؤنٹ اپ ڈیٹ کریں",
    ar: "تحديث الحساب",
    fa: "به‌روزرسانی حساب",
    ps: "حساب تازه کړئ"
  },
  manualReferencePlaceholder: {
    en: "e.g. ABC-1001 / REF-1001",
    ur: "ABC-1001 / REF-1001",
    ar: "ABC-1001 / REF-1001",
    fa: "ABC-1001 / REF-1001",
    ps: "ABC-1001 / REF-1001"
  },
  manualReferenceHint: {
    en: "English letters (ABC) and numbers (0-9)",
    ur: "انگریزی حروف (ABC) اور نمبرز (0-9)",
    ar: "أحرف إنجليزية (ABC) وأرقام (0-9)",
    fa: "حروف انگلیسی (ABC) و اعداد (0-9)",
    ps: "انګلیسي توري (ABC) او شمیرې (0-9)"
  },
  manualReferenceBadge: {
    en: "English ABC & 0-9",
    ur: "انگریزی ABC اور نمبرز",
    ar: "ABC إنجليزي وأرقام",
    fa: "ABC انگلیسی و اعداد",
    ps: "انګلیسي ABC او شمیرې"
  },
  accountNamePlaceholder: {
    en: "Enter account name...",
    ur: "اکاؤنٹ کا نام درج کریں...",
    ar: "أدخل اسم الحساب...",
    fa: "نام حساب را وارد کنید...",
    ps: "د حساب نوم داخل کړئ..."
  },
  addContact: {
    en: "+ Add Contact",
    ur: "+ رابطہ شامل کریں",
    ar: "+ إضافة جهة اتصال",
    fa: "+ افزودن مخاطب",
    ps: "+ اړیکه اضافه کړئ"
  },
  type: {
    en: "Type",
    ur: "قسم",
    ar: "النوع",
    fa: "نوع",
    ps: "ډول"
  },
  mobile: {
    en: "Mobile",
    ur: "موبائل",
    ar: "جوال",
    fa: "موبایل",
    ps: "موبایل"
  },
  whatsApp: {
    en: "WhatsApp",
    ur: "واٹس ایپ",
    ar: "واتساب",
    fa: "واتساپ",
    ps: "واټساپ"
  },
  email: {
    en: "Email",
    ur: "ای میل",
    ar: "البريد الإلكتروني",
    fa: "ایمیل",
    ps: "ایمیل"
  },
  landline: {
    en: "Landline",
    ur: "لینڈ لائن",
    ar: "هاتف ثنائي",
    fa: "تلفن ثابت",
    ps: "سیم لرونکی تلیفون"
  },
  office: {
    en: "Office",
    ur: "دفتر",
    ar: "مكتب",
    fa: "دفتر",
    ps: "دفتر"
  },
  customType: {
    en: "Custom Type",
    ur: "اپنی مرضی کی قسم",
    ar: "نوع مخصص",
    fa: "نوع سفارشی",
    ps: "ځانګړی ډول"
  },
  completeRequiredFields: {
    en: "Please enter account name before proceeding.",
    ur: "برائے مہربانی آگے بڑھنے سے پہلے اکاؤنٹ کا نام درج کریں۔",
    ar: "يرجى إدخال اسم الحساب قبل المتابعة.",
    fa: "لطفاً قبل از ادامه، نام حساب را وارد کنید.",
    ps: "مهرباني وکړئ د پرمخ تګ دمخه د حساب نوم داخل کړئ."
  },
  reviewDetailsHint: {
    en: "Please review all details before creating the account.",
    ur: "اکاؤنٹ بنانے سے پہلے تمام تفصیلات کا جائزہ لیں۔",
    ar: "يرجى مراجعة كافة التفاصيل قبل إنشاء الحساب.",
    fa: "لطفاً قبل از ایجاد حساب، تمام جزئیات را بررسی کنید.",
    ps: "مهرباني وکړئ د حساب جوړولو دمخه ټول توضیحات بیاکتنه وکړئ."
  },
  linkedCustomer: {
    en: "Linked Customer",
    ur: "منسلک کسٹمر",
    ar: "العميل المرتبط",
    fa: "مشتری متصل",
    ps: "تړلی پیرودونکی"
  },
  linkedCompany: {
    en: "Linked Company",
    ur: "منسلک کمپنی",
    ar: "الشركة المرتبطة",
    fa: "شرکت متصل",
    ps: "تړلې شرکت"
  },
  linkedBank: {
    en: "Linked Bank",
    ur: "منسلک بینک",
    ar: "البنك المرتبط",
    fa: "بانک متصل",
    ps: "تړلی بانک"
  },
  noCompany: {
    en: "No",
    ur: "نہیں",
    ar: "لا",
    fa: "خیر",
    ps: "نه"
  },
  customerPickerHelp: {
    en: "Select an existing customer from Customer Master to link to this account, or create a new one.",
    ur: "اس اکاؤنٹ سے منسلک کرنے کے لیے کسٹمر ماسٹر سے موجودہ کسٹمر منتخب کریں یا نیا بنائیں۔",
    ar: "حدد عميلاً موجودًا من سجل العملاء الرئيسي لربطه بهذا الحساب، أو أنشئ عميلاً جديدًا.",
    fa: "یک مشتری موجود را از مدیریت مشتریان برای اتصال به این حساب انتخاب کنید، یا مشتری جدید ایجاد کنید.",
    ps: "له دې حساب سره د نښلولو لپاره د پیرودونکو له اصلي فهرست څخه یو موجود پیرودونکی وټاکئ، یا نوی جوړ کړئ."
  },
  customerMaster: {
    en: "Customer Master",
    ur: "کسٹمر ماسٹر",
    ar: "سجل العملاء الرئيسي",
    fa: "مدیریت مشتریان",
    ps: "د پیرودونکو اصلي فهرست"
  },
  searchExistingCustomers: {
    en: "Search existing customers or create new...",
    ur: "موجودہ کسٹمرز تلاش کریں یا نیا بنائیں...",
    ar: "ابحث عن العملاء الحاليين أو أنشئ عميلاً جديدًا...",
    fa: "جستجوی مشتریان موجود یا ایجاد جدید...",
    ps: "موجود پیرودونکي وپلټئ یا نوی جوړ کړئ..."
  },
  companyPickerHelp: {
    en: "Select an existing company from Company Master to link to this account, or register a new company.",
    ur: "اس اکاؤنٹ سے منسلک کرنے کے لیے کمپنی ماسٹر سے موجودہ کمپنی منتخب کریں یا نئی کمپنی رجسٹر کریں۔",
    ar: "حدد شركة موجودة من سجل الشركات الرئيسي لربطها بهذا الحساب، أو سجل شركة جديدة.",
    fa: "یک شرکت موجود را از مدیریت شرکت‌ها برای اتصال به این حساب انتخاب کنید، یا شرکت جدید ثبت کنید.",
    ps: "له دې حساب سره د نښلولو لپاره د شرکتونو له اصلي فهرست څخه موجود شرکت وټاکئ، یا نوی شرکت ثبت کړئ."
  },
  companyMaster: {
    en: "Company Master",
    ur: "کمپنی ماسٹر",
    ar: "سجل الشركات الرئيسي",
    fa: "مدیریت شرکت‌ها",
    ps: "د شرکتونو اصلي فهرست"
  },
  searchExistingCompanies: {
    en: "Search existing companies or create new...",
    ur: "موجودہ کمپنیاں تلاش کریں یا نئی بنائیں...",
    ar: "ابحث عن الشركات الحالية أو أنشئ شركة جديدة...",
    fa: "جستجوی شرکت‌های موجود یا ایجاد جدید...",
    ps: "موجود شرکتونه وپلټئ یا نوی جوړ کړئ..."
  },
  warehousePickerHelp: {
    en: "Select an existing warehouse from Warehouse Master to link storage location for this account.",
    ur: "اس اکاؤنٹ کے لیے اسٹوریج لوکیشن منسلک کرنے کے لیے گودام ماسٹر سے موجودہ گودام منتخب کریں۔",
    ar: "حدد مستودعًا موجودًا من سجل المستودعات الرئيسي لربط موقع التخزين بهذا الحساب.",
    fa: "یک انبار موجود را از مدیریت انبارها برای اتصال به این حساب انتخاب کنید.",
    ps: "د دې حساب لپاره د زېرمتون ځای نښلولو لپاره د ګودامونو له اصلي فهرست څخه موجود ګودام وټاکئ."
  },
  warehouseMaster: {
    en: "Warehouse Master",
    ur: "گودام ماسٹر",
    ar: "سجل المستودعات الرئيسي",
    fa: "مدیریت انبارها",
    ps: "د ګودامونو اصلي فهرست"
  },
  searchExistingWarehouses: {
    en: "Search existing warehouses...",
    ur: "موجودہ گودام تلاش کریں...",
    ar: "ابحث عن المستودعات الحالية...",
    fa: "جستجوی انبارهای موجود...",
    ps: "موجود ګودامونه وپلټئ..."
  },
  bankPickerHelp: {
    en: "Select a bank from Bank Master to link banking coordinates with this account.",
    ur: "بینک تفصیلات کو اس اکاؤنٹ سے منسلک کرنے کے لیے بینک ماسٹر سے بینک منتخب کریں۔",
    ar: "حدد بنكًا من سجل البنوك الرئيسي لربط الحساب البنكي بهذا الحساب.",
    fa: "یک بانک را از مدیریت بانک‌ها برای اتصال به این حساب انتخاب کنید.",
    ps: "له دې حساب سره د بانکي معلوماتو نښلولو لپاره د بانکونو له اصلي فهرست څخه بانک وټاکئ."
  },
  bankMaster: {
    en: "Bank Master",
    ur: "بینک ماسٹر",
    ar: "سجل البنوك الرئيسي",
    fa: "مدیریت بانک‌ها",
    ps: "د بانکونو اصلي فهرست"
  },
  searchExistingBanks: {
    en: "Search existing banks...",
    ur: "موجودہ بینک تلاش کریں...",
    ar: "ابحث عن البنوك الحالية...",
    fa: "جستجوی بانک‌های موجود...",
    ps: "موجود بانکونه وپلټئ..."
  },
  contactValue: {
    en: "Contact Number / Details",
    ur: "رابطہ نمبر / تفصیل",
    ar: "بيانات / رقم الاتصال",
    fa: "شماره / مشخصات تماس",
    ps: "د اړیکې شمېره / ارزښت"
  },
  contactNumber: {
    en: "Enter phone or contact number",
    ur: "فون یا رابطہ نمبر درج کریں",
    ar: "أدخل الهاتف أو رقم الاتصال",
    fa: "شماره تلفن یا تماس را وارد کنید",
    ps: "د تلیفون یا اړیکې شمیره ولیکئ"
  },
  scopeLockedCountry: {
    en: "Set by your login scope — cannot be changed",
    ur: "آپ کے لاگ اِن دائرہ کار سے مقرر — تبدیل نہیں ہو سکتا",
    ar: "محدد بواسطة نطاق تسجيل دخولك — لا يمكن تغييره",
    fa: "بر اساس دامنه ورود شما تعیین شده — قابل تغییر نیست",
    ps: "ستاسو د ننوتلو ساحې لخوا ټاکل شوی — نشي بدلیدلی"
  },
  scopeLockedDomain: {
    en: "Set by your login scope — cannot be changed",
    ur: "آپ کے لاگ اِن دائرہ کار سے مقرر — تبدیل نہیں ہو سکتا",
    ar: "محدد بواسطة نطاق تسجيل دخولك — لا يمكن تغييره",
    fa: "بر اساس دامنه ورود شما تعیین شده — قابل تغییر نیست",
    ps: "ستاسو د ننوتلو ساحې لخوا ټاکل شوی — نشي بدلیدلی"
  },
  missingFieldsPrefix: {
    en: "Please complete these required fields",
    ur: "براہ کرم یہ لازمی خانے مکمل کریں",
    ar: "يرجى إكمال هذه الحقول المطلوبة",
    fa: "لطفاً این فیلدهای الزامی را تکمیل کنید",
    ps: "مهرباني وکړئ دا اړین ساحې بشپړې کړئ"
  },
  branchDataNotResolved: {
    en: "Branch details could not be resolved. Reselect the branch.",
    ur: "برانچ کی تفصیلات حاصل نہیں ہو سکیں۔ برانچ دوبارہ منتخب کریں۔",
    ar: "تعذّر تحديد تفاصيل الفرع. أعد اختيار الفرع.",
    fa: "جزئیات شعبه قابل تشخیص نبود. شعبه را دوباره انتخاب کنید.",
    ps: "د څانګې توضیحات ونه ټاکل شول. څانګه بیا وټاکئ."
  },
  failedLoadAccount: {
    en: "Failed to load account details.",
    ur: "اکاؤنٹ کی تفصیلات لوڈ نہیں ہو سکیں۔",
    ar: "فشل تحميل تفاصيل الحساب.",
    fa: "بارگیری جزئیات حساب ناموفق بود.",
    ps: "د حساب توضیحات نه شول پورته کولی."
  },
  couldNotLoadCountries: {
    en: "Could not load countries.",
    ur: "ممالک لوڈ نہیں ہو سکے۔",
    ar: "تعذّر تحميل الدول.",
    fa: "بارگیری کشورها ممکن نشد.",
    ps: "هیوادونه نه شول پورته کولی."
  },
  couldNotLoadMainBranches: {
    en: "Could not load main branches.",
    ur: "مین برانچز لوڈ نہیں ہو سکیں۔",
    ar: "تعذّر تحميل الفروع الرئيسية.",
    fa: "بارگیری شعبه‌های اصلی ممکن نشد.",
    ps: "مرکزي څانګې نه شوې پورته کولی."
  },
  couldNotLoadCityBranches: {
    en: "Could not load city branches.",
    ur: "سٹی برانچز لوڈ نہیں ہو سکیں۔",
    ar: "تعذّر تحميل فروع المدن.",
    fa: "بارگیری شعبه‌های شهری ممکن نشد.",
    ps: "ښاري څانګې نه شوې پورته کولی."
  },
  invalidEmail: {
    en: "Enter a valid email address",
    ur: "درست ای میل ایڈریس درج کریں",
    ar: "أدخل بريدًا إلكترونيًا صحيحًا",
    fa: "یک ایمیل معتبر وارد کنید",
    ps: "سم بریښنالیک ولیکئ"
  },
  invalidPhone: {
    en: "Enter a valid phone number (7–15 digits)",
    ur: "درست فون نمبر درج کریں (7–15 ہندسے)",
    ar: "أدخل رقم هاتف صحيحًا (7–15 رقمًا)",
    fa: "شماره تلفن معتبر وارد کنید (۷ تا ۱۵ رقم)",
    ps: "سمه د تلیفون شمېره ولیکئ (۷–۱۵ عدده)"
  },
  savedAccountPrefix: {
    en: "Saved account",
    ur: "اکاؤنٹ محفوظ ہو گیا",
    ar: "تم حفظ الحساب",
    fa: "حساب ذخیره شد",
    ps: "حساب خوندي شو"
  },
  updatedAccountSuccess: {
    en: "Account updated successfully.",
    ur: "اکاؤنٹ کامیابی سے اپ ڈیٹ ہو گیا۔",
    ar: "تم تحديث الحساب بنجاح.",
    fa: "حساب با موفقیت به‌روزرسانی شد.",
    ps: "حساب په بریالیتوب سره تازه شو."
  },
  questionAccountType: {
    en: "Step 1A: Account Type",
    ur: "مرحلہ 1A: اکاؤنٹ کی قسم",
    ar: "الخطوة 1أ: نوع الحساب",
    fa: "مرحله ۱الف: نوع حساب",
    ps: "لومړی ګام الف: د حساب ډول"
  },
  questionOperationalDomain: {
    en: "Step 1B: Owning Operational Section",
    ur: "مرحلہ 1B: متعلقہ آپریشنل سیکشن",
    ar: "الخطوة 1ب: القسم التشغيلي التابع له",
    fa: "مرحله ۱ب: بخش عملیاتی مربوطه",
    ps: "لومړی ګام ب: اړوند عملیاتي برخه"
  },
  questionOwnershipLevel: {
    en: "Step 1C: Ownership Level",
    ur: "مرحلہ 1C: ملکیت کی سطح",
    ar: "الخطوة 1ج: مستوى الملكية",
    fa: "مرحله ۱ج: سطح مالکیت",
    ps: "لومړی ګام ج: د مالکیت کچه"
  },
  businessDomain: {
    en: "Business (Commercial ERP)",
    ur: "کاروبار (کمرشل ای آر پی)",
    ar: "الأعمال (التجاري)",
    fa: "کسب و کار (تجاری)",
    ps: "سوداګري (تجارتي)"
  },
  shippingDomain: {
    en: "Shipping Line & Clearing Agent",
    ur: "شپنگ لائن اور کلیئرنگ ایجنٹ",
    ar: "خط الملاحة والتخليص الجمركي",
    fa: "خط کشتیرانی و ترخیص کالا",
    ps: "د بار وړلو لاین او ګمرکي تصفیه"
  },
  countryLevel: {
    en: "Country Level (Global)",
    ur: "ملکی سطح (عالمگیر)",
    ar: "على مستوى الدولة (عام)",
    fa: "سطح کشور (سراسری)",
    ps: "د هیواد کچه (عمومي)"
  },
  mainBranchLevel: {
    en: "Main Branch Level",
    ur: "مین برانچ کی سطح",
    ar: "مستوى الفرع الرئيسي",
    fa: "سطح شعبه اصلی",
    ps: "د اصلي څانګې کچه"
  },
  cityBranchLevel: {
    en: "City Branch Level",
    ur: "سٹی برانچ کی سطح",
    ar: "مستوى فرع المدينة",
    fa: "سطح شعبه شهری",
    ps: "د ښاري څانګې کچه"
  },
  interCountryTradeDesc: {
    en: "Inter-Country Trade & Transfers (e.g. UAE ↔ Pakistan ↔ Afghanistan)",
    ur: "بین الممالک تجارت و مالیاتی ترسیلات (جیسے یو اے ای، پاکستان، افغانستان)",
    ar: "التجارة والتحويلات المالية بين الدول (الإمارات، باكستان، أفغانستان)",
    fa: "تجارت و انتقالات مالی بین‌کشوری (امارات، پاکستان، افغانستان)",
    ps: "د هېوادونو ترمنځ سوداګري او مالي لېږدونې (متحده امارات، پاکستان، افغانستان)"
  },
  interCountryShippingDesc: {
    en: "International Freight & Cross-Border Clearing (Ocean/Air & Border Agents)",
    ur: "بین الممالک فریٹ و سرحد پار کسٹم کلیئرنگ (بحری، فضائی اور بارڈر ایجنٹس)",
    ar: "الشحن الدولي والتخليص الجمركي العابر للحدود (بحري/جوي ووكلاء الحدود)",
    fa: "حمل و نقل بین‌المللی و ترخیص کالا از مرزها (دریایی/هوایی و نمایندگان مرزی)",
    ps: "نړیوال بار وړل او د پولو ګمرکي تصفیه (سمندري/هوایي او پولې اجنټان)"
  },
  countryLevelBusinessHint: {
    en: "Global Inter-Country Account: Functions across all branches for cross-border money transfers, multi-country trade settlements, and central holding between countries.",
    ur: "عالمگیر بین الممالک اکاؤنٹ: یہ اکاؤنٹ مختلف ممالک (جیسے دبئی، پاکستان، افغانستان) کے درمیان رقوم کی منتقلی، بین الممالک تجارت اور مرکزی تصفیے کے لیے استعمال ہوتا ہے۔",
    ar: "حساب عام بين الدول: يعمل عبر جميع الفروع للتحويلات المالية عبر الحدود والتسويات التجارية بين الدول.",
    fa: "حساب سراسری بین‌کشوری: برای حواله‌های مالی مرزی، تسویه تجارت بین کشورها و موجودی مرکزی در تمام شعب کاربرد دارد.",
    ps: "نړیوال د هېوادونو ترمنځ حساب: د پولو هاخوا د پیسو لېږد، د هېوادونو ترمنځ د سوداګرۍ تصفیې لپاره په ټولو څانګو کې کار کوي."
  },
  countryLevelShippingHint: {
    en: "International Shipping Line Account: Functions across all ports and branches for ocean/air freight, overseas shipping line billing, border clearing agents, and container detention/demurrage.",
    ur: "بین الممالک شپنگ لائن و کلیئرنگ اکاؤنٹ: یہ اکاؤنٹ تمام بندرگاہوں اور برانچز میں بین الاقوامی فریٹ، اوورسیز شپنگ لائن بلنگ، بارڈر کلیئرنگ ایجنٹس اور کنٹینر ڈیٹینشن/ڈیمرج کے لیے استعمال ہوتا ہے۔",
    ar: "حساب خط الملاحة والشحن الدولي: يعمل عبر جميع الموانئ والفروع لرسوم الشحن البحري/الجوي، فواتير خطوط الملاحة ووكلاء التخليص.",
    fa: "حساب خط کشتیرانی بین‌المللی: در تمام بنادر و شعب برای هزینه‌های کرایه حمل، صورتحساب‌های کشتیرانی خارجی، ترخیص‌کاران مرزی و دموراژ کانتینر کاربرد دارد.",
    ps: "د نړیوال بار وړلو لاین حساب: په ټولو بندرونو او څانګو کې د سمندري/هوایي بار، بهرني بار وړلو لاینونو بلینګ او د کانټینر ځنډ لګښتونو لپاره کار کوي."
  },
  addCategory: {
    en: "Add Category",
    ur: "کیٹیگری شامل کریں",
    ar: "إضافة فئة",
    fa: "افزودن دسته‌بندی",
    ps: "کټګوري اضافه کړئ"
  },
  editCategory: {
    en: "Edit Category",
    ur: "کیٹیگری میں ترمیم کریں",
    ar: "تعديل الفئة",
    fa: "ویرایش دسته‌بندی",
    ps: "کټګوري سمول"
  },
  categoryName: {
    en: "Category Name",
    ur: "کیٹیگری کا نام",
    ar: "اسم الفئة",
    fa: "نام دسته‌بندی",
    ps: "د کټګورۍ نوم"
  },
  categoryCode: {
    en: "Category Code",
    ur: "کیٹیگری کوڈ",
    ar: "رمز الفئة",
    fa: "کد دسته‌بندی",
    ps: "د کټګورۍ کوډ"
  },
  categoryDescription: {
    en: "Description",
    ur: "تفصیل",
    ar: "الوصف",
    fa: "توضیحات",
    ps: "توضیحات"
  },
  saveCategory: {
    en: "Save Category",
    ur: "کیٹیگری محفوظ کریں",
    ar: "حفظ الفئة",
    fa: "ذخیره دسته‌بندی",
    ps: "کټګوري خوندي کړئ"
  },
  manageCategories: {
    en: "Manage Categories",
    ur: "کیٹیگریز کا انتظام",
    ar: "إدارة الفئات",
    fa: "مدیریت دسته‌بندی‌ها",
    ps: "د کټګوریو مدیریت"
  },
  linkedCountriesTitle: {
    en: "Inter-Country Trading & Transactions Linkage (لین دین)",
    ur: "منسلک تجارتی و لین دین والے ممالک (Inter-Country Linkage)",
    ar: "الربط التجاري والمعاملات بين الدول (لين دين)",
    fa: "ارتباط تجاری و تراکنش‌های بین کشوری (لین دین)",
    ps: "د هیوادونو ترمنځ سوداګریز او راکړې ورکړې اړیکه (لین دین)"
  },
  linkedCountriesSubtitle: {
    en: "Select operating countries with which this account will conduct money transfers, cargo shipments, or trading.",
    ur: "ان برانچ والے ممالک کا انتخاب کریں جن کے ساتھ اس اکاؤنٹ کا لین دین، رقم کی منتقلی یا کارگو ترسیل ہوگی۔",
    ar: "حدد البلدان العاملة التي سيجري هذا الحساب معها تحويلات مالية أو شحنات بضائع أو معاملات تجارية.",
    fa: "کشورهای فعالی را انتخاب کنید که این حساب با آنها انتقال وجه، محموله کالا یا تجارت انجام می‌دهد.",
    ps: "هغه فعال هیوادونه وټاکئ چې ورسره دا حساب د پیسو لیږد، د بار بار وړل یا سوداګري ترسره کوي."
  },
  selectAll: {
    en: "Select All",
    ur: "تمام منتخب کریں",
    ar: "تحديد الكل",
    fa: "انتخاب همه",
    ps: "ټول وټاکئ"
  },
  clearAll: {
    en: "Clear",
    ur: "صاف کریں",
    ar: "مسح",
    fa: "پاک کردن",
    ps: "پاکول"
  },
  shippingLineCarrier: {
    en: "Shipping Line Carrier Master",
    ur: "شپنگ لائن کیریئر ماسٹر",
    ar: "الناقل البحري للخطوط الملاحية",
    fa: "خط کشتیرانی اصلی",
    ps: "د بار وړلو اصلي کرښه"
  },
  selectShippingLine: {
    en: "Select Shipping Line...",
    ur: "شپنگ لائن منتخب کریں...",
    ar: "اختر الخط الملاحي...",
    fa: "انتخاب خط کشتیرانی...",
    ps: "د بار وړلو لاین وټاکئ..."
  },
  newShippingLine: {
    en: "New Shipping Line",
    ur: "نئی شپنگ لائن بنائیں",
    ar: "خط ملاحي جديد",
    fa: "خط کشتیرانی جدید",
    ps: "نوی بار وړونکی لاین"
  },
  shippingCarrierDesc: {
    en: "Connect this account directly to a registered Shipping Line carrier master record.",
    ur: "اس اکاؤنٹ کو براہِ راست رجسٹرڈ شپنگ لائن کیریئر ماسٹر ریکارڈ سے منسلک کریں۔",
    ar: "ربط هذا الحساب مباشرة بسجل الناقل البحري المعتمد للخط الملاحي.",
    fa: "اتصال مستقیم این حساب به رکورد اصلی خط کشتیرانی ثبت شده.",
    ps: "دا حساب په مستقیم ډول د ثبت شوي بار وړلو لاین کیریر ماسټر ریکارډ سره وصل کړئ."
  },
  countriesLinked: {
    en: "Linked",
    ur: "منسلک",
    ar: "مرتبط",
    fa: "متصل",
    ps: "تړل شوی"
  },
  primaryTypeLabel: {
    en: "Step 1A: Primary Account Category",
    ur: "مرحلہ 1A: بنیادی کھاتہ کی قسم",
    ar: "الخطوة 1أ: فئة الحساب الأساسية",
    fa: "مرحله ۱الف: دسته‌بندی اصلی حساب",
    ps: "لومړی ګام الف: د حساب اصلي کټګوري"
  },
  customersTradeOption: {
    en: "1. Customers & Trade Account (Party, Company, Bank, Trade)",
    ur: "1. کسٹمرز و تجارتی کھاتے (پارٹی، کمپنی، بینک، خرید و فروخت)",
    ar: "1. حسابات العملاء والتجارة (الأطراف، الشركات، البنوك)",
    fa: "۱. حساب‌های مشتریان و تجاری (طرف، شرکت، بانک، تجارت)",
    ps: "۱. د پیرودونکو او سوداګریزو حسابونه (پارټي، شرکت، بانک)"
  },
  othersCountryOption: {
    en: "2. Others Country Accounts (Inter-Country Transfers & Settlements)",
    ur: "2. دیگر ممالک / بین الملکی کھاتے (چاروں ممالک کے ساتھ ٹرانسفر و لین دین)",
    ar: "2. حسابات الدول الأخرى (التحويلات والتسويات بين الدول)",
    fa: "۲. حساب‌های کشورهای دیگر (انتقالات و تسویه‌های بین‌کشوری)",
    ps: "۲. د نورو هیوادونو حسابونه (د هیوادونو ترمنځ لېږدونې او تصفیه)"
  },
  employeeMulazimOption: {
    en: "3. Employee / Mulazim Account (Staff Profile & Salary)",
    ur: "3. ملازمین کا کھاتہ (اسٹاف پروفائل و ماہانہ تنخواہ)",
    ar: "3. حساب الموظف (ملف الموظف والراتب)",
    fa: "۳. حساب کارمندان / ملازمین (پروفایل پرسنل و حقوق)",
    ps: "۳. د کارکوونکو / ملازم حساب (د کارکوونکي پروفایل او تنخوا)"
  },
  expensesOption: {
    en: "4. Expenses Account (Office Rent, Bills, Customs, General)",
    ur: "4. اخراجات کا کھاتہ (دفتری کرایہ، بلز، کلیئرنگ وغیرہ)",
    ar: "4. حساب المصروفات (إيجار المكاتب، الفواتير، الجمارك)",
    fa: "۴. حساب هزینه‌ها (اجاره دفتر، قبوض، گمرک، عمومی)",
    ps: "۴. د لګښتونو حساب (د دفتر کرایه، بیلونه، ګمرک، عمومي)"
  },
  investmentCapitalOption: {
    en: "5. Investment / Capital Account (Branch Funding, Initial Capital & Partner Investment)",
    ur: "5. سرمایہ کاری / کیپیٹل کھاتہ (برانچ فنڈنگ، افتتاحی سرمایہ و انوسٹمنٹ)",
    ar: "5. حساب الاستثمار / رأس المال (تمويل الفرع، رأس المال الافتتاحي واستثمار الشركاء)",
    fa: "۵. حساب سرمایه‌گذاری / سرمایه (تأمین مالی شعبه، سرمایه اولیه و سرمایه‌گذاری)",
    ps: "۵. د پانګونې / سرمایې حساب (د څانګې تمویل، لومړۍ پانګه او انوسټمنټ)"
  },
  warehouseAccountOption: {
    en: "Warehouse Account",
    ur: "گودام کا کھاتہ",
    ar: "حساب المستودع",
    fa: "حساب انبار",
    ps: "د ګودام حساب"
  },
  interCountryDomain: {
    en: "Others Country Transfers & Settlements",
    ur: "دیگر ممالک ترسیلات و سیٹلمنٹ (Inter-Country)",
    ar: "تحويلات وتسويات الدول الأخرى",
    fa: "انتقالات و تسویه حساب‌های بین‌کشوری",
    ps: "د نورو هیوادونو مالي لېږدونې او تصفیه"
  },
  entityTypeLabel: {
    en: "Entity / Party Type",
    ur: "فریق یا کھاتے کی قسم",
    ar: "نوع الطرف / الكيان",
    fa: "نوع شخص / نهاد",
    ps: "د اړخ / ادارې ډول"
  },
  tradeAccount: {
    en: "Commercial Trade (Purchase & Sale)",
    ur: "تجارتی کھاتہ (خرید و فروخت / Purchase & Sale)",
    ar: "التجارة العامة (بيع وشراء)",
    fa: "تجارت عمومی (خرید و فروش)",
    ps: "سوداګریز حساب (پیرود او پلور)"
  },
  employeeNameLabel: {
    en: "Staff / Employee Full Name",
    ur: "ملازم کا مکمل نام",
    ar: "الاسم الكامل للموظف",
    fa: "نام کامل کارمند",
    ps: "د کارکوونکي پوره نوم"
  },
  employeeDesignation: {
    en: "Staff Role / Designation",
    ur: "عہدہ / ذمہ داری",
    ar: "المسمى الوظيفي / الدور",
    fa: "سمت / عنوان شغلی",
    ps: "دنده / مسؤلیت"
  },
  employeeSalary: {
    en: "Monthly Salary / Wages",
    ur: "ماہانہ تنخواہ / اجرت",
    ar: "الراتب الشهري / الأجور",
    fa: "حقوق ماهیانه / دستمزد",
    ps: "میاشتنۍ تنخوا / مزدوري"
  },
  managerRole: {
    en: "Manager / Supervisor",
    ur: "منیجر / نگراں",
    ar: "مدير / مشرف",
    fa: "مدیر / سرپرست",
    ps: "مدیر / څارونکی"
  },
  cashierRole: {
    en: "Cashier / Treasurer",
    ur: "کیشیئر / خزانچی",
    ar: "أمين الصندوق",
    fa: "صندوق‌دار",
    ps: "صندوقدار / خزانچي"
  },
  accountantRole: {
    en: "Accountant / Munshi",
    ur: "اکاؤنٹنٹ / منشی",
    ar: "محاسب",
    fa: "حسابدار / منشی",
    ps: "محاسب / منشي"
  },
  clerkRole: {
    en: "Office Clerk",
    ur: "دفتری کلرک",
    ar: "كاتب مكتب",
    fa: "کارمند اداری",
    ps: "دفتري کلارک"
  },
  fieldOperatorRole: {
    en: "Field / Port Operations Operator",
    ur: "فیلڈ و پورٹ آپریٹر",
    ar: "مشغل العمليات الميدانية والموانئ",
    fa: "اپراتور عملیات میدانی و بندری",
    ps: "د ساحې او بندر عملیاتي چلوونکی"
  },
  newAccountSetup: {
    en: "New Account Setup",
    ur: "نیا اکاؤنٹ سیٹ اپ",
    ar: "إعداد حساب جديد",
    fa: "راه‌اندازی حساب جدید",
    ps: "د نوي حساب تنظیم"
  },
  newAccountSetupSubtitle: {
    en: "Create a complete account with all relevant details and save to the system.",
    ur: "تمام متعلقہ تفصیلات کے ساتھ ایک مکمل اکاؤنٹ بنائیں اور سسٹم میں محفوظ کریں۔",
    ar: "إنشاء حساب كامل مع كافة التفاصيل ذات الصلة وحفظه في النظام.",
    fa: "ایجاد یک حساب کامل با تمام جزئیات مربوطه و ذخیره در سیستم.",
    ps: "د ټولو اړوندو توضیحاتو سره بشپړ حساب جوړ کړئ او په سیسټم کې یې خوندي کړئ."
  },
  backToAccounts: {
    en: "Back to Accounts",
    ur: "اکاؤنٹس پر واپس جائیں",
    ar: "العودة إلى الحسابات",
    fa: "بازگشت به حساب‌ها",
    ps: "بیرته حسابونو ته"
  },
  needHelpAi: {
    en: "Need help? Ask our AI Assistant",
    ur: "مدد چاہیے؟ ہمارے AI اسسٹنٹ سے پوچھیں",
    ar: "هل تحتاج إلى مساعدة؟ اسأل مساعد الذكاء الاصطناعي",
    fa: "نیاز به کمک دارید؟ از دستیار هوش مصنوعی ما بپرسید",
    ps: "مرستې ته اړتیا لرئ؟ زموږ د AI مرستیال څخه وپوښتئ"
  },
  needHelpAiSubtitle: {
    en: "Get instant guidance while creating an account...",
    ur: "اکاؤنٹ بناتے ہوئے فوری رہنمائی حاصل کریں...",
    ar: "احصل على إرشادات فورية أثناء إنشاء حساب...",
    fa: "هنگام ایجاد حساب از راهنمایی فوری بهره‌مند شوید...",
    ps: "د حساب جوړولو پرمهال فوري لارښوونه ترلاسه کړئ..."
  },
  speak: {
    en: "Speak",
    ur: "بولیں",
    ar: "تحدث",
    fa: "صحبت کنید",
    ps: "خبرې وکړئ"
  },
  step1Subtitle: {
    en: "Basic account setup",
    ur: "بنیادی اکاؤنٹ سیٹ اپ",
    ar: "إعداد الحساب الأساسي",
    fa: "راه‌اندازی حساب پایه",
    ps: "د بنسټیز حساب تنظیم"
  },
  step2Subtitle: {
    en: "Customer information",
    ur: "کسٹمر کی معلومات",
    ar: "معلومات العميل",
    fa: "اطلاعات مشتری",
    ps: "د پیرودونکي معلومات"
  },
  step3Subtitle: {
    en: "Business entity details",
    ur: "کاروباری ادارے کی تفصیلات",
    ar: "تفاصيل الكيان التجاري",
    fa: "جزئیات شخصیت تجاری",
    ps: "د سوداګریز بنسټ توضیحات"
  },
  step4Subtitle: {
    en: "Banking information",
    ur: "بینکنگ کی معلومات",
    ar: "المعلومات المصرفية",
    fa: "اطلاعات بانکی",
    ps: "بانکي معلومات"
  },
  step5Subtitle: {
    en: "Verify and complete",
    ur: "تصدیق اور تکمیل",
    ar: "التحقق والإكمال",
    fa: "تأیید و تکمیل",
    ps: "تایید او بشپړول"
  },
  step1CardSubtitle: {
    en: "Enter the basic account details to get started.",
    ur: "شروع کرنے کے لیے بنیادی اکاؤنٹ کی تفصیلات درج کریں۔",
    ar: "أدخل تفاصيل الحساب الأساسية للبدء.",
    fa: "برای شروع، جزئیات اولیه حساب را وارد کنید.",
    ps: "د پیل لپاره د حساب بنسټیز معلومات داخل کړئ."
  },
  step2CardSubtitle: {
    en: "Select an existing customer from Customer Master to link to this account, or create a new one.",
    ur: "اس اکاؤنٹ سے لنک کرنے کے لیے کسٹمر ماسٹر سے کسٹمر منتخب کریں یا نیا بنائیں۔",
    ar: "حدد عميلاً من سجل العملاء الرئيسي لربطه بهذا الحساب، أو أنشئ عميلاً جديداً.",
    fa: "یک مشتری موجود را از پرونده اصلی مشتریان برای پیوند با این حساب انتخاب کنید، یا یک مورد جدید بسازید.",
    ps: "له دې حساب سره د نښلولو لپاره له کستمر ماسټر څخه یو پیرودونکی وټاکئ، یا نوی جوړ کړئ."
  },
  step3CardSubtitle: {
    en: "Select an existing corporate entity from Company Master to link, or create a new one.",
    ur: "کمپنی ماسٹر سے کارپوریٹ ادارہ لنک کرنے کے لیے منتخب کریں یا نیا درج کریں۔",
    ar: "حدد كياناً تجارياً من سجل الشركات الرئيسي للربط، أو أنشئ كياناً جديداً.",
    fa: "یک شخصیت حقوقی را از پرونده اصلی شرکت‌ها برای پیوند انتخاب کنید، یا یک مورد جدید ایجاد کنید.",
    ps: "د نښلولو لپاره له شرکت ماسټر څخه یو شرکت وټاکئ، یا نوی جوړ کړئ."
  },
  step4CardSubtitle: {
    en: "Select an existing bank master or configure settlement bank account parameters.",
    ur: "بینک ماسٹر منتخب کریں یا ادائیگیوں کے بینک اکاؤنٹ کی ترتیبات درج کریں۔",
    ar: "حدد البنك الرئيسي أو قم بتهيئة إعدادات الحساب المصرفي للتسوية.",
    fa: "بانک اصلی را انتخاب کنید یا پارامترهای حساب تسویه بانکی را پیکربندی کنید.",
    ps: "یو بانک ماسټر وټاکئ یا د تادیاتو بانک حساب پیرامیټرونه تنظیم کړئ."
  },
  step5CardSubtitle: {
    en: "Verify all components and create the official ledger account.",
    ur: "تمام حصوں کی تصدیق کریں اور سرکاری لیجر اکاؤنٹ بنائیں.",
    ar: "تحقق من كافة المكونات وأنشئ حساب دفتر الأستاذ الرسمي.",
    fa: "تمام بخش‌ها را بازبینی کنید و حساب دفتر کل رسمی را ایجاد نمایید.",
    ps: "ټولې برخې وڅارئ او رسمي لیجر حساب جوړ کړئ."
  },
  contactsSubtitle: {
    en: "Add primary contact details for this account.",
    ur: "اس اکاؤنٹ کے لیے بنیادی رابطے کی تفصیلات شامل کریں۔",
    ar: "أضف تفاصيل الاتصال الأساسية لهذا الحساب.",
    fa: "اطلاعات تماس اصلی را برای این حساب اضافه کنید.",
    ps: "د دې حساب لپاره د لومړني اړیکې معلومات اضافه کړئ."
  },
  primaryContact: {
    en: "Primary Contact",
    ur: "بنیادی رابطہ",
    ar: "جهة الاتصال الأساسية",
    fa: "مخاطب اصلی",
    ps: "لومړنۍ اړیکه"
  },
  saveDraft: {
    en: "Save as Draft",
    ur: "بطور ڈرافٹ محفوظ کریں",
    ar: "حفظ كمسودة",
    fa: "ذخیره به عنوان پیش‌نویس",
    ps: "د مسودې په توګه خوندي کول"
  },
  liveSummaryTitle: {
    en: "New Account Setup",
    ur: "نیا اکاؤنٹ سیٹ اپ",
    ar: "إعداد حساب جديد",
    fa: "راه‌اندازی حساب جدید",
    ps: "د نوي حساب تنظیم"
  },
  liveSummarySubtitle: {
    en: "Live summary of the information you enter.",
    ur: "آپ کے درج کردہ کوائف کا لائیو خلاصہ۔",
    ar: "ملخص مباشر للمعلومات التي تدخلها.",
    fa: "خلاصه زنده از اطلاعاتی که وارد می‌کنید.",
    ps: "ستاسو د داخل شوو معلوماتو ژوندی لنډیز."
  },
  customerInformation: {
    en: "Customer Information",
    ur: "کسٹمر کی معلومات",
    ar: "معلومات العميل",
    fa: "اطلاعات مشتری",
    ps: "د پیرودونکي معلومات"
  },
  warehouseDetails: {
    en: "Warehouse Details",
    ur: "گودام کی تفصیلات",
    ar: "تفاصيل المستودع",
    fa: "جزئیات انبار",
    ps: "د ګودام توضیحات"
  },
  auditInformation: {
    en: "Audit Information",
    ur: "آڈٹ کی معلومات",
    ar: "معلومات التدقيق",
    fa: "اطلاعات حسابرسی",
    ps: "د تفتیش معلومات"
  },
  referenceNo: {
    en: "Reference No.",
    ur: "حوالہ نمبر",
    ar: "رقم المرجع",
    fa: "شماره مرجع",
    ps: "د حوالې شمیره"
  },
  customerType: {
    en: "Customer Type",
    ur: "کسٹمر کی قسم",
    ar: "نوع العميل",
    fa: "نوع مشتری",
    ps: "د پیرودونکي ډول"
  },
  industry: {
    en: "Industry",
    ur: "صنعت / شعبہ",
    ar: "القطاع / الصناعة",
    fa: "صنعت / بخش",
    ps: "صنعت / څانګه"
  },
  contactPerson: {
    en: "Contact Person",
    ur: "رابطہ کار شخص",
    ar: "شخص الاتصال",
    fa: "شخص رابط",
    ps: "د اړیکې کس"
  },
  taxNumber: {
    en: "Tax Number",
    ur: "ٹیکس نمبر / TRN",
    ar: "الرقم الضريبي",
    fa: "شماره مالیاتی",
    ps: "مالیاتي شمیره"
  },
  businessType: {
    en: "Business Type",
    ur: "کاروبار کی قسم",
    ar: "نوع العمل التجاري",
    fa: "نوع کسب‌وکار",
    ps: "د سوداګرۍ ډول"
  },
  registeredAddress: {
    en: "Registered Address",
    ur: "رجسٹرڈ پتہ",
    ar: "العنوان المسجل",
    fa: "آدرس ثبت‌شده",
    ps: "ثبت شوی ادرس"
  },
  accountNumber: {
    en: "Account Number",
    ur: "اکاؤنٹ نمبر",
    ar: "رقم الحساب",
    fa: "شماره حساب",
    ps: "د حساب شمیره"
  },
  iban: {
    en: "IBAN",
    ur: "آئی بین (IBAN)",
    ar: "رقم الآيبان (IBAN)",
    fa: "شماره شبا (IBAN)",
    ps: "آیبان (IBAN)"
  },
  swiftCode: {
    en: "Swift Code",
    ur: "سوئفٹ کوڈ",
    ar: "رمز السويفت",
    fa: "کد سویفت",
    ps: "سویفټ کوډ"
  },
  warehouse: {
    en: "Warehouse",
    ur: "گودام",
    ar: "المستودع",
    fa: "انبار",
    ps: "ګودام"
  },
  location: {
    en: "Location",
    ur: "مقام / برانچ",
    ar: "الموقع",
    fa: "مکان",
    ps: "موقعیت"
  },
  defaultStock: {
    en: "Default Stock",
    ur: "ڈیفالٹ اسٹاک",
    ar: "المخزون الافتراضي",
    fa: "موجودی پیش‌فرض",
    ps: "اصلي موجودي"
  },
  remarks: {
    en: "Remarks",
    ur: "ریمارکس",
    ar: "ملاحظات",
    fa: "توضیحات",
    ps: "یادښتونه"
  },
  createdOn: {
    en: "Created On",
    ur: "تاریخ تخلیق",
    ar: "تاريخ الإنشاء",
    fa: "تاریخ ایجاد",
    ps: "د جوړیدو نیټه"
  },
  lastModifiedBy: {
    en: "Last Modified By",
    ur: "آخری ترمیم کنندہ",
    ar: "آخر تعديل بواسطة",
    fa: "آخرین ویرایش توسط",
    ps: "وروستی بدلوونکی"
  },
  lastModifiedOn: {
    en: "Last Modified On",
    ur: "آخری ترمیم کی تاریخ",
    ar: "تاريخ آخر تعديل",
    fa: "د وروستي بدلون نیټه",
    ps: "د وروستي بدلون نیټه"
  },
  edit: {
    en: "Edit",
    ur: "ترمیم",
    ar: "تعديل",
    fa: "ویرایش",
    ps: "سمول"
  },
  officialCertificateTitle: {
    en: "OFFICIAL CUSTOMER & ACCOUNT PROFILE CERTIFICATE",
    ur: "سرکاری کسٹمر اور اکاؤنٹ پروفائل سرٹیفکیٹ",
    ar: "شهادة الملف التعريفي الرسمية للعميل والحساب",
    fa: "گواهی رسمی پروفایل مشتری و حساب",
    ps: "د پیرودونکي او حساب پروفایل رسمي سند"
  },
  trustComplianceGrowth: {
    en: "TRUST COMPLIANCE GROWTH",
    ur: "اعتماد · تعمیل · ترقی",
    ar: "الثقة · الامتثال · النمو",
    fa: "اعتماد · انطباق · رشد",
    ps: "باور · موافقت · پرمختګ"
  },
  customerProfilePurchaseSales: {
    en: "Customer Profile – Purchase Sales Accounts",
    ur: "کسٹمر پروفائل – خریداری و فروخت اکاؤنٹس",
    ar: "ملف العميل – حسابات المشتريات والمبيعات",
    fa: "پروفایل مشتری – حساب‌های خرید و فروش",
    ps: "د پیرودونکي پروفایل – د پیرودلو او پلورلو حسابونه"
  },
  financialSnapshot: {
    en: "Financial Snapshot",
    ur: "مالی خلاصہ",
    ar: "ملخص مالي",
    fa: "خلاصه مالی",
    ps: "مالي لنډیز"
  },
  accountPurchaseSalesDetails: {
    en: "Account / Purchase Sales Details",
    ur: "اکاؤنٹ / خریداری و فروخت کی تفصیلات",
    ar: "تفاصيل الحساب / المشتريات والمبيعات",
    fa: "جزئیات حساب / خرید و فروش",
    ps: "د حساب / پیرود او پلور توضیحات"
  },
  documentName: {
    en: "Document Name",
    ur: "دستاویز کا نام",
    ar: "اسم المستند",
    fa: "نام سند",
    ps: "د سند نوم"
  },
  documentNumber: {
    en: "Document Number",
    ur: "دستاویز نمبر",
    ar: "رقم المستند",
    fa: "شماره سند",
    ps: "د سند شمیره"
  },
  expiryDate: {
    en: "Expiry Date",
    ur: "میعاد ختم ہونے کی تاریخ",
    ar: "تاريخ الانتهاء",
    fa: "تاریخ انقضا",
    ps: "د پای نیټه"
  },
  oldBalance: {
    en: "Old Balance",
    ur: "سابقہ بیلنس",
    ar: "الرصيد السابق",
    fa: "موجودی قبلی",
    ps: "پخوانی بیلانس"
  },
  totalDebits: {
    en: "Total Debits (DR)",
    ur: "کل ڈیبٹ (DR)",
    ar: "إجمالي المدين (DR)",
    fa: "مجموع بدهکار (DR)",
    ps: "ټول ډیبیټ (DR)"
  },
  totalCredits: {
    en: "Total Credits (CR)",
    ur: "کل کریڈٹ (CR)",
    ar: "إجمالي الدائن (CR)",
    fa: "مجموع بستانکار (CR)",
    ps: "ټول کریډیټ (CR)"
  },
  currentNetBalance: {
    en: "Current Net Balance",
    ur: "موجودہ خالص بیلنس",
    ar: "صافي الرصيد الحالي",
    fa: "موجودی خالص فعلی",
    ps: "اوسنی خالص بیلانس"
  },
  ledgerActivity: {
    en: "Ledger Activity",
    ur: "لیجر کی سرگرمیاں",
    ar: "نشاط دفتر الأستاذ",
    fa: "فعالیت دفتر کل",
    ps: "د لیجر فعالیت"
  },
  creditLimit: {
    en: "Credit Limit",
    ur: "قرضے کی حد",
    ar: "الحد الائتماني",
    fa: "سقف اعتبار",
    ps: "د کریډیټ حد"
  },
  verifiedBadge: {
    en: "VERIFIED",
    ur: "تصدیق شدہ",
    ar: "تم التحقق",
    fa: "تأیید شده",
    ps: "تایید شوی"
  },
  saveAsDraft: {
    en: "Save as Draft",
    ur: "بطور ڈرافٹ محفوظ کریں",
    ar: "حفظ كمسودة",
    fa: "ذخیره به عنوان پیش‌نویس",
    ps: "د مسودې په توګه خوندي کړئ"
  },
  askAiAssistant: {
    en: "Need help? Ask our AI Assistant",
    ur: "مدد درکار ہے؟ ہمارے AI اسسٹنٹ سے پوچھیں",
    ar: "هل تحتاج إلى مساعدة؟ اسأل مساعد الذكاء الاصطناعي",
    fa: "به راهنمایی نیاز دارید؟ از دستیار هوش مصنوعی بپرسید",
    ps: "مرستې ته اړتیا لرئ؟ زموږ د AI مرستیال څخه پوښتنه وکړئ"
  },
  aiAssistantSubtitle: {
    en: "Speak in English, Urdu, Arabic, Farsi, or Pashto to fill this form automatically with voice",
    ur: "اس فارم کو خودکار آواز سے بھرنے کے لیے اردو، انگریزی، عربی، فارسی یا پشتو میں بولیں",
    ar: "تحدث باللغة الإنجليزية أو الأردية أو العربية أو الفارسية أو الباشتو لتعبئة هذا النموذج تلقائياً بالصوت",
    fa: "به انگلیسی، اردو، عربی، فارسی یا پشتو صحبت کنید تا این فرم به صورت خودکار با صدا تکمیل شود",
    ps: "په انګلیسي، اردو، عربي، فارسي یا پښتو خبرې وکړئ ترڅو دا فورمه په اوتومات ډول د غږ سره ډکه کړئ"
  },
  speakVoiceBtn: {
    en: "Speak",
    ur: "بولیں",
    ar: "تحدث",
    fa: "صحبت کنید",
    ps: "خبرې وکړئ"
  },
  accountRequirementsTitle: {
    en: "Account Setup Requirements & Linked Masters",
    ur: "اکاؤنٹ سیٹ اپ کے تقاضے اور منسلک ماسٹرز",
    ar: "متطلبات إعداد الحساب والبيانات الرئيسية المرتبطة",
    fa: "الزامات راه‌اندازی حساب و داده‌های اصلی مرتبط",
    ps: "د حساب تنظیم کولو اړتیاوې او تړل شوي ماسټرونه"
  },
  accountRequirementsDesc: {
    en: "Configure mandatory linked entities and adaptive workflow steps for this account",
    ur: "اس اکاؤنٹ کے لیے لازمی منسلک اداروں اور متحرک ورک فلو مراحل کو ترتیب دیں",
    ar: "تكوين الكيانات المرتبطة الإلزامية وخطوات سير العمل التكيفية لهذا الحساب",
    fa: "پیکربندی موجودیت‌های مرتبط اجباری و مراحل گردش کار تطبیقی برای این حساب",
    ps: "د دې حساب لپاره لازمي تړل شوي ادارې او تطبیقي کاري بهیر مرحلې تنظیم کړئ"
  },
  companyRequiredLabel: {
    en: "Company Required?",
    ur: "کمپنی درکار ہے؟",
    ar: "هل الشركة مطلوبة؟",
    fa: "آیا شرکت الزامی است؟",
    ps: "ایا شرکت ته اړتیا ده؟"
  },
  companyRequiredDesc: {
    en: "Include corporate company entity linkage step",
    ur: "کارپوریٹ کمپنی ادارہ منسلک کرنے کا مرحلہ شامل کریں",
    ar: "تضمين خطوة ربط الكيان المؤسسي للشركة",
    fa: "شامل کردن مرحله پیوند شرکت حقوقی",
    ps: "د شرکت د تړل کیدو مرحله شامله کړئ"
  },
  bankRequiredLabel: {
    en: "Bank Required?",
    ur: "بینک درکار ہے؟",
    ar: "هل البنك مطلوب؟",
    fa: "آیا بانک الزامی است؟",
    ps: "ایا بانک ته اړتیا ده؟"
  },
  bankRequiredDesc: {
    en: "Include dedicated bank settlement linkage step",
    ur: "بینک سیٹلمنٹ منسلک کرنے کا مرحلہ شامل کریں",
    ar: "تضمين خطوة ربط التسوية المصرفية المخصصة",
    fa: "شامل کردن مرحله پیوند تسویه بانکی اختصاصی",
    ps: "د ځانګړي بانک د تصفیې د تړلو مرحله شامله کړئ"
  },
  warehouseRequiredLabel: {
    en: "Warehouse Required?",
    ur: "گودام درکار ہے؟",
    ar: "هل المستودع مطلوب؟",
    fa: "آیا انبار الزامی است؟",
    ps: "ایا ګودام ته اړتیا ده؟"
  },
  warehouseRequiredDesc: {
    en: "Allocate one or multiple warehouses without duplicate customers",
    ur: "ڈپلیکیٹ کسٹمرز کے بغیر ایک یا کثیر گوداموں کو تفویض کریں",
    ar: "تخصيص مستودع واحد أو مستودعات متعددة بدون تكرار العملاء",
    fa: "تخصیص یک یا چند انبار بدون ایجاد مشتری تکراری",
    ps: "د مکرر پیرودونکو پرته یو یا څو ګودامونه تخصیص کړئ"
  },
  includedInFlow: {
    en: "Included in Steps",
    ur: "مراحل میں شامل",
    ar: "مدرج في الخطوات",
    fa: "موجود در مراحل",
    ps: "په مرحلو کې شامل"
  },
  skippedInFlow: {
    en: "Skipped",
    ur: "چھوڑا گیا",
    ar: "تم التخطي",
    fa: "نادیده‌گرفته شده",
    ps: "پرېښودل شوی"
  },
  selectLinkedMastersDropdown: {
    en: "Linked Masters & Workflow Steps",
    ur: "منسلک ماسٹرز اور ورک فلو مراحل",
    ar: "الكيانات المرتبطة وخطوات العمل",
    fa: "داده‌های اصلی و مراحل گردش کار",
    ps: "تړل شوي ماسټران او کاري پړاوونه"
  },
  linkedMastersActive: {
    en: "Active",
    ur: "فعال",
    ar: "نشط",
    fa: "فعال",
    ps: "فعال"
  },
  tickToIncludeStep: {
    en: "Tick mark any entity to include & open its workflow step",
    ur: "جس پر بھی ٹک مارک کریں گے وہ مرحلہ شامل اور اوپن ہو جائے گا",
    ar: "ضع علامة لاختيار أي كيان وتضمين خطوته وفتحها",
    fa: "برای گنجاندن و باز شدن مرحله، تیک بزنید",
    ps: "د مرحلې د شاملولو او خلاصولو لپاره نښه ووهئ"
  },
  openStepDirectly: {
    en: "Open Step",
    ur: "مرحلہ کھولیں",
    ar: "فتح الخطوة",
    fa: "باز کردن مرحله",
    ps: "مرحله پرانیزئ"
  },
  noMastersSelectedHint: {
    en: "No linked masters selected (Basic direct account)",
    ur: "کوئی ماسٹر منتخب نہیں (براہ راست بنیادی اکاؤنٹ)",
    ar: "لم يتم تحديد سجلات (حساب مباشر أساسي)",
    fa: "هیچ داده متصلی انتخاب نشده (حساب پایه مستقیم)",
    ps: "هیڅ تړل شوی ماسټر ندی ټاکل شوی (بنسټیز مستقیم حساب)"
  },
  linkedWarehousesTitle: {
    en: "Linked Warehouses (Canonical Multi-Warehouse)",
    ur: "منسلک گودام (کثیر گودام تخصیص)",
    ar: "المستودعات المرتبطة (مستودعات متعددة)",
    fa: "انبارهای متصل (چند انباری قانونی)",
    ps: "تړل شوي ګودامونه (څو ګودامونه)"
  },
  addWarehouseToAccount: {
    en: "Add Warehouse to Account",
    ur: "اکاؤنٹ میں گودام شامل کریں",
    ar: "إضافة مستودع إلى الحساب",
    fa: "افزودن انبار به حساب",
    ps: "حساب ته ګودام اضافه کړئ"
  },
  setAsPrimary: {
    en: "Set as Primary",
    ur: "بنیادی بنائیں",
    ar: "تعيين كأساسي",
    fa: "تنظیم به عنوان اصلی",
    ps: "د اصلي په توګه وټاکئ"
  },
  primaryWarehouse: {
    en: "Primary Warehouse",
    ur: "بنیادی گودام",
    ar: "المستودع الرئيسي",
    fa: "انبار اصلی",
    ps: "اصلي ګودام"
  },
  noWarehousesLinked: {
    en: "No warehouses linked yet. Use the picker above to link one or more warehouses.",
    ur: "ابھی تک کوئی گودام منسلک نہیں ہوا۔ اوپر دیے گئے سلیکٹر سے ایک یا زیادہ گودام شامل کریں۔",
    ar: "لم يتم ربط أي مستودع بعد. استخدم المحدد أعلاه لربط مستودع واحد أو أكثر.",
    fa: "هنوز انباری متصل نشده است. از انتخابگر بالا برای اتصال یک یا چند انبار استفاده کنید.",
    ps: "تر اوسه هیڅ ګودام نه دی تړل شوی. د پورتنۍ ټاکونکي څخه کار واخلئ ترڅو یو یا څو ګودامونه وټاکئ."
  },
  multiWarehouseCanonicalNote: {
    en: "All linked warehouses map directly to this single canonical customer and account. Zero duplicate accounts created.",
    ur: "تمام منسلک گودام براہ راست اسی واحد کسٹمر اور اکاؤنٹ سے مربوط ہوں گے۔ کوئی ڈپلیکیٹ اکاؤنٹ نہیں بنایا جائے گا۔",
    ar: "ترتبط جميع المستودعات مباشرة بهذا العميل والحساب الواحد. لا يتم إنشاء أي حسابات مكررة.",
    fa: "همه انبارهای مرتبط مستقیماً به این حساب و مشتری واحد متصل می‌شوند. هیچ حساب تکراری ایجاد نمی‌شود.",
    ps: "ټول تړل شوي ګودامونه مستقیم له دې واحد حساب او پیرودونکي سره نښلي. هیڅ تکراري حساب نه رامینځته کیږي."
  },
  linkedCompaniesTitle: {
    en: "Linked Companies",
    ur: "منسلک کمپنیاں",
    ar: "الشركات المرتبطة",
    fa: "شرکت‌های مرتبط",
    ps: "تړل شوي شرکتونه"
  },
  addCompanyToAccount: {
    en: "+ Add Company",
    ur: "+ کمپنی شامل کریں",
    ar: "+ إضافة شركة",
    fa: "+ افزودن شرکت",
    ps: "+ شرکت اضافه کړئ"
  },
  primaryCompany: {
    en: "Primary Company",
    ur: "بنیادی کمپنی",
    ar: "الشركة الرئيسية",
    fa: "شرکت اصلی",
    ps: "اصلي شرکت"
  },
  noCompaniesLinked: {
    en: "No companies linked yet. Use the picker above to link one or more companies.",
    ur: "ابھی تک کوئی کمپنی منسلک نہیں ہوئی۔ اوپر دیے گئے سلیکٹر سے ایک یا زیادہ کمپنیاں شامل کریں۔",
    ar: "لم يتم ربط أي شركة بعد. استخدم المحدد أعلاه لربط شركة واحدة أو أكثر.",
    fa: "هنوز شرکتی متصل نشده است. از انتخابگر بالا برای اتصال یک یا چند شرکت استفاده کنید.",
    ps: "تر اوسه هیڅ شرکت نه دی تړل شوی. د پورتنۍ ټاکونکي څخه کار واخلئ ترڅو یو یا څو شرکتونه وټاکئ."
  },
  linkedBanksTitle: {
    en: "Linked Banks",
    ur: "منسلک بینک",
    ar: "البنوك المرتبطة",
    fa: "بانک‌های مرتبط",
    ps: "تړل شوي بانکونه"
  },
  addBankToAccount: {
    en: "+ Add Bank",
    ur: "+ بینک شامل کریں",
    ar: "+ إضافة بنك",
    fa: "+ افزودن بانک",
    ps: "+ بانک اضافه کړئ"
  },
  primaryBank: {
    en: "Primary Bank",
    ur: "بنیادی بینک",
    ar: "البنك الرئيسي",
    fa: "بانک اصلی",
    ps: "اصلي بانک"
  },
  noBanksLinked: {
    en: "No banks linked yet. Use the picker above to link one or more banks.",
    ur: "ابھی تک کوئی بینک منسلک نہیں ہوا۔ اوپر دیے گئے سلیکٹر سے ایک یا زیادہ بینک شامل کریں۔",
    ar: "لم يتم ربط أي بنك بعد. استخدم المحدد أعلاه لربط بنك واحد أو أكثر.",
    fa: "هنوز بانکی متصل نشده است. از انتخابگر بالا برای اتصال یک یا چند بانک استفاده کنید.",
    ps: "تر اوسه هیڅ بانک نه دی تړل شوی. د پورتنۍ ټاکونکي څخه کار واخلئ ترڅو یو یا څو بانکونه وټاکئ."
  },
  accountReference: {
    en: "Account / Reference",
    ur: "اکاؤنٹ / حوالہ",
    ar: "الحساب / المرجع",
    fa: "حساب / مرجع",
    ps: "حساب / حواله"
  },
  singleAccountIdentityNote: {
    en: "This Account remains the single canonical account identity. Adding linked companies, banks, or warehouses attaches supporting relationships without creating duplicate accounts or ledgers.",
    ur: "یہ اکاؤنٹ واحد بنیادی اکاؤنٹ شناخت برقرار رکھتا ہے۔ کمپنیوں، بینکوں یا گوداموں کو منسلک کرنے سے معاون تعلقات جڑتے ہیں، کوئی نیا یا ڈپلیکیٹ اکاؤنٹ یا لیجر نہیں بنتا۔",
    ar: "يبقى هذا الحساب هو الهوية الأساسية الوحيدة. ربط الشركات أو البنوك أو المستودعات ينشئ علاقات داعمة دون تكرار الحسابات أو دفاتر الأستاذ.",
    fa: "این حساب هویت واحد و اصلی باقی می‌ماند. افزودن شرکت‌ها، بانک‌ها یا انبارها روابط پشتیبان ایجاد می‌کند بدون آنکه حساب یا دفتر کل تکراری ایجاد شود.",
    ps: "دا حساب یو واحد اصلي حساب پیژندنه پاتې کیږي. د شرکتونو، بانکونو یا ګودامونو نښلول مالتړي اړیکې جوړوي پرته له دې چې تکراري حسابونه یا لیجرونه جوړ شي."
  },
  viewDetails: {
    en: "View Details",
    ur: "تفصیلات دیکھیں",
    ar: "عرض التفاصيل",
    fa: "مشاهده جزئیات",
    ps: "توضیحات وګورئ"
  },
  viewCustomer: {
    en: "View Customer Profile",
    ur: "کسٹمر پروفائل دیکھیں",
    ar: "عرض ملف العميل",
    fa: "مشاهده نمایه مشتری",
    ps: "د پیرودونکي پروفایل وګورئ"
  },
  viewCompany: {
    en: "View Company Details",
    ur: "کمپنی کی تفصیلات دیکھیں",
    ar: "عرض تفاصيل الشركة",
    fa: "مشاهده جزئیات شرکت",
    ps: "د شرکت توضیحات وګورئ"
  },
  viewBank: {
    en: "View Bank Details",
    ur: "بینک کی تفصیلات دیکھیں",
    ar: "عرض تفاصيل البنك",
    fa: "مشاهده جزئیات بانک",
    ps: "د بانک توضیحات وګورئ"
  },
  viewWarehouse: {
    en: "View Warehouse Details",
    ur: "گودام کی تفصیلات دیکھیں",
    ar: "عرض تفاصيل المستودع",
    fa: "مشاهده جزئیات انبار",
    ps: "د ګودام توضیحات وګورئ"
  },
  viewLedgerStatement: {
    en: "View Ledger Statement",
    ur: "لیجر اسٹیٹمنٹ دیکھیں",
    ar: "عرض كشف حساب دفتر الأستاذ",
    fa: "مشاهده صورتحساب دفتر کل",
    ps: "د لیجر بیان وګورئ"
  },
  viewJournalEntries: {
    en: "View Journal Activity",
    ur: "روزنامچہ اندراجات دیکھیں",
    ar: "عرض قيود اليومية",
    fa: "مشاهده اسناد روزنامه",
    ps: "د ورځپاڼې فعالیت وګورئ"
  },
  primary: {
    en: "Primary",
    ur: "بنیادی",
    ar: "رئيسي",
    fa: "اصلی",
    ps: "اصلي"
  }
};

export function getLabel(key: string, lang: SupportedLanguage): string {
  const dict = accountTranslations[key];
  // a label this table does not carry comes from the central dictionary ("nas.<key>") — never the raw key on screen
  // ("accountNameRequired" was shown as text in every language)
  if (!dict) return t(lang, `nas.${key}` as never, "") || key;
  return dict[lang] || dict["en"];
}
