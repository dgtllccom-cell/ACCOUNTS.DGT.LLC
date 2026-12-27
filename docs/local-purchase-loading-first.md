# Local Purchase: loading first, ledger after

Flag: `NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST=true` (build-time, default OFF). With the flag off nothing changes.

Flow for an accepted (submitted), not-yet-posted bill:
1. Bill is editable / removable with no ledger effect (until the first loading entry is confirmed).
2. Transfer & Post (`/local-purchase/transfer`) refuses it (409 `LOADING_FIRST`).
3. Each confirmed loading entry (`/local-purchase/destination-stage`, stage `loading`) posts its share to Roznamcha in the same
   transaction (`lib/services/local-purchase-loading-posting.ts`), source type `local_purchase_loading`, reference `<journal serial>-Lnn`.
   Share = final cost x entry qty / booked qty, or per goods line when the entry sends `lines: [{lineId, quantity}]` (mixed bills).
   The entry that completes the bill posts the exact remainder; the bill then becomes `posted` and its lots are created.
4. A posted entry's quantity / lines are locked. Payment conditions (advance / cash / invoice) still gate loading as before.

Bills already `posted` or carrying a Roznamcha / journal entry are never touched. No migration (state lives in `loading_details.entries[].posting`).
