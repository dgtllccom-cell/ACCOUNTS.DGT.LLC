import type { GlossaryEntry, GlossaryDomain } from "@/lib/i18n/erp-glossary";

/**
 * Trade lexicon — dry fruits, goods grades, units, packing, shipping, banking and
 * report vocabulary in EN / UR / AR / FA / PS. Own dictionary (no Google / no browser MT).
 * Row format:  en | ur | ar | fa | ps | domain | variant1, variant2 (optional)
 * Merged into ERP_GLOSSARY, so every tier of the translator (and the DB seed) uses it.
 * Reviewable by a native speaker: edit a row here, run the seed, done.
 */
const ROWS = `
Walnut|اخروٹ|جوز|گردو|غوز|inventory|walnuts
Walnut Kernel|اخروٹ کی گری|لب الجوز|مغز گردو|د غوز مغز|inventory|walnut kernels,walnut kernel light,walnut kernels light
Almond|بادام|لوز|بادام|بادام|inventory|almonds
Almond Kernel|بادام کی گری|لب اللوز|مغز بادام|د بادامو مغز|inventory|almond kernels
Pistachio|پستہ|فستق|پسته|پسته|inventory|pistachios
Cashew|کاجو|كاجو|بادام هندی|کاجو|inventory|cashews,cashew nuts
Hazelnut|فندق|بندق|فندق|فندق|inventory|hazelnuts
Peanut|مونگ پھلی|فول سوداني|بادام زمینی|مونګ پلی|inventory|peanuts,groundnut
Pine Nut|چلغوزہ|صنوبر|چیلغوزه|چلغوزه|inventory|pine nuts,chilgoza
Raisin|کشمش|زبيب|کشمش|کشمش|inventory|raisins
Black Raisin|کالی کشمش|زبيب أسود|کشمش سیاه|تور کشمش|inventory|black raisins
Green Raisin|سبز کشمش|زبيب أخضر|کشمش سبز|شین کشمش|inventory|green raisins
Golden Raisin|سنہری کشمش|زبيب ذهبي|کشمش طلایی|سرې زرینې کشمش|inventory|golden raisins
Currant|منقہ|زبيب صغير|مویز|منقه|inventory|currants
Dried Apricot|خشک خوبانی|مشمش مجفف|زردآلو خشک|وچې زردالو|inventory|dried apricots,apricot,apricots
Dried Fig|خشک انجیر|تين مجفف|انجیر خشک|وچ انځر|inventory|dried figs,fig,figs
Date|کھجور|تمر|خرما|خرما|inventory|dates
Mulberry|شہتوت|توت|توت|توت|inventory|mulberries,dried mulberry
Prune|آلوبخارا|برقوق مجفف|آلو بخارا|الوبخارا|inventory|prunes,dried plum
Dried Plum|خشک آلو|برقوق مجفف|آلو خشک|وچ الو|inventory|dried plums
Saffron|زعفران|زعفران|زعفران|زعفران|inventory
Cumin|زیرہ|كمون|زیره|زیره|inventory|cumin seeds
Black Cumin|کلونجی|حبة البركة|سیاه‌دانه|کلونجی|inventory
Coriander|دھنیا|كزبرة|گشنیز|دنیا|inventory
Cardamom|الائچی|هيل|هل|الاچی|inventory
Clove|لونگ|قرنفل|میخک|مېخک|inventory|cloves
Cinnamon|دار چینی|قرفة|دارچین|دارچین|inventory
Black Pepper|کالی مرچ|فلفل أسود|فلفل سیاه|تور مرچ|inventory
Red Chilli|لال مرچ|فلفل أحمر|فلفل قرمز|سره مرچ|inventory|red chili
Turmeric|ہلدی|كركم|زردچوبه|هلدي|inventory
Chickpea|چنا|حمص|نخود|نخود|inventory|chickpeas
Lentil|دال|عدس|عدس|دال|inventory|lentils
Rice|چاول|أرز|برنج|وريژې|inventory
Basmati Rice|باسمتی چاول|أرز بسمتي|برنج بسمتی|باسمتي وريژې|inventory
Sugar|چینی|سكر|شکر|بوره|inventory
Wheat|گندم|قمح|گندم|غنم|inventory
Wheat Flour|آٹا|دقيق القمح|آرد گندم|د غنمو اوړه|inventory|flour
Tea|چائے|شاي|چای|چای|inventory
Green Tea|سبز چائے|شاي أخضر|چای سبز|شنه چای|inventory
Black Tea|کالی چائے|شاي أسود|چای سیاه|تور چای|inventory
Cooking Oil|کھانے کا تیل|زيت الطبخ|روغن پخت‌وپز|د خوړو غوړي|inventory
Salt|نمک|ملح|نمک|مالګه|inventory
Honey|شہد|عسل|عسل|شات|inventory
Light|ہلکا|فاتح|روشن|سپک|inventory
Extra Light|ایکسٹرا لائٹ|فاتح جدًا|بسیار روشن|ډیر سپک|inventory
Amber|عنبری|كهرماني|کهرباوی|کهربايي|inventory
Grade A|درجہ اے|درجة أ|درجه الف|الف درجه|inventory|grade a
Grade B|درجہ بی|درجة ب|درجه ب|ب درجه|inventory|grade b
Premium|پریمیم|ممتاز|ممتاز|ممتاز|inventory
Quality|معیار|الجودة|کیفیت|کیفیت|inventory
Size|سائز|الحجم|اندازه|اندازه|inventory
Brand|برانڈ|العلامة التجارية|برند|برانډ|inventory
Product|پروڈکٹ|منتج|محصول|محصول|inventory|products
Item|آئٹم|صنف|کالا|توکی|inventory|items
Goods|مال|بضائع|کالا|توکي|inventory
Goods Name|مال کا نام|اسم البضاعة|نام کالا|د توکو نوم|inventory
Origin|ملک پیدائش|بلد المنشأ|کشور مبدأ|د پیدایښت هیواد|inventory|country of origin
Lot|لاٹ|دفعة|لات|لات|inventory|lots
Lot Number|لاٹ نمبر|رقم الدفعة|شماره لات|د لات نمبر|inventory
Batch|بیچ|تشغيلة|بچ|بچ|inventory
Stock|اسٹاک|مخزون|موجودی|زیرمه|inventory
Opening Stock|ابتدائی اسٹاک|مخزون أول المدة|موجودی ابتدایی|پیل زیرمه|inventory
Closing Stock|اختتامی اسٹاک|مخزون آخر المدة|موجودی پایانی|پای زیرمه|inventory
Sold|فروخت شدہ|مباع|فروخته‌شده|پلورل شوی|inventory
Remaining|باقی|المتبقي|باقی‌مانده|پاتې|inventory
Quantity|مقدار|الكمية|مقدار|کچه|inventory|qty
Weight|وزن|الوزن|وزن|وزن|inventory
Net Weight|خالص وزن|الوزن الصافي|وزن خالص|خالص وزن|inventory
Gross Weight|کل وزن|الوزن الإجمالي|وزن ناخالص|ناخالص وزن|inventory
Kilogram|کلوگرام|كيلوغرام|کیلوگرم|کیلوګرام|inventory|kg,kgs,kilo
Ton|ٹن|طن|تن|ټن|inventory|tons,tonne,mt,metric ton
Gram|گرام|غرام|گرم|ګرام|inventory|grams
Pound|پاؤنڈ|رطل|پوند|پاونډ|inventory|lb,lbs
Carton|کارٹن|كرتون|کارتن|کارتن|shipping|cartons,ctn
Bag|بوری|كيس|کیسه|بوجۍ|shipping|bags
Jute Bag|جوٹ کی بوری|كيس جوت|کیسه جوت|د جوټ بوجۍ|shipping|jute bags,gunny bag,gunny bags
Plastic Bag|پلاسٹک کی تھیلی|كيس بلاستيك|کیسه پلاستیکی|د پلاستیک کڅوړه|shipping|plastic bags,pp bag,pp bags
Plastic Parcel|پلاسٹک کا پارسل|طرد بلاستيك|بسته پلاستیکی|د پلاستیک پارسل|shipping
Parcel|پارسل|طرد|بسته|پارسل|shipping|parcels
Box|ڈبہ|صندوق|جعبه|بکس|shipping|boxes
Sack|بورا|جوال|گونی|بوجۍ|shipping|sacks
Pallet|پیلٹ|منصة نقالة|پالت|پالټ|shipping|pallets
Piece|عدد|قطعة|عدد|ټوټه|shipping|pieces,pcs,pc
Dozen|درجن|دزينة|دوجین|درجن|shipping
Packing|پیکنگ|التعبئة|بسته‌بندی|بسته‌بندي|shipping|packaging
Packing Type|پیکنگ کی قسم|نوع التعبئة|نوع بسته‌بندی|د بسته‌بندۍ ډول|shipping
Unit|اکائی|الوحدة|واحد|واحد|inventory|units,uom
Price|قیمت|السعر|قیمت|بیه|sales
Rate|ریٹ|السعر|نرخ|نرخ|sales
Amount|رقم|المبلغ|مبلغ|مبلغ|accounting
Container|کنٹینر|حاوية|کانتینر|کانټینر|shipping|containers
Container Number|کنٹینر نمبر|رقم الحاوية|شماره کانتینر|د کانټینر شمېره|shipping|container no
Container Size|کنٹینر کا سائز|حجم الحاوية|اندازه کانتینر|د کانټینر اندازه|shipping
Container Damage|کنٹینر کو نقصان|تلف الحاوية|آسیب کانتینر|کانټینر ته زیان|shipping|container damaged
Damage|نقصان|تلف|آسیب|زیان|shipping|damaged
Damage Report|نقصان کی رپورٹ|تقرير التلف|گزارش آسیب|د زیان راپور|shipping
Guarantee|ضمانت|ضمان|ضمانت|ضمانت|shipping|guaranty,warranty
Responsible Party|ذمہ دار فریق|الطرف المسؤول|طرف مسئول|مسؤل لوری|shipping|liability
Claim|دعویٰ|مطالبة|ادعا|ادعا|shipping|claims
Insurance|بیمہ|تأمين|بیمه|بیمه|shipping
Shipment|کھیپ|شحنة|محموله|محموله|shipping|shipments
Shipping|شپنگ|الشحن|حمل‌ونقل دریایی|بار وړل|shipping
Shipping Line|شپنگ لائن|خط الشحن|خط کشتیرانی|د کښتۍ کرښه|shipping
Ship|جہاز|سفينة|کشتی|کښتۍ|shipping|vessel
Vessel Name|جہاز کا نام|اسم السفينة|نام کشتی|د کښتۍ نوم|shipping
Voyage|سفر نمبر|رحلة|سفر دریایی|سفر|shipping|voyage number
Port|بندرگاہ|ميناء|بندر|بندر|shipping|ports
Port of Loading|لوڈنگ کی بندرگاہ|ميناء الشحن|بندر بارگیری|د بار کولو بندر|shipping|loading port
Port of Discharge|ڈسچارج کی بندرگاہ|ميناء التفريغ|بندر تخلیه|د پرېکولو بندر|shipping|discharge port
Destination|منزل|الوجهة|مقصد|منزل|shipping
Origin Port|روانگی کی بندرگاہ|ميناء المنشأ|بندر مبدأ|د پیل بندر|shipping
Loading|لوڈنگ|التحميل|بارگیری|بار کول|shipping
Loading Date|لوڈنگ کی تاریخ|تاريخ التحميل|تاریخ بارگیری|د بار کولو نېټه|shipping
Loading Report|لوڈنگ رپورٹ|تقرير التحميل|گزارش بارگیری|د بار کولو راپور|shipping
Loaded|لوڈ شدہ|محمّل|بارگیری‌شده|بار شوی|shipping
Unloading|ان لوڈنگ|التفريغ|تخلیه|پرېکول|shipping
Receiving|وصولی|الاستلام|دریافت|ترلاسه کول|shipping
Receiving Date|وصولی کی تاریخ|تاريخ الاستلام|تاریخ دریافت|د ترلاسه نېټه|shipping
Departure Date|روانگی کی تاریخ|تاريخ المغادرة|تاریخ حرکت|د تګ نېټه|shipping|etd,sailing date
Arrival Date|پہنچنے کی تاریخ|تاريخ الوصول|تاریخ رسیدن|د رسېدو نېټه|shipping|eta
Expected Arrival|متوقع آمد|الوصول المتوقع|رسیدن مورد انتظار|متوقع رسېدل|shipping|expected arrival date
Actual Arrival|اصل آمد|الوصول الفعلي|رسیدن واقعی|حقیقي رسېدل|shipping|actual arrival date
Delay|تاخیر|تأخير|تأخیر|ځنډ|shipping|delayed
Delay Days|تاخیر کے دن|أيام التأخير|روزهای تأخیر|د ځنډ ورځې|shipping
In Transit|راستے میں|في الطريق|در مسیر|په لاره کې|shipping|transit
Transit|ٹرانزٹ|ترانزيت|ترانزیت|ټرانزیټ|shipping
Delivered|ڈیلیور شدہ|تم التسليم|تحویل‌شده|تحویل شوی|shipping|delivery
Delivery Date|ڈیلیوری کی تاریخ|تاريخ التسليم|تاریخ تحویل|د سپارلو نېټه|shipping
Bill of Lading|بل آف لیڈنگ|بوليصة الشحن|بارنامه|د بار سند|shipping|bl,b/l,bl number
Airway Bill|ایئر وے بل|بوليصة الشحن الجوي|بارنامه هوایی|هوايي بار سند|shipping|awb
Customs|کسٹمز|الجمارك|گمرک|ګمرک|clearing|customs duty
Customs Clearance|کسٹم کلیئرنس|التخليص الجمركي|ترخیص گمرکی|د ګمرک ترخیص|clearing
Clearing Agent|کلیئرنگ ایجنٹ|مخلص جمركي|ترخیص‌کار|ترخیص اجنټ|clearing
Agent|ایجنٹ|وكيل|نماینده|اجنټ|clearing|agents
Freight|کرایہ مال|أجور الشحن|کرایه حمل|د بار کرایه|shipping|freight charges
Transport|ٹرانسپورٹ|نقل|حمل‌ونقل|ټرانسپورټ|shipping|transportation
Truck|ٹرک|شاحنة|کامیون|ټرک|shipping|trucks
Driver|ڈرائیور|سائق|راننده|موټروان|shipping|drivers
Warehouse|گودام|مستودع|انبار|ګودام|inventory|warehouses
Godown|گودام|مستودع|انبار|ګودام|inventory
Branch|برانچ|فرع|شعبه|څانګه|general|branches
Main Branch|مین برانچ|الفرع الرئيسي|شعبه اصلی|اصلي څانګه|general
Country|ملک|الدولة|کشور|هیواد|general
City|شہر|المدينة|شهر|ښار|general
Company|کمپنی|الشركة|شرکت|شرکت|general|companies
Customer|کسٹمر|عميل|مشتری|پیرودونکی|sales|customers
Supplier|سپلائر|مورد|تأمین‌کننده|عرضه کوونکی|purchase|suppliers
Buyer|خریدار|مشتري|خریدار|پیرودونکی|purchase
Seller|فروخت کنندہ|بائع|فروشنده|پلورونکی|sales
Party|پارٹی|طرف|طرف|اړخ|accounting|parties
Account|اکاؤنٹ|حساب|حساب|حساب|accounting|accounts
Account Name|اکاؤنٹ کا نام|اسم الحساب|نام حساب|د حساب نوم|accounting
Sales Account|سیلز اکاؤنٹ|حساب المبيعات|حساب فروش|د پلور حساب|accounting
Purchase Account|پرچیز اکاؤنٹ|حساب المشتريات|حساب خرید|د پیرودنې حساب|accounting
Cash Account|کیش اکاؤنٹ|حساب نقدي|حساب نقدی|نغدي حساب|accounting
Bank Account|بینک اکاؤنٹ|حساب بنكي|حساب بانکی|بانکي حساب|banking
Bank|بینک|بنك|بانک|بانک|banking|banks
Bank Name|بینک کا نام|اسم البنك|نام بانک|د بانک نوم|banking
Bank Transfer|بینک ٹرانسفر|تحويل بنكي|انتقال بانکی|بانکي لیږد|banking
Transfer Type|ٹرانسفر کی قسم|نوع التحويل|نوع انتقال|د لیږد ډول|banking
Transfer Number|ٹرانسفر نمبر|رقم التحويل|شماره انتقال|د لیږد شمېره|banking
Cheque|چیک|شيك|چک|چیک|banking|cheques,check
Cheque Number|چیک نمبر|رقم الشيك|شماره چک|د چیک شمېره|banking
Cash|نقد|نقد|نقد|نغدې|banking
Advance|پیشگی|دفعة مقدمة|پیش‌پرداخت|مخکینۍ تادیه|accounting|advance payment
Remaining Payment|بقیہ ادائیگی|الدفعة المتبقية|پرداخت باقی‌مانده|پاتې تادیه|accounting|remaining amount,balance payment
Payment|ادائیگی|دفعة|پرداخت|تادیه|accounting|payments
Payment Condition|ادائیگی کی شرط|شرط الدفع|شرط پرداخت|د تادیې شرط|accounting
Payment Method|ادائیگی کا طریقہ|طريقة الدفع|روش پرداخت|د تادیې طریقه|accounting
Payment Report|ادائیگی کی رپورٹ|تقرير الدفع|گزارش پرداخت|د تادیې راپور|accounting
Goods Report|مال کی رپورٹ|تقرير البضائع|گزارش کالا|د توکو راپور|inventory
Final Report|حتمی رپورٹ|التقرير النهائي|گزارش نهایی|وروستی راپور|general
Bill Report|بل رپورٹ|تقرير الفاتورة|گزارش صورتحساب|د بل راپور|general
Credit Pay|ادھار ادائیگی|دفع آجل|پرداخت نسیه|په پور تادیه|accounting|credit payment
Cash Pay|نقد ادائیگی|دفع نقدي|پرداخت نقدی|نغدي تادیه|accounting
Debit|ڈیبٹ|مدين|بدهکار|ډیبیټ|accounting|dr
Credit|کریڈٹ|دائن|بستانکار|کریډیټ|accounting|cr
Balance|بیلنس|الرصيد|مانده|پاتې|accounting
Expenses|اخراجات|مصروفات|هزینه‌ها|لګښتونه|accounting|expense
Remarks|ریمارکس|ملاحظات|ملاحظات|یادښتونه|general|remark,notes,note
Description|تفصیل|الوصف|توضیحات|تشریح|general
Name|نام|الاسم|نام|نوم|general
Address|پتہ|العنوان|آدرس|پته|general
Mobile|موبائل|الجوال|موبایل|موبایل|general|mobile number,phone
Reference|حوالہ|المرجع|مرجع|مرجع|general
Bill Number|بل نمبر|رقم الفاتورة|شماره صورتحساب|د بل شمېره|general|bill no
Order Number|آرڈر نمبر|رقم الأمر|شماره سفارش|د امر شمېره|general
Purchase Booking|پرچیز بکنگ|حجز الشراء|رزرو خرید|د پیرودنې بکنګ|purchase
Sales Booking|سیلز بکنگ|حجز المبيعات|رزرو فروش|د پلور بکنګ|sales
Local Sales|مقامی فروخت|مبيعات محلية|فروش محلی|محلي پلور|sales
Total Quantity|کل مقدار|إجمالي الكمية|مجموع مقدار|ټوله کچه|inventory
Total Amount|کل رقم|إجمالي المبلغ|مبلغ کل|ټوله اندازه|accounting
Paid Amount|ادا شدہ رقم|المبلغ المدفوع|مبلغ پرداخت‌شده|تادیه شوې اندازه|accounting
Due Amount|واجب الادا رقم|المبلغ المستحق|مبلغ بدهی|پاتې اندازه|accounting|outstanding
Yes|ہاں|نعم|بله|هو|general
No|نہیں|لا|خیر|نه|general
In Shell|چھلکے سمیت|بقشرته|با پوست|د پوستکي سره|inventory|in-shell,with shell
Shelled|چھلکا اتارا ہوا|مقشر|پوست‌کنده|پوستکی لیرې شوی|inventory|shelled,without shell
Seedless|بغیر بیج|بدون بذور|بدون هسته|بې تخمه|inventory
Jumbo|جمبو|جامبو|جامبو|جمبو|inventory
Medium|درمیانہ|متوسط|متوسط|منځنی|inventory
Small|چھوٹا|صغير|کوچک|وړوکی|inventory
Large|بڑا|كبير|بزرگ|لوی|inventory
Halves|آدھے دانے|أنصاف|نیمه‌ها|نیمايي|inventory|half,halves
Whole|پورا دانہ|كامل|کامل|بشپړ|inventory
Broken|ٹوٹا ہوا|مكسور|شکسته|مات|inventory
Split|دو پھاڑ|مشقوق|دو نیم|دوه ټوټې|inventory
Cut Pieces|کٹے ہوئے ٹکڑے|قطع مقطعة|تکه‌های بریده|پرې شوې ټوټې|inventory
Pieces Cut|کٹے ہوئے ٹکڑے|قطع مقطعة|تکه‌های بریده|پرې شوې ټوټې|inventory
Clean|صاف|نظيف|پاک|پاک|inventory|cleaned
Dry|خشک|جاف|خشک|وچ|inventory|dried
Fresh|تازہ|طازج|تازه|تازه|inventory
Roasted|بھنا ہوا|محمص|برشته|وریت شوی|inventory
Raw|کچا|خام|خام|خام|inventory
Mixed|مکس|مخلوط|مخلوط|ګډ|inventory
Special|خاص|خاص|ویژه|ځانګړی|inventory
Super|سپر|سوبر|سوپر|سوپر|inventory
Royal|رائل|ملكي|سلطنتی|شاهي|inventory
Green|سبز|أخضر|سبز|شین|inventory
Black|کالا|أسود|سیاه|تور|inventory
White|سفید|أبيض|سفید|سپین|inventory
Red|لال|أحمر|قرمز|سور|inventory
Gold|سونا|ذهب|طلا|سره زر|inventory
Golden|سنہری|ذهبي|طلایی|زرین|inventory
Kernel|گری|لب|مغز|مغز|inventory|kernels
Seeds|بیج|بذور|دانه‌ها|تخمونه|inventory|seed
Root|جڑ|جذر|ریشه|ریښه|inventory|roots
Licorice Root|ملٹھی کی جڑ|عرق السوس|ریشه شیرین‌بیان|د ملتهي ریښه|inventory|liquorice root,licorice
Black Matpe|کالی ماش|ماش أسود|ماش سیاه|تور ماش|inventory|matpe,black matpe beans
Peanut In Shell|چھلکے والی مونگ پھلی|فول سوداني بقشره|بادام زمینی با پوست|د پوستکي سره مونګ پلی|inventory
Walnut In Shell|چھلکے والا اخروٹ|جوز بقشره|گردو با پوست|د پوستکي سره غوز|inventory
Pistachio In Shell|چھلکے والا پستہ|فستق بقشره|پسته با پوست|د پوستکي سره پسته|inventory
Cashew Kernel|کاجو کی گری|لب الكاجو|مغز بادام هندی|د کاجو مغز|inventory
Dried Apricot Jumbo|خشک خوبانی جمبو|مشمش مجفف جامبو|زردآلو خشک جامبو|وچې زردالو جمبو|inventory
Black Raisins Seedless|بغیر بیج کالی کشمش|زبيب أسود بدون بذور|کشمش سیاه بدون هسته|بې تخمه تور کشمش|inventory
Dry Coriander Seeds|خشک دھنیا کے بیج|بذور الكزبرة الجافة|دانه گشنیز خشک|وچ دنیا تخمونه|inventory
Dubai|دبئی|دبي|دبی|دوبۍ|general
Dubai City|دبئی سٹی|مدينة دبي|شهر دبی|د دوبۍ ښار|general
Emirate of Dubai|امارتِ دبئی|إمارة دبي|امارت دبی|د دوبۍ امارت|general
Abu Dhabi|ابوظہبی|أبو ظبي|ابوظبی|ابوظبي|general
Sharjah|شارجہ|الشارقة|شارجه|شارجه|general
UAE|متحدہ عرب امارات|الإمارات العربية المتحدة|امارات متحده عربی|متحده عربي امارات|general|united arab emirates
Kabul|کابل|كابل|کابل|کابل|general
Kandahar|قندھار|قندهار|قندهار|کندهار|general
Herat|ہرات|هرات|هرات|هرات|general
Jalalabad|جلال آباد|جلال آباد|جلال‌آباد|جلال اباد|general
Quetta|کوئٹہ|كويتا|کویته|کوټه|general
Karachi|کراچی|كراتشي|کراچی|کراچي|general
Peshawar|پشاور|بيشاور|پیشاور|پېښور|general
Lahore|لاہور|لاهور|لاهور|لاهور|general
Chaman|چمن|چمن|چمن|چمن|general
Torkham|طورخم|طورخم|تورخم|تورخم|general
Spin Boldak|سپین بولدک|سبين بولدك|اسپین بولدک|سپین بولدک|general
Afghanistan|افغانستان|أفغانستان|افغانستان|افغانستان|general
Pakistan|پاکستان|باكستان|پاکستان|پاکستان|general
Iran|ایران|إيران|ایران|ایران|general
Border|سرحد|الحدود|مرز|پولې|general|border crossing
Terminal|ٹرمینل|محطة|پایانه|ټرمینل|shipping
Jebel Ali|جبل علی|جبل علي|جبل علی|جبل علي|shipping|jebel ali port
Country-wide|پورے ملک میں|على مستوى الدولة|سراسر کشور|په ټول هیواد کې|general|countrywide
All Branches|تمام برانچیں|جميع الفروع|همه شعبه‌ها|ټولې څانګې|general
City Branch|سٹی برانچ|فرع المدينة|شعبه شهر|د ښار څانګه|general
Branch Warehouse|برانچ گودام|مستودع الفرع|انبار شعبه|د څانګې ګودام|general
Business Account|بزنس اکاؤنٹ|حساب تجاري|حساب تجاری|سوداګریز حساب|accounting
Credit Account|کریڈٹ اکاؤنٹ|حساب ائتماني|حساب اعتباری|کریډیټ حساب|accounting
Islamic Bank|اسلامی بینک|البنك الإسلامي|بانک اسلامی|اسلامي بانک|banking
Warehouse Account|گودام اکاؤنٹ|حساب المستودع|حساب انبار|د ګودام حساب|accounting
Purchase and Sales Account|خرید و فروخت اکاؤنٹ|حساب المشتريات والمبيعات|حساب خرید و فروش|د پیرود او پلور حساب|accounting
Super Admin|سپر ایڈمن|المشرف العام|مدیر کل|لوی مدیر|general
Global Group|گلوبل گروپ|المجموعة العالمية|گروه جهانی|نړیوال ګروپ|general
Trading|ٹریڈنگ|للتجارة|تجارت|سوداګري|general
General Trading|جنرل ٹریڈنگ|تجارة عامة|تجارت عمومی|عمومي سوداګري|general
Trading Company|ٹریڈنگ کمپنی|شركة تجارية|شرکت تجارتی|سوداګریزه شرکت|general
Foodstuff|اشیائے خوردونوش|مواد غذائية|مواد غذایی|خوراکي توکي|general
Food Industries|فوڈ انڈسٹریز|الصناعات الغذائية|صنایع غذایی|د خوړو صنعتونه|general
Industries|انڈسٹریز|الصناعات|صنایع|صنعتونه|general
Dry Foods|خشک میوہ جات|مواد غذائية جافة|خشکبار|وچ خواړه|general|dry fruits,dry fruit
Broker|بروکر|وسيط|دلال|دلال|general|brokers
Orchard|باغ|بستان|باغ|باغ|general
Sunrise|سن رائز|شروق الشمس|طلوع آفتاب|لمر پرشې|general
Silk Route|سلک روٹ|طريق الحرير|راه ابریشم|د ورېښمو لاره|general
Spice Route|سپائس روٹ|طريق التوابل|راه ادویه|د مصالحو لاره|general
Haji|حاجی|حاجي|حاجی|حاجي|general
Khan|خان|خان|خان|خان|general
Total|کل|الإجمالي|مجموع|ټول|accounting|totals
Gross|گراس|القائم|ناخالص|ناخالص|inventory
Net|خالص|الصافي|خالص|خالص|inventory
Airport|ہوائی اڈہ|مطار|فرودگاه|هوايي ډګر|shipping|airports
International|بین الاقوامی|الدولي|بین‌المللی|نړیوال|general|int'l,intl
Dry Port|خشک بندرگاہ|ميناء جاف|بندر خشک|وچ بندر|shipping
Sea Port|سمندری بندرگاہ|ميناء بحري|بندر دریایی|سمندري بندر|shipping|seaport
Rail|ریل|سكة حديد|ریل|ریل|shipping|railway
Sea|سمندر|البحر|دریا|سمندر|general
Investment Account|سرمایہ کاری اکاؤنٹ|حساب استثمار|حساب سرمایه‌گذاری|د پانګونې حساب|accounting
Re-export|ری ایکسپورٹ|إعادة التصدير|صادرات مجدد|بیا صادرات|shipping|re export
Import|امپورٹ|استيراد|واردات|واردات|shipping|imports
Export|ایکسپورٹ|تصدير|صادرات|صادرات|shipping|exports
Import / Export|امپورٹ / ایکسپورٹ|استيراد / تصدير|واردات / صادرات|واردات / صادرات|shipping
District|ضلع|مقاطعة|ولسوالی|ولسوالۍ|general|districts
Province|صوبہ|المحافظة|ولایت|ولایت|general
Airline|ایئر لائن|شركة طيران|خط هوایی|هوايي کرښه|shipping
China|چین|الصين|چین|چین|general
India|بھارت|الهند|هند|هند|general
Turkey|ترکی|تركيا|ترکیه|ترکیه|general|turkiye
Uzbekistan|ازبکستان|أوزبكستان|ازبکستان|ازبکستان|general
Turkmenistan|ترکمانستان|تركمانستان|ترکمنستان|ترکمنستان|general
Tajikistan|تاجکستان|طاجيكستان|تاجیکستان|تاجکستان|general
Kazakhstan|قزاقستان|كازاخستان|قزاقستان|قزاقستان|general
Kyrgyzstan|کرغزستان|قيرغيزستان|قرقیزستان|قرغزستان|general
Iraq|عراق|العراق|عراق|عراق|general
Georgia|جارجیا|جورجيا|گرجستان|ګرجستان|general
Saudi|سعودی|السعودية|عربستان|سعودي|general|saudi arabia
Oman|عمان|عمان|عمان|عمان|general
Azerbaijan|آذربائیجان|أذربيجان|آذربایجان|آذربایجان|general
Bulgaria|بلغاریہ|بلغاريا|بلغارستان|بلغاریا|general
Ras Al Khaimah|راس الخیمہ|رأس الخيمة|رأس‌الخیمه|راس الخیمه|general
Fujairah|فجیرہ|الفجيرة|فجیره|فجیره|general
Al Ain|العین|العين|العین|العین|general
Deira|دیرہ|ديرة|دیره|دیره|general
Mumbai|ممبئی|مومباي|بمبئی|ممبۍ|general|bombay
Delhi|دہلی|دلهي|دهلی|دهلي|general
Istanbul|استنبول|إسطنبول|استانبول|استانبول|general
Tehran|تہران|طهران|تهران|تهران|general
Tashkent|تاشقند|طشقند|تاشکند|تاشکند|general
Astana|آستانہ|أستانا|آستانه|آستانه|general
Almaty|الماتی|ألماتي|آلماتی|الماتي|general
Mashhad|مشہد|مشهد|مشهد|مشهد|general
Islamabad|اسلام آباد|إسلام آباد|اسلام‌آباد|اسلام اباد|general
Gwadar|گوادر|جوادر|گوادر|ګوادر|general
Balochistan|بلوچستان|بلوشستان|بلوچستان|بلوچستان|general
Nangarhar|ننگرہار|ننجرهار|ننگرهار|ننګرهار|general
Khost|خوست|خوست|خوست|خوست|general
Port of|بندرگاہ|ميناء|بندر|بندر|shipping
Pass|درہ|ممر|گذرگاه|درہ|shipping
Crossing|گزرگاہ|معبر|گذرگاه|تیرېدنه|shipping|border crossing
Land|زمینی|بري|زمینی|وچکنی|shipping
Direct Road|براہِ راست سڑک|بالطريق البري مباشرة|مستقیم جاده‌ای|مستقیم سړک|shipping|direct road
Direct Sea|براہِ راست سمندر|بحرًا مباشرة|مستقیم دریایی|مستقیم سمندري|shipping|direct sea
Industrial Area|صنعتی علاقہ|المنطقة الصناعية|منطقه صنعتی|صنعتي سیمه|general
Near|قریب|بالقرب من|نزدیک|نږدې|general
Roundabout|چوراہا|دوار|میدان|څلورلاره|general
Opposite|سامنے|مقابل|روبه‌روی|مخامخ|general
Metro Station|میٹرو اسٹیشن|محطة المترو|ایستگاه مترو|مېټرو سټیشن|general
Building|بلڈنگ|مبنى|ساختمان|ودانۍ|general
Office|دفتر|مكتب|دفتر|دفتر|general
Office No.|آفس نمبر|مكتب رقم|دفتر شماره|دفتر شمېره|general
P.O. Box|پی او باکس|ص.ب|صندوق پستی|پي او بکس|general|po box
Post Office|ڈاک خانہ|مكتب البريد|اداره پست|ډاکخانه|general
Road|روڈ|طريق|جاده|سړک|general
College Road|کالج روڈ|شارع الكلية|جاده کالج|کالج سړک|general
Mohalla|محلہ|حي|محله|محله|general
Tehsil|تحصیل|تحصيل|تحصیل|تحصیل|general
Industrial|صنعتی|صناعي|صنعتی|صنعتي|general
Paints|پینٹس|دهانات|رنگ‌ها|رنګونه|general
National|نیشنل|الوطنية|ملی|ملي|general
Metro|میٹرو|مترو|مترو|مېټرو|general
Station|اسٹیشن|محطة|ایستگاه|سټیشن|general
Quality Report|کوالٹی رپورٹ|تقرير الجودة|گزارش کیفیت|د کیفیت راپور|general|qa report
By Sea|بذریعہ سمندر|بحرًا|از راه دریا|په سمندري لاره|shipping|by sea
Airport Terminal|ہوائی اڈہ ٹرمینل|محطة المطار|پایانه فرودگاه|هوايي ډګر ټرمینل|shipping
Kernels|گریاں|لب|مغزها|مغزونه|inventory
Macadamia|مکاڈیمیا|مكاديميا|ماکادمیا|مکاډیمیا|inventory|macadamin,macadamia nuts
L.L.C.|ایل ایل سی|ذ.م.م|ال ال سی|ایل ایل سي|general|llc,l.l.c,llc.
MM|ملی میٹر|ملم|میلی‌متر|ملي مېتر|inventory|mm
`;

export const TRADE_GLOSSARY: GlossaryEntry[] = ROWS.split("\n")
  .map((l) => l.trim())
  .filter(Boolean)
  .map((line) => {
    const [en, ur, ar, fa, ps, domain, variants] = line.split("|");
    return {
      en, ur, ar, fa, ps,
      domain: (domain || "general") as GlossaryDomain,
      variants: variants ? variants.split(",").map((v) => v.trim()).filter(Boolean) : undefined,
    } satisfies GlossaryEntry;
  });
