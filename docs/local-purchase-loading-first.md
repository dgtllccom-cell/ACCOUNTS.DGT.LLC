# Local Purchase: loading first, Transfer & Post after

Flag: `NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST=true` (build-time, default OFF). With the flag off nothing changes.
Only bills with status `accepted` and no Roznamcha / journal entry follow this flow. Posted bills are never touched. No migration.

## Flow
1. **Submit** the bill (accepted). No ledger effect.
2. **Loading** (`/local-purchase/destination-stage`): entries only record what was really loaded (booked 10,000 cartons; entries 2,000, 1,000 ...).
   Entries NEVER post. Payment conditions (advance / cash / invoice) still gate loading as before. Until Transfer the bill is
   editable and removable (edits keep the loading records); only a posted batch locks it.
3. **Transfer & Post** (`/local-purchase/transfer`) is the only posting action. It is refused with `NOT_LOADED` if nothing is loaded.
   - loaded == booked and nothing posted before: ONE bill, ONE DR/CR for the full amount (the existing posting). Entries are then locked.
   - loaded < booked (e.g. 3,000 and 4,000 of 10,000): one **sub-bill per loaded batch** (one batch = one loading entry), posted to
     Roznamcha as its own DR/CR for that batch's value. The ledger shows the same split.
4. The unloaded remainder stays open on the parent (status `accepted`, not posted). Later loadings are transferred later as further sub-bills.
   The batch that brings the loaded quantity up to the booked quantity posts the exact remainder, so all sub-bills add up to the bill
   to the cent, and the parent then becomes `posted` (lots created once).

## Sub-bills
- Serial: `<parent journal serial>-<n>`, e.g. `LP-JRN-00000008-1`, `-2`, in the order they are transferred.
- Value: final cost x batch qty / booked qty; for mixed bills a batch may send `lines: [{lineId, quantity}]` and each line posts at its
  own price (scaled to the final cost). Per-line overloading is refused.
- Stored in `local_purchases.loading_details.subBills` and on the entry (`posting`); Roznamcha entries use source type
  `local_purchase_sub_bill` and reference = the sub-bill serial. No new table (see "Open points").
- Idempotent: only entries without a posting are processed; an existing Roznamcha entry for a serial is reused; a posted batch's
  quantity / lines cannot be changed (409 `ENTRY_POSTED`).
