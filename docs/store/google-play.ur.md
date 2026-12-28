# گوگل پلے — مالک کے لیے قدم بہ قدم گائیڈ (DGT.llc B اور DGT.llc BS)

سارا کام ویب پیجز میں ہوتا ہے: **Google Play Console**، **Google Cloud Console** اور **GitHub**۔ نہ Android Studio، نہ Mac،
نہ کوئی کمانڈ۔ سائن شدہ ایپ (AAB) GitHub Actions خود بناتا ہے۔ انگریزی ورژن: `google-play.md`۔

| | DGT.llc B (بزنس) | DGT.llc BS (بزنس شپنگ) |
|---|---|---|
| پیکج نام (بعد میں نہیں بدلتا) | `com.dgtllc.b` | `com.dgtllc.bs` |
| ورک فلو میں `app` | `b` | `bs` |
| SDK | minSdk 24 (اینڈرائیڈ 7)، compileSdk 36، **targetSdk 36 (اینڈرائیڈ 16)** | وہی |
| اسٹور کی زبانیں | انگریزی (en-US، بنیادی)، عربی (ar)، اردو (ur)، فارسی (fa) | وہی |

* targetSdk 36 گوگل کی اس شرط کو پورا کرتا ہے کہ 31 اگست 2026 سے نئی ایپس اور اپڈیٹس اینڈرائیڈ 16 (API 36) کو ٹارگٹ کریں۔
* گوگل پلے میں اسٹور لسٹنگ کے لیے **پشتو زبان موجود نہیں**؛ پشتو صارف انگریزی لسٹنگ دیکھیں گے۔ ایپ کے اندر پانچوں زبانیں موجود ہیں۔
* ایپ `https://api.dgt.llc` (پروڈکشن ERP) کھولتی ہے۔ گوگل ریویو سے پہلے پروڈکشن پر پرائیویسی پیج اور ڈیوائس ایکٹیویشن سسٹم لائیو ہونا ضروری ہے۔

## پہلے سے تیار رکھیں
* گوگل اکاؤنٹ `play@dgt.llc` (2-step verification آن)۔ جو شخص رجسٹر کرے گا وہی ہمیشہ کے لیے اکاؤنٹ کا مالک ہوگا۔
* کمپنی کی معلومات بالکل `company-identity.md` کے مطابق: **DAMAAN GENERAL TRADING L.L.C**، D-U-N-S **850005751**،
  **Office No. 201, Al Ras – Deira, Dubai, United Arab Emirates**، فون **+971 54 481 6664**، ویب سائٹ **https://dgt.llc**۔
* ٹریڈ لائسنس (PDF) اور رجسٹر کرنے والے کا ایمریٹس آئی ڈی / پاسپورٹ۔
* ایک بار کی فیس **25 امریکی ڈالر** کے لیے کمپنی کارڈ۔

---

## قدم 1 — Play Console ڈیولپر اکاؤنٹ (کمپنی کے نام پر)
1. **https://play.google.com/console/signup** کھولیں اور `play@dgt.llc` سے سائن اِن کریں۔
2. **An organisation or business** منتخب کریں ("Yourself" نہیں)۔
3. یہ بھریں:
   * Developer name: `DAMAAN GENERAL TRADING L.L.C`
   * **D-U-N-S: `850005751`** — گوگل نام اور پتہ Dun & Bradstreet سے ملاتا ہے، اس لیے بالکل ایک جیسا ہو۔
   * پتہ: `Office No. 201`، `Al Ras – Deira`، `Dubai`، `United Arab Emirates` (اگر "–" قبول نہ ہو تو `Al Ras - Deira`)
   * ویب سائٹ `https://dgt.llc` · صارفین کو دکھنے والی ای میل `support@dgt.llc` · فون `+971544816664`
   * ایپس کے بارے میں: "اپنے عملے کے لیے 2 بزنس ایپس (کمپنی ERP)، مفت، کوئی اشتہار نہیں"۔
4. معاہدہ قبول کریں اور **25 ڈالر** ادا کریں (صرف ایک بار)۔

