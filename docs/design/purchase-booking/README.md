# Purchase Booking: five-step design reference

Open `step-1.html` and use the step navigation. These five HTML pages are static visual references with synthetic data. Sample edits stay in browser-tab storage; this preview cannot accept, transfer, or post a real bill. The existing ERP route remains the source for live data and actions.

## Release verification

1. On signed-in DEV, open the existing Purchase Booking route, create a synthetic draft and save/reopen each of Steps 1–3 independently. Check desktop, iPhone, Samsung and iPad, with English, Urdu, Arabic, Farsi, and Pashto including RTL. Confirm the goods table scrolls inside its panel on narrow widths.
2. Step 4: confirm loading and receiving, payment and goods facts are from the selected booking. Save each set of remarks and the full report, reopen, and compare with the Step 5 and Print/PDF views. Posted bills stay read-only.
3. Step 5: an edit-only record must not show Verified. A record without a posted voucher must not show a successful transfer or borrow the bill creator as transfer actor. Compare a posted synthetic test record's DR/CR serials and transfer timestamps to Roznamcha. Check divide and multiply currency cases.
4. Require passing CI, then signed-in DEV acceptance before a distinct production promotion. Confirm backup using the EPS gate and verify the serving SHA and BUILD_ID separately. Do not post or alter a real bill to validate this change.
