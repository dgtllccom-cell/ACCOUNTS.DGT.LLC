# Google Play — owner's click-by-click guide (DGT.llc B and DGT.llc BS)

Everything runs in web pages: **Google Play Console**, **Google Cloud Console** and **GitHub**. No Android Studio, no Mac,
no command line. The signed app bundle is built by GitHub Actions. Urdu version: `google-play.ur.md`.

| | DGT.llc B (Business) | DGT.llc BS (Business Shipping) |
|---|---|---|
| Package name (applicationId, cannot change later) | `com.dgtllc.b` | `com.dgtllc.bs` |
| Workflow input `app` | `b` | `bs` |
| Gradle flavor | `business` | `shipping` |
| SDK levels | minSdk 24 (Android 7.0), compileSdk 36, **targetSdk 36 (Android 16)** | same |
| Listing languages | English (en-US, default), Arabic (ar), Urdu (ur), Persian (fa) | same |

* targetSdk 36 meets Google's rule that new apps and updates must target Android 16 (API 36) from 31 Aug 2026.
* Google Play has **no Pashto** store-listing language; Pashto users see the English listing. The app itself still has all five languages.
* The app opens `https://api.dgt.llc` (the Production ERP). Production must have the privacy page and the device-activation
  system live before Google reviews the app.

## What you need ready
* The Google account `play@dgt.llc` (2-step verification on). The person who registers becomes the permanent account owner.
* Company facts — copy exactly from `company-identity.md`: **DAMAAN GENERAL TRADING L.L.C**, D-U-N-S **850005751**,
  **Office No. 201, Al Ras – Deira, Dubai, United Arab Emirates**, phone **+971 54 481 6664**, website **https://dgt.llc**.
* Trade licence (PDF) and the Emirates ID / passport of the person registering.
* A company card for the one-time **USD 25** fee.

---

## Step 1 — Create the Play Console developer account (organisation)
1. Open **https://play.google.com/console/signup** and sign in as `play@dgt.llc`.
2. Choose **An organisation or business** (not "Yourself").
3. Fill in:
   * Developer name (shown on Google Play): `DAMAAN GENERAL TRADING L.L.C`
   * Organisation type: Company / business · Organisation size and phone: +971544816664
   * **D-U-N-S number: `850005751`** — Google reads the name and address from Dun & Bradstreet; they must match.
   * Address: `Office No. 201`, `Al Ras – Deira`, `Dubai`, `United Arab Emirates` (if "–" is refused, type `Al Ras - Deira`)
   * Website: `https://dgt.llc` · Contact e-mail shown to users: `support@dgt.llc` · Contact phone: `+971544816664`
   * About your apps: "2 business apps for our own staff (company ERP), free, no ads".
4. Accept the Developer Distribution Agreement and pay **USD 25** (once, no renewal).

## Step 2 — Verification (you)
1. Play Console asks to verify the **organisation** (D-U-N-S / company documents: upload the trade licence) and the
   **identity** of the person registering (ID photo). Verify the contact e-mail and phone with the codes Google sends.
2. If Google asks you to verify the website `dgt.llc`, follow its link (Google Search Console) — the person who manages the
   dgt.llc domain adds one record.
3. Wait for the approval e-mail (usually a few days; can be longer).

**14-day testing rule:** Google's rule "12 testers for 14 days in closed testing before Production" is for **personal**
accounts created after 13 Nov 2023. You register as an **organisation**, so it should not apply. If Play Console still shows
a "closed test" requirement on the Dashboard, follow it (add 12+ staff e-mails as testers, keep the test running 14 days).

## Step 3 — Create the two apps
Play Console → **Home → Create app**:
1. App name `DGT.llc B` · Default language **English (United States) – en-US** · **App** · **Free** · tick the two declarations → **Create app**.
2. Repeat: `DGT.llc BS`.
The package name is fixed by the first bundle you upload (Step 8): B must get the `b` bundle, BS the `bs` bundle.

## Step 4 — "Set up your app" (Dashboard of each app; do it for both)
Play Console → the app → **Dashboard → Set up your app**. Answers:

**4a. Privacy policy** — `https://api.dgt.llc/legal/privacy` (open it once in the browser first; it must load).

**4b. App access** → *All or some functionality is restricted* → **Add instructions**:
* Name: `Store review` · Username: the reviewer ERP e-mail · Password: the reviewer password (you type it; never send it in chat).
* Any other information (copy, put the review code in place of `<CODE>`):
  > 1. Open the app. The first screen is "Activate this device". Enter any name and phone, the e-mail above as "ERP e-mail
  >    or user code", and `<CODE>` in "Store review code". Tap "Send activation request" — the phone is activated at once.
  > 2. Sign in with the e-mail and password above. This is a read-only review account; it shows no real business data.