## قدم 2 — تصدیق (آپ خود)
1. گوگل **کمپنی** (D-U-N-S / ٹریڈ لائسنس اپلوڈ) اور رجسٹر کرنے والے کی **شناخت** (آئی ڈی کی تصویر) کی تصدیق مانگے گا۔ ای میل اور فون پر آنے والے کوڈ ڈالیں۔
2. اگر گوگل `dgt.llc` ویب سائٹ کی تصدیق مانگے تو اس کے لنک (Google Search Console) پر عمل کریں — ڈومین سنبھالنے والا ایک ریکارڈ شامل کرے گا۔
3. منظوری کی ای میل کا انتظار کریں (عموماً چند دن)۔

**14 دن ٹیسٹنگ کا اصول:** "12 ٹیسٹرز، 14 دن کلوزڈ ٹیسٹ" کا اصول 13 نومبر 2023 کے بعد بنے **ذاتی (personal)** اکاؤنٹس کے لیے ہے۔
آپ **کمپنی (organisation)** کے طور پر رجسٹر کر رہے ہیں، اس لیے یہ لاگو نہیں ہونا چاہیے۔ اگر پھر بھی ڈیش بورڈ پر یہ شرط نظر آئے تو اس پر عمل کریں (12+ ملازمین کی ای میلز ٹیسٹر بنائیں، 14 دن ٹیسٹ چلائیں)۔

## قدم 3 — دو ایپس بنائیں
Play Console → **Home → Create app**:
1. نام `DGT.llc B` · زبان **English (United States) – en-US** · **App** · **Free** · دونوں اقرار ٹِک کریں → **Create app**۔
2. دوبارہ: `DGT.llc BS`۔
پیکج نام پہلی اپلوڈ (قدم 8) سے طے ہوتا ہے: B میں `b` والی فائل، BS میں `bs` والی فائل۔

## قدم 4 — "Set up your app" (ہر ایپ کے Dashboard پر، دونوں کے لیے)
**4a. Privacy policy** — `https://api.dgt.llc/legal/privacy` (پہلے براؤزر میں کھول کر دیکھ لیں)۔

**4b. App access** → *All or some functionality is restricted* → **Add instructions**:
* Username: ریویوور کی ERP ای میل · Password: ریویوور کا پاسورڈ (آپ خود لکھیں؛ چیٹ میں کبھی نہ بھیجیں)۔
* مزید معلومات (انگریزی میں کاپی کریں، `<CODE>` کی جگہ ریویو کوڈ):
  > 1. Open the app. The first screen is "Activate this device". Enter any name and phone, the e-mail above as "ERP e-mail
  >    or user code", and `<CODE>` in "Store review code". Tap "Send activation request" — the phone is activated at once.
  > 2. Sign in with the e-mail and password above. This is a read-only review account; it shows no real business data.
* ریویوور لاگ اِن اور ریویو کوڈ سپر ایڈمن ERP میں **صرف آپ کی منظوری کے بعد** بنائے گا (`reviewer-accounts.md`، آپشن A)۔ ان کے بغیر گوگل ایپ نہیں کھول سکے گا اور ریجیکٹ کرے گا۔

**4c. Ads** — *No, my app does not contain ads*۔

**4d. Data safety**:
* ڈیٹا جمع ہوتا ہے؟ **Yes** · ٹرانزٹ میں انکرپٹڈ؟ **Yes**۔
* اکاؤنٹ: صارف کمپنی ایڈمن کے بنائے ہوئے اکاؤنٹ سے لاگ اِن کرتے ہیں (ایپ میں سائن اَپ نہیں)۔ ڈیلیٹ کی درخواست: support@dgt.llc (URL مانگے تو `https://dgt.llc`)۔
* ڈیٹا کی قسمیں — سب **collected**، **shared نہیں**، مقصد **App functionality** اور **Account management** (ڈیوائس آئی ڈی کے لیے **Fraud prevention, security** بھی):
  Personal info → **Name، Email address، User IDs، Phone number** · Photos and videos → **Photos** (اختیاری) · Files and docs → **Files and docs** · Device or other IDs → **Device or other IDs**۔
* جمع نہیں ہوتا: لوکیشن، کانٹیکٹس، میسجز، کیلنڈر، صحت، اشتہارات/اینالیٹکس۔

**4e. Content rating** → ای میل `support@dgt.llc` → زمرہ **All other app types** → تشدد، جنسی مواد، زبان، نشہ، جوا: سب **No** · صارفین کا عوامی رابطہ: **No** · لوکیشن شیئر: **No** · ڈیجیٹل خریداری: **No** · آزاد انٹرنیٹ براؤزر: **No** → Submit۔

