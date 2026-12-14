# Sales Booking redesign: Plan B

## Release order

Prepare Sales Booking in parallel. Implement and release it after the pending Purchase Booking work, rather than mixing the releases. This design brief changes no runtime behavior. The existing Sales Booking register owns `/dashboard/sales/new-sales-booking-order` and embeds `SalesOrderWizard`. Extend its five step components in place; do not create a duplicate route, order table, or transfer endpoint. Keep the Local Sales entry mode and register intact.

## Five reference screens

| Step | Entry / actions panel | Main content |
| --- | --- | --- |
| 1. Booking | Customer and Sales accounts, notify party/broker when applicable, payment condition, currencies with Multiply/Divide, loading type, and booking remarks | Compact bill/branch and account cards, goods table, and loading, payment, and goods summaries |
| 2. Goods | From Stock or Direct Entry; for stock show source, warehouse and lot before item specifications, packing, unit, quantity and price | Real selected-lot available/sold/balance, editable goods table, totals by unit and currency, and saved goods remarks |
| 3. Shipping & Payment | Keep shipping and payment as two clearly labelled sections. Use the existing location picker, route type, dates, payment terms and due dates | Booking and account cards, lot-wise goods table, loading/receiving details, payment summary, and goods totals |
| 4. Reports | Back, save/review actions, and actual transfer status and action history | Three saved remarks sections (loading, payment, goods), goods table, and full contract/sales report. View, Print and PDF use existing document flow. Reviewing or editing must not post |
| 5. Final Voucher & Transfer | Dark checklist and transfer panel, using actual readiness; keep existing explicit confirmation | Read-only voucher with company/branch, account cards, goods/currency tables, three summaries and journal narration. Preview/Print/PDF use canonical output. Display transfer evidence only after the server confirms it |

## Boundaries and reference discrepancies

- The references disagree on DR/CR labels between steps. Keep the existing Sales posting mapping and verify a synthetic customer-debit and sales-credit voucher before selecting account headings. Do not derive posting direction from the pictures.
- Do not copy the sample transaction, accounts, address, QR, dates or figures. For example, 450 × USD 18.25 gives USD 8,212.50; 4,500 kg × USD 18.25/kg does not. At ×3.682, USD 8,212.50 converts to AED 30,238.43 before any other explicitly stored charges or rounding rules. Show amounts, price basis, exchange operator and balances from the existing calculation and lot services.
- “Transferred,” Roznamcha serials, actor, time, and stock status require durable results. Do not use payment completion, another order's status, or mock badges as proof. Do not display a decorative QR as a verification code.
- Desktop: compact left entry/actions panel, right summary/report panels. Phone: stack panels in reading order, use 44 px touch controls and keep wide goods tables scrolling inside their panels. Verify English, Urdu, Arabic, Farsi and Pashto with RTL; no Hindi.

## Signed-in TESTING acceptance

Save and reopen each of Steps 1–4 independently; Next must not post. Verify From Stock and Direct Entry, partial lot sale and oversell refusal, multiple units without misleading totals, Multiply and Divide, persistence of remarks, and both payment and transfer read-only states on Step 5. Confirm one synthetic posting has the correct account sides and stock handling; repeated confirmation must not duplicate a voucher. Check reopened posted and unposted books, A4 PDF, desktop, iPhone, Samsung and iPad. Do not alter real orders or stock during verification.