* The reviewer login and the review code are made in the ERP by the Super Admin **only after your approval**
  (`reviewer-accounts.md`, option A recommended). Without them Google cannot open the app and will reject it.

**4c. Ads** — *No, my app does not contain ads.*

**4d. Data safety** (from `data-safety.md`):
* Does your app collect or share user data? **Yes**. Is all data encrypted in transit? **Yes**.
* Account creation: users sign in with accounts made **outside the app** by the company administrator (no sign-up in the app).
  Deletion requests: support@dgt.llc (if a URL is required: `https://dgt.llc`).
* Data types, all **collected**, **not shared**, **processed ephemerally: No**, **required**, purpose **App functionality** and
  **Account management** (plus **Fraud prevention, security** for device IDs):
  Personal info → **Name**, **Email address**, **User IDs**, **Phone number** · Photos and videos → **Photos** (optional — only
  when attaching a document) · Files and docs → **Files and docs** · Device or other IDs → **Device or other IDs**.
* Not collected: location, contacts, messages, calendar, health, financial info (the payment data of Google users), web history,
  app activity for analytics/ads. No advertising, no analytics, no data sold.

**4e. Content rating** → Start questionnaire → e-mail `support@dgt.llc` → category **All other app types** →
answer **No** to violence, sexuality, language, controlled substances, gambling, horror; "users can interact / exchange content":
**No** for the public (only company staff see company records — answer Yes if you want to be stricter; it only changes the label);
"shares the user's location": **No**; "digital purchases": **No**; "unrestricted internet / web browser": **No** → Save → Submit.

**4f. Target audience** → **18 and over** only · Appeals to children: **No**.

**4g. News app** → No · **Government app** → No · **Financial features** → *My app doesn't provide any financial features*
(it is a company accounting tool for its own staff, not a bank, payment, loan or investment service) · **Health** → No ·
**COVID-19 / VPN / other declarations** → No.

**4h. Store settings** → Category **Business** · Contact e-mail `support@dgt.llc` · phone `+971544816664` · website `https://dgt.llc`.

**4i. Store listing** — filled automatically by the workflow (Step 9, `listing` ticked): title, short and full description in
en-US / ar / ur / fa, icon 512×512, feature graphic 1024×500, phone and 10-inch tablet screenshots. You can also check it by hand
in **Grow users → Store presence → Main store listing**. Text source: `listing-b.md`, `listing-bs.md`.

## Step 5 — Service account (lets GitHub upload to Google Play)
1. Open **https://console.cloud.google.com** as `play@dgt.llc` → top bar **Select a project → New project** → name `dgt-play-publisher` → Create.
2. **APIs & Services → Library** → search **Google Play Android Developer API** → **Enable**.
3. **IAM & Admin → Service accounts → Create service account** → name `play-uploader` → Create and continue → (no role) → Done.
4. Click the new account → **Keys → Add key → Create new key → JSON → Create**. A `.json` file downloads.
   Copy its e-mail address (ends with `@dgt-play-publisher.iam.gserviceaccount.com`).
5. Play Console (account level, not inside an app) → **Users and permissions → Invite new users** → paste that e-mail →
   **App permissions → Add app** → choose **DGT.llc B** and **DGT.llc BS** → tick **Release apps to testing tracks**,
   **Release to production, exclude devices, and use Play App Signing**, **Manage testing tracks and edit tester lists**,
   **Manage store presence** → **Invite user** → **Send invitation**. (It can take a few hours before it works.)
6. GitHub → repository **ACCOUNTS.DGT.LLC → Settings → Secrets and variables → Actions → New repository secret** →
   Name `PLAY_SERVICE_ACCOUNT_JSON` → Secret: open the `.json` file in Notepad, select all, copy, paste → **Add secret**.
   Then delete the downloaded `.json` file from the computer.

## Step 6 — Upload key (made on GitHub, no computer)
With **Play App Signing** (always on for new apps) Google creates and keeps the real signing key; our key is only the
*upload key*. If it is ever lost, you ask for an upload-key reset in Play Console → **Test and release → App integrity** — the app
is never lost. Use **one** upload key for both apps.
1. Temporary token: github.com → your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
   Generate new token** → Name `upload-key-once` · Expiration **7 days** · Resource owner `dgtllccom-cell` · Repository access
   **Only select repositories → ACCOUNTS.DGT.LLC** · Permissions → Repository permissions → **Secrets: Read and write** (nothing
   else) → **Generate token** → copy it.