**4f. Target audience** → صرف **18 and over** · بچوں کے لیے: **No**۔

**4g.** News: No · Government: No · **Financial features**: *My app doesn't provide any financial features* (یہ کمپنی کا اپنا اکاؤنٹنگ ٹول ہے، بینک یا ادائیگی سروس نہیں) · Health: No۔

**4h. Store settings** → زمرہ **Business** · ای میل `support@dgt.llc` · فون `+971544816664` · ویب سائٹ `https://dgt.llc`۔

**4i. Store listing** — ورک فلو خود بھرتا ہے (قدم 9، `listing` ٹِک): عنوان، مختصر اور مکمل تفصیل (en-US / ar / ur / fa)، آئیکن 512، فیچر گرافک 1024×500، فون اور ٹیبلٹ اسکرین شاٹس۔

## قدم 5 — سروس اکاؤنٹ (تاکہ GitHub گوگل پلے پر اپلوڈ کر سکے)
1. **https://console.cloud.google.com** کو `play@dgt.llc` سے کھولیں → **Select a project → New project** → نام `dgt-play-publisher` → Create۔
2. **APIs & Services → Library** → **Google Play Android Developer API** → **Enable**۔
3. **IAM & Admin → Service accounts → Create service account** → نام `play-uploader` → Create and continue → (کوئی رول نہیں) → Done۔
4. نئے اکاؤنٹ پر کلک → **Keys → Add key → Create new key → JSON → Create**۔ ایک `.json` فائل ڈاؤن لوڈ ہوگی۔ اس اکاؤنٹ کی ای میل کاپی کریں (`...iam.gserviceaccount.com`)۔
5. Play Console (اکاؤنٹ لیول) → **Users and permissions → Invite new users** → وہ ای میل → **App permissions → Add app** → **DGT.llc B** اور **DGT.llc BS** → ٹِک: **Release apps to testing tracks**، **Release to production, exclude devices, and use Play App Signing**، **Manage testing tracks and edit tester lists**، **Manage store presence** → **Invite user**۔ (کام شروع ہونے میں چند گھنٹے لگ سکتے ہیں۔)
6. GitHub → **ACCOUNTS.DGT.LLC → Settings → Secrets and variables → Actions → New repository secret** → نام `PLAY_SERVICE_ACCOUNT_JSON` → `.json` فائل Notepad میں کھولیں، سب کاپی کر کے پیسٹ کریں → **Add secret**۔ پھر وہ فائل کمپیوٹر سے ڈیلیٹ کر دیں۔

## قدم 6 — اپلوڈ کی (GitHub پر بنتی ہے، کمپیوٹر کی ضرورت نہیں)
**Play App Signing** میں اصل سائننگ کی گوگل خود بناتا اور رکھتا ہے؛ ہماری کی صرف "اپلوڈ کی" ہے۔ اگر کبھی گم ہو جائے تو Play Console → **App integrity** سے ری سیٹ کی درخواست ہوتی ہے — ایپ ضائع نہیں ہوتی۔ دونوں ایپس کے لیے **ایک ہی** کی۔
1. عارضی ٹوکن: github.com → اپنی تصویر → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** → نام `upload-key-once` · مدت **7 دن** · Resource owner `dgtllccom-cell` · **Only select repositories → ACCOUNTS.DGT.LLC** · Repository permissions → **Secrets: Read and write** (اور کچھ نہیں) → **Generate token** → کاپی کریں۔
2. Repository → Settings → Secrets and variables → Actions → New repository secret → نام `GH_SECRETS_TOKEN` → پیسٹ → Add secret۔
3. Repository → **Actions → Android make upload key → Run workflow** → برانچ `main` → **backup_password**: ایک لمبا پاسورڈ جو آپ کمپنی کے پاسورڈ والٹ میں محفوظ کریں → **store_in_secrets** ٹِک رہنے دیں → **Run workflow**۔
4. سبز ہونے پر 4 سیکرٹس خود بن جائیں گے۔ رن کھولیں → **Artifacts** → **DGTllc-upload-key-backup-encrypted** ڈاؤن لوڈ کر کے کمپنی والٹ میں رکھیں (انکرپٹڈ .7z، 7-Zip اور آپ کے بیک اپ پاسورڈ سے کھلتی ہے)۔
5. ٹوکن ڈیلیٹ کریں (Developer settings → Fine-grained tokens → Delete) اور `GH_SECRETS_TOKEN` سیکرٹ بھی ڈیلیٹ کریں۔
* اکتوبر والی پرانی کی (`B:\android-toolchain\keys\dgtllc-upload.jks`) گوگل پلے پر استعمال نہیں ہوئی، اس لیے نئی کی اس کی جگہ لے گی۔ صرف ایک کی استعمال کریں۔

