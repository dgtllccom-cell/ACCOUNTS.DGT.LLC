-- Trade lexicon seed (dry fruits, units, packing, shipping, banking, report vocabulary) -> erp_translation_memory.
-- Source of truth: lib/i18n/erp-glossary-trade.ts. Idempotent. No business data.
with src as (
  select split_part(l,'|',1) en, split_part(l,'|',2) ur, split_part(l,'|',3) ar, split_part(l,'|',4) fa,
         split_part(l,'|',5) ps, coalesce(nullif(split_part(l,'|',6),''),'general') dom, split_part(l,'|',7) var
  from regexp_split_to_table($tl$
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
$tl$, E'\n') l where btrim(l) <> ''
), expanded as (
  select en, ur, ar, fa, ps, dom, t as term from src, lateral unnest(array[en] || case when var='' then '{}'::text[] else string_to_array(var, ',') end) t
), dedup as (
  select distinct on (lower(btrim(term))) en, ur, ar, fa, ps, dom, btrim(term) term from expanded order by lower(btrim(term)), (term=en) desc
)
insert into public.erp_translation_memory (source_lang, source_norm, source_text, en, ur, ar, fa, ps, domain, status, engine)
select 'en', lower(regexp_replace(term,'\s+',' ','g')), term, en, ur, ar, fa, ps, dom, 'glossary', 'trade-lexicon' from dedup
on conflict (source_lang, source_norm) do update set en=excluded.en, ur=excluded.ur, ar=excluded.ar, fa=excluded.fa, ps=excluded.ps,
  domain=excluded.domain, status='glossary', engine='trade-lexicon', updated_at=now();