2. Repository → Settings → Secrets and variables → Actions → New repository secret → Name `GH_SECRETS_TOKEN` → paste → Add secret.
3. Repository → **Actions → Android make upload key → Run workflow** → branch `main` → **backup_password**: a long password
   that you save in the company password vault → keep **store_in_secrets** ticked → **Run workflow**.
4. When it is green: the 4 secrets `ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`,
   `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` are set. Open the run → **Artifacts** → download
   **DGTllc-upload-key-backup-encrypted** into the company vault (encrypted .7z; opens with 7-Zip and your backup password).
5. Delete the token (Developer settings → Fine-grained tokens → Delete) and the `GH_SECRETS_TOKEN` secret. Optionally delete the run.
* The old key from October (`B:\android-toolchain\keys\dgtllc-upload.jks`) has not been used on Google Play (the Play account did not exist yet), so the new key
  replaces it. If you prefer the old key, a developer can put it in the 4 secrets instead — but use only one.
* The workflow refuses to overwrite an existing key unless you tick **replace_existing** (only before the first Play upload).

## Step 7 — Check: 5 secrets present
Settings → Secrets and variables → Actions must list: `ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`,
`ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`.

## Step 8 — First bundle (by hand, once per app — Google does not accept the very first bundle through the API)
1. Repository → **Actions → Android Play release → Run workflow** → app `b` · track `internal` · versionName `1.0.0` ·
   upload **no** → **Run workflow**. Wait ~10–15 minutes until green.
2. Open the run → **Artifacts → DGTllc-B-aab-…** → download → unzip → you get `DGTllc-B-1.0.0-<number>.aab`.
3. Play Console → **DGT.llc B → Test and release → Testing → Internal testing**:
   * **Testers** tab → Create e-mail list (your staff Gmail/Google accounts) → Save.
   * **Create new release** → if asked about app signing, keep **Google-generated key (recommended)** → upload the `.aab` →
     release notes are optional → **Next → Save and publish** (internal testing).
4. Repeat for **bs** (`DGTllc-BS-…aab` into **DGT.llc BS**).
5. Testers open the opt-in link (Internal testing → Testers → "Copy link") on their phones and install from Google Play.

## Step 9 — Every later version (automatic upload)
Actions → **Android Play release → Run workflow**:
* app `b` or `bs` · track `internal` (or `closed`, or `production`) · versionName e.g. `1.0.1` · upload **yes** ·
  release_status **draft** while the app has never been published (Google refuses anything else), later **completed** ·
  listing ticked to (re)upload texts, icon, feature graphic and screenshots.
* versionCode is automatic (10000 + run number × 10 + attempt), so it always grows.
* With **draft**, open Play Console → the track → the draft release → **Review release → Start rollout**.

## Step 10 — Go to Production
1. Dashboard of the app must show every "Set up your app" task done (Step 4) and the listing complete.
2. **Test and release → Testing → Internal testing → the release → Promote release → Production** (or run the workflow with
   track `production`) → countries: all, or UAE + the countries you work in → **Next → Save → Go to Publishing overview →
   Send for review**.
3. First review of a new developer account can take up to 7 days or more. You get an e-mail when it is approved.
4. After approval: revoke the reviewer pass in the ERP (Super Admin → Mobile Devices → Store review passes) and disable the
   reviewer login when all stores are done.

## If a run fails — what the red message means
| Message | Fix |
|---|---|
| Missing secret … | Add that secret (Step 5–7). |
| Upload key: keystore could not be opened | The 3 key secrets do not belong together — re-run Step 6 with replace_existing (only before the first Play upload). |
| PLAY_SERVICE_ACCOUNT_JSON must be the whole JSON | Paste the full file content, from `{` to `}`. |
| Package not found: com.dgtllc.b | The first bundle was not uploaded by hand yet (Step 8), or the service account was not invited for this app (Step 5.5). |
| Only releases with status draft may be created on draft app | Run again with release_status **draft**. |
| Version code … has already been used | Run again (the new run gets a higher number). |
| Privacy policy warning | `https://api.dgt.llc/legal/privacy` does not answer 200 — needs the Production deployment. |

## Not covered here
* **Samsung Galaxy Store** needs the same signed build (or an APK); not part of this workflow.
* **Push notifications** on Android need a Firebase `google-services.json`; until then Android push is off (no crash — the app skips it).