## قدم 7 — چیک: 5 سیکرٹس موجود ہوں
`ANDROID_UPLOAD_KEYSTORE_B64`، `ANDROID_UPLOAD_KEYSTORE_PASSWORD`، `ANDROID_UPLOAD_KEY_ALIAS`، `ANDROID_UPLOAD_KEY_PASSWORD`، `PLAY_SERVICE_ACCOUNT_JSON`۔

## قدم 8 — پہلی فائل ہاتھ سے (ہر ایپ کے لیے ایک بار — گوگل پہلی فائل API سے قبول نہیں کرتا)
1. **Actions → Android Play release → Run workflow** → app `b` · track `internal` · versionName `1.0.0` · upload **no** → Run۔ 10–15 منٹ میں سبز ہوگا۔
2. رن → **Artifacts → DGTllc-B-aab-…** → ڈاؤن لوڈ → unzip → `DGTllc-B-1.0.0-<نمبر>.aab`۔
3. Play Console → **DGT.llc B → Testing → Internal testing**:
   * **Testers** → ای میل لسٹ بنائیں (اپنے ملازمین کے گوگل اکاؤنٹس) → Save۔
   * **Create new release** → سائننگ کا پوچھے تو **Google-generated key** رہنے دیں → `.aab` اپلوڈ → **Next → Save and publish**۔
4. یہی **bs** کے لیے (`DGTllc-BS-…aab` کو **DGT.llc BS** میں)۔
5. ٹیسٹرز opt-in لنک (Testers → Copy link) فون پر کھول کر گوگل پلے سے انسٹال کریں۔

## قدم 9 — اگلے ورژن (خودکار اپلوڈ)
**Actions → Android Play release → Run workflow**: app `b` یا `bs` · track `internal` (یا `closed` / `production`) · versionName مثلاً `1.0.1` · upload **yes** · release_status جب تک ایپ پبلش نہ ہو **draft**، بعد میں **completed** · listing ٹِک۔
versionCode خود بڑھتا ہے۔ **draft** کی صورت میں Play Console → ٹریک → ریلیز → **Review release → Start rollout**۔

## قدم 10 — پروڈکشن
1. Dashboard پر "Set up your app" کے سارے کام مکمل ہوں۔
2. **Internal testing → ریلیز → Promote release → Production** → ممالک منتخب کریں → **Next → Save → Publishing overview → Send for review**۔
3. نئے اکاؤنٹ کا پہلا ریویو 7 دن یا زیادہ لے سکتا ہے۔ منظوری پر ای میل آئے گی۔
4. منظوری کے بعد ERP میں ریویو پاس منسوخ کریں (Super Admin → Mobile Devices → Store review passes) اور ریویوور لاگ اِن بند کریں۔

## اگر رن فیل ہو
| پیغام | حل |
|---|---|
| Missing secret | وہ سیکرٹ شامل کریں (قدم 5–7)۔ |
| keystore could not be opened | کی کے سیکرٹس آپس میں میل نہیں کھاتے — قدم 6 دوبارہ (replace_existing، صرف پہلی اپلوڈ سے پہلے)۔ |
| Package not found | پہلی فائل ہاتھ سے اپلوڈ نہیں ہوئی (قدم 8) یا سروس اکاؤنٹ کو اس ایپ کی اجازت نہیں (قدم 5.5)۔ |
| Only releases with status draft… | release_status **draft** کے ساتھ دوبارہ چلائیں۔ |
| Version code already used | دوبارہ چلائیں (نیا نمبر ملے گا)۔ |
| Privacy policy warning | پرائیویسی پیج 200 نہیں دے رہا — پروڈکشن ڈیپلائمنٹ ضروری ہے۔ |
