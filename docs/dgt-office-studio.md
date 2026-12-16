# DGT Office Studio (Stage 1)

Inside the ERP: `/dashboard/office-studio`. Menu: DGT Office Studio. Access: `documents:read` or `reports:read`.

| Page | Code | Does |
| --- | --- | --- |
| `/templates` | `lib/print-templates/`, `features/office-studio/components/template-studio.tsx` | 53 documents, 21 paper sizes plus own size, upright or wide, 10 designs, 5 languages, real pages, print or save as PDF |
| `/pdf` | `lib/pdf/pdf-tools.ts`, `pdf-tool.tsx` | Merge, take out pages, turn, reorder, remove, page numbers, stamp. Files stay on the device |
| `/labels` | `lib/barcodes/barcode-types.ts`, `label-tool.tsx` | 11 code types with check digits, 1 to 24 labels on a sheet, serial numbers, cutting marks |

No database table, migration or API route is added. Nothing is written to accounts, stock, payments or email.

## Whose name is printed

No company name is built into the program. Order: what the user typed under My company (kept on the device), then the login's own branch from the ERP branding records, then nothing. An ERP record passed as `document` always prints its own company.

Words: `ostudio.*` (screens) and `printdoc.*` (paper) in `lib/i18n/ui.ts`.

## Print an ERP record with a template

```tsx
<TemplateStudio document={{
  kind: "sales-invoice", company, number: bill.billNo, date: bill.date,
  parties: [{ role: "Customer", lines: [bill.customerName] }],
  rows: bill.items.map((x, i) => ({ sn: String(i + 1), description: x.name, qty: x.qtyText, unit: x.unit, price: x.rateText, amount: x.amountText })),
  totals: [{ label: "Total", value: bill.totalText, strong: true }],
}} />
```

Pass text that the ERP has already formatted. The print code never calculates or rounds.

- Add a document: one line in `lib/print-templates/documents.ts` and `printdoc.t_<id>` in the dictionary. Add a design: one entry in `designs.ts` and `printdoc.d_<id>`. Add a paper: one entry in `paper.ts`.
- Sample content always prints with a SAMPLE mark.
- "Keep these settings" is stored on the device, not in the database.

## Changed behaviour

`openBarcodeLabelPrint` now prints real EAN-13 and UPC-A codes. A product whose stored number is not a valid EAN or UPC gets no label, and the sheet says how many were left out.

## Not built yet

Existing ERP bills and reports still use their current print; they are not connected to these templates yet. Also open: templates saved for a whole branch, QR document verification, Word and spreadsheet editors, office scanners, customer licences.

New packages: `bwip-js` (MIT), `pdf-lib` (MIT), `pdfjs-dist` (Apache 2.0, already installed through `pdf-parse`).

## Design of each ERP form

Every print goes through the shared preview (`components/ui/pdf-preview-modal.tsx`). Its **Design** button changes the look of that one form.

- `lib/print-templates/form-design.ts`: adds a stylesheet to the finished document; words and figures are never touched. `formKeyOf` names the form (screen + title without numbers, the same in five languages, or `templateKey`).
- Order: kept on this device, kept for everyone, kept for all forms (`*`), the form's own look. Without a choice the document is exactly as before.
- For everyone: `app_settings` key `print_form_designs` through `/api/erp/settings/print-designs` (read: any login, change: Super Admin). No migration.
- Two-page legal contracts, two-copy payment vouchers and linked payment statements have a fixed page and keep it.
- New screens print with `printStore.openPrint(html, title, { lang, templateKey })` or `printScreen()`; do not call `window.print()`.

## Table columns, and Purchase / Sales documents

- `lib/print-templates/form-columns.ts` leaves out or adds columns in the print copy of any form. A heading is matched by meaning (`sameHeading`), so a hidden column stays hidden in all five languages. An added column is empty.
- Purchase and Sales documents open on template `dgt_office` (`lib/reports/invoice-templates/office.ts`), with one design per document type (`invoice|sales_invoice`, ...). The older templates are no longer offered, but their code must stay: a QR code printed on an earlier invoice still opens that invoice with them.
- The public page behind the QR code leaves hidden columns out of the HTML itself (`finalColumns`).
