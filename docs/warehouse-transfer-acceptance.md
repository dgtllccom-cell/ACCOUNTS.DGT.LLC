# Warehouse transfer acceptance

Use the approved TESTING environment, or a disposable local PostgreSQL database and a development-only login. Do not run fixture transactions on production.

- Start with a posted Local Purchase with one lot of 2,500 cartons and no sales or adjustments. Initial warehouse allocation must be 2,500 cartons, with no new financial posting.
- Retry the same allocation request and try a second direct allocation. They must not create any additional stock. The second path must present the current warehouse and transfer, and offer the movement and correction flows.
- Save an existing Loading entry and confirm it keeps its entry ID and original creation metadata, with no warehouse quantity or voucher change. Its Loading confirmation must not say a transfer succeeded.
- Dispatch 1,000 cartons. Source available must drop to 1,500, in-transit must be 1,000, and destination available must remain zero. Confirm unloading and receipt; source must remain 1,500, in-transit must drop to zero, and destination available must become 1,000.
- Test a mistaken allocation through correction and controlled reversal separately. The original reference, correction reason, authorized actor, timestamps and both movements must remain visible. A correction must not create a truck record or journal voucher.
- Verify the same original bill/lot in Goods Transfer, Warehouse Account and Warehouse Stock registers, the In Transit view, P/S General Transfer Journal and the stock journals. Historical movement quantities must not be treated as current availability. Verify scoped destination staff can reconcile an authorized cross-branch receipt without reading the source branch purchase or unrelated lots; also test an unrelated branch and a user without approval permission.
- Test simultaneous submission and same-key retry from independent connections; verify only one movement and no negative or duplicated stock. The combined available and in-transit total is 2,500 at each point for this fixture.
- Filter movement dates and verify that received/dispatched summarize the period but current on-hand and transit do not change. Show cartons and bags separately in the register and exported/printed copy. Verify business date and labeled time zone are not conflated.
- Capture actual DEV screens and a screen recording using desktop and narrow viewport checks. Review the five UI languages and print/PDF. No production deployment until the release SHA, TESTING evidence, database backup procedure, and release approval are verified.

Run `npm test -- tests/stock/warehouse-register-sql.integration.test.ts` for the account-register route SQL and `node scripts/dev/warehouse-goods-transfer-pglite.mjs` for the warehouse write-state conservation replay. Both use an isolated in-memory PostgreSQL engine with synthetic fixture data. Neither substitutes for authenticated ERP browser evidence.

Warehouse Charges is a separate feature; the mixed-unit stock check does not approve any per-lot allocation of a warehouse-level payment. Do not treat this work as sign-off for charges generation.
