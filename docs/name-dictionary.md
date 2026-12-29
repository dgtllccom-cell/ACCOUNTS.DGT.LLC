# Central Master Name Dictionary (EN / UR / FA / AR / PS)

Owner spec 29 Dec 2026. ONE dictionary + ONE service for every name field in the ERP. No per-module dictionaries.

## Pieces

| Piece | Role |
|---|---|
| `supabase/migrations/20261308_name_dictionary.sql` | `name_dictionary_components` (type, 5 spellings, match keys, variants, status), `name_dictionary_audit`, `name_dictionary_import_runs`. Structure only, no rows. |
| `lib/name-dictionary/normalize.ts` | match keys: Latin folding; Arabic-script folding (ی/ي/ى/ې/ۍ/ے, ک/ك, گ/ګ, ه/ہ/ھ/ة, ٹ/ټ, ڈ/ډ, ڑ/ړ, ن/ں/ڼ, ش/ښ, ژ/ږ, ز/ځ, س/څ, hamza forms, harakat, tatweel, ZWNJ) |
| `lib/name-dictionary/engine.ts` | lookup in any of the 5 languages, greedy multi-word component matching, composition ("Haji Najeebullah Popalzai"), ambiguity, transliteration suggestions (needs_review) |
| `lib/name-dictionary/import.ts` + `apply-import.ts` | file validation + idempotent import plan / apply |
| `lib/name-dictionary/coverage.ts` | lookup-examples coverage harness (no records created) |
| `lib/services/name-dictionary-service.ts` | server service: lookup, propose, approve/reject, import, `saveRecordNames` → `record_translations` |
| `app/api/erp/name-dictionary/{lookup,components,components/[id],import}` | API |
| `components/erp/five-language-name-input.tsx` | the shared form helper (under the form's own name field) |
| `/dashboard/settings/name-dictionary` | review / approve / reject, test lookup, import file |

## Rules

- Only `approved` entries auto-fill. Review candidates (`needs_review`, `owner_confirmation`) are found and shown
  ("found but not yet verified") and fill the other languages only when the user clicks "Use this name"; the record's
  names then stay `needs_review` (not displayed as approved) — unverified spellings are never marked approved.
- An exact spelling beats a folded match ("Haji" typed in English is Haji, not Hajji); otherwise several candidates = choice.
- An ambiguous match is never chosen silently (the user picks). Identical 5-language spellings (e.g. "Khan" title and family) are not ambiguous.
- Unknown names: transliteration suggestion, marked "Needs verification"; on save the unknown parts are proposed to the dictionary as `needs_review` and the record's names are stored as `needs_review` (not displayed; the saved name is shown).
- Approved dictionary entries are never overwritten by an import (different spellings → conflict report; new spellings → added as variants). Approved record names are never overwritten automatically.
- One row per source `component_id` (stable key; re-import matches on it); one APPROVED row per (type, English key).
  The same Arabic-script spelling may belong to several approved names (Ahmedova / Akhmetova → احمد اوفہ): that is an
  ambiguity the user resolves at entry time, and the validator flags it for the reviewer.
- A reviewer's edit / rejection is never undone by a re-import; unreviewed entries are refreshed from a corrected file.
- Owner-confirmation entries are never bulk-approved.
- Validator flags (stored in `review_reasons`, shown on the review screen): `duplicate_en:<id>`, `same_<lang>_as:<id>`,
  `same_en_different_<lang>:<id>`, `missing_<lang>`, `wrong_script_<lang>`, `warn:ar_non_arabic_letters` (Arabic with
  پ چ ژ گ ک ی … — گ→ج / غ is valid Arabic), `warn:ur_pashto_letters`, `warn:fa_urdu_pashto_letters`, `warn:ps_urdu_letters`.
- The record's saved (legal) name is never changed; the five names are stored in `record_translations` (source `manual`, status `verified`, engine `name_dictionary`) and every report / picker already shows them for the active language.

## Where it is used

- Person Master form (`features/customers/components/customer-form.tsx`): customers, suppliers, brokers / agents, employees (employees are Person Master records), truck owners/drivers — first, last and business name → `customers.customer_name`.
- Account creation / edit (`features/accounts/components/new-account-setup.tsx`): account name (incl. employee accounts) → `enterprise_accounts.name` + `ledgers.name`.
- Bookings, payments / receipts, shipping / transport, ledger and transaction reports pick existing parties / accounts and display their stored five names through the existing central resolvers (`lib/i18n/customer-name.ts`, `lib/i18n/localize-records.ts`).

## Import file layout

Header names are case-insensitive; aliases in `lib/name-dictionary/import.ts`.

| Column | Required | Notes |
|---|---|---|
| `component_id` | recommended | stable external key (PN-00001, INT-00943) |
| `group` | no | naming-pattern group (Previous Pashtun list, Sikh name patterns …) — a label only; nothing is inferred from it |
| `component_type` | yes | given / title / tribe / family / place / profession / descriptor ("given name", "family name", "family name pattern", "tribe / clan", "unconfirmed clan / family spelling" → tribe, "title / honorific", "region / nationality descriptor" → descriptor, "occupation / role" → profession, "name element" → unclassified) |
| `en` `ur` `fa` `ar` `ps` | yes | EN must be Latin; UR/FA/AR/PS must be Arabic script. Missing / wrong-script → imported as needs_review with reasons |
| `variants_en` … `variants_ps` | no | approved alternative spellings, separated by `;` `|` or `،` |
| `status` | no | approved / needs_review / owner_confirmation / rejected. Without a status column rows are needs_review unless `--approve-valid` |
| `source_type`, `notes` | no | kept for the reviewer |

The owner's `.xlsx` ("Name components" sheet, header on row 5) and `.csv` give identical results; the reader skips title rows
and reads workbooks exceljs cannot open (non-standard zip order) with a built-in fallback.

```
npm run names:import -- <file.xlsx|csv>                       # dry run (TESTING DB only)
npm run names:import -- <file> --commit [--approve-valid]     # apply; re-run = no changes
npm run names:coverage -- --components=<file> --examples=<DGT_International_Lookup_Examples.csv>
npm run names:coverage -- --from-db --examples=<file>
npm run names:coverage -- --components=<file> --examples=<file> --assume-approved   # what auto-fills once approved
```

The lookup-examples file (`lookup_en … lookup_ps` or `en … ps` columns; " | " separates name | place | role, each a
separate lookup; optional `input` + `input_lang`) is used only for coverage: every example is
looked up from each of its five languages and compared with the expected five forms. It never creates records.
Test fixtures in `tests/fixtures/name-dictionary/TEST-ONLY-*` are for unit tests only — never import them into a real database.
