# Project Progress — MediLedger Pharmacy Management System

_Last updated: 2026-12-26 (MongoDB adapter added)_

## Approved decisions

| Area | Decision |
|---|---|
| Framework | Next.js 16.5 (App Router, Turbopack), TypeScript strict, Tailwind v4, shadcn/ui (Radix), Lucide |
| Rendering | `cacheComponents` **disabled** — every page is per-user and dynamic (auth-gated dashboard on a synchronous local DB) |
| Local DB | SQLite (`better-sqlite3` + Drizzle) at `data/pharmacy.db`, auto-migrated, auto-seeded when empty |
| Cloud DB | MongoDB Atlas via the same repository interfaces (`DB_DRIVER=mongodb`) — official driver, contract-tested against SQLite |
| Units | Stock in base units (tablet, bottle…) + optional pack (e.g. strip of 10); POS sells unit or pack |
| Batches | Batch is the source of truth for stock; automatic **FEFO** allocation; batches with `expiry ≤ today` are unsellable |
| Money | Integer paisa everywhere; BDT default with lakh grouping |
| VAT | Optional % in settings (default 0) |
| Dues | Partial payment only when a customer is attached to the sale |
| Returns | Deferred; schema keeps per-batch sale lines so returns can be added later |
| Invoices | A4 and 80 mm thermal via print CSS |

## Phase checklist

### Phase 1 — Project foundation ✅
- [x] Next.js + TypeScript + Tailwind + shadcn/ui
- [x] Folder structure (`src/server/{db,repositories,services,auth,storage}`, `src/features`, `src/components`)
- [x] Design system (teal/ink identity, light + dark tokens, validated chart palette)
- [x] Collapsible sidebar (icon mode, mobile sheet, persisted), top bar (search ⌘K, notifications, theme, user menu)
- [x] Repository interfaces + SQLite implementation with serialised transactions
- [x] Storage provider interface + local disk provider (Firebase placeholder)
- [x] Auth provider interface + local provider (Firebase placeholder), signed HTTP-only session cookie, proxy + server-side role checks
- [x] Deterministic demo seed (50 products, batches, 90 days of FEFO sales, purchases, expenses)
- [x] Dashboard with live KPIs, charts, alerts, recent sales/activity

### Phase 2 — Core product management 🚧 (code complete, browser QA pending)
- [x] Medicine CRUD with image upload/replace (archive instead of delete when stock history exists)
- [x] Categories (create/edit/delete, delete blocked while in use)
- [x] Search, filter (category/brand/stock/archived), sort, pagination (URL-driven)
- [x] Medicine detail with batches & stock history
- [x] CSV/Excel import (all-or-nothing validation) & export, import templates
- [ ] Manual browser QA of forms and image upload

### Phase 3 — Inventory ✅ (browser click-through QA pending)
- [x] Stock in (new or existing batch; expiry/mfg validation; cost defaults to purchase price)
- [x] Stock out with reasons (damaged, lost, supplier return, internal use…) — conditional decrement, never negative
- [x] Stock adjustment to a physically counted quantity (difference recorded)
- [x] Expired write-off (only for expired batches, removes the full remaining quantity)
- [x] Every change: one transaction → batch update + stock movement (type, qty, balance, reason, user, time) + activity log
- [x] Inventory pages: Stock levels (KPIs, low/out filters), Batches (live/expired/empty), Stock history (type/date/search filters)
- [x] Expiry management: Expired / ≤30 / 31–60 / 61–90 day buckets with value at cost, warnings, write-off
- [x] Stock actions on the medicine detail page
- [x] Service tests on SQLite and MongoDB (stock in/out, adjustment, write-off, expiry buckets)
- [ ] Stock transfer between branches — data model ready (`branchId`, `transfer_in/out` movement types); UI waits for multi-branch support

### Phase 4 — Sales & purchases ✅ (browser click-through QA pending)
- [x] POS: product search, barcode scan (Enter adds exact match), unit/pack selling, quantity limits from live stock
- [x] Item discounts (automatic per medicine), cart discount (amount or %), optional VAT, cash/card/mobile banking
- [x] Customer optional: walk-in, existing customer search, or new customer inline; partial payment → customer due
- [x] Safe sale processing in one transaction: stock check → FEFO allocation (expired excluded) → conditional batch decrements →
      sale + lines + payment + movements → sequential invoice number; any failure rolls back everything
- [x] Server recomputes all prices; POS preview uses the same pricing functions (identical to the paisa)
- [x] Invoice page: A4 and 80 mm thermal layouts, auto-print, batch/expiry optional (settings)
- [x] Sales history (search, payment method, date range, summary) and sale detail (profit hidden from salesman/viewer)
- [x] Purchases: multi-line form (pack/unit, batch, cost, mfg/expiry), discount, upfront payment; batches created or topped up
- [x] Purchase detail with supplier payments; record payments (no overpayment); payment status paid/partial/unpaid
- [x] Suppliers: list with totals/outstanding, add/edit/delete (blocked when purchases exist), detail with history
- [x] Service tests on SQLite and MongoDB (FEFO, rollback, packs, rounding, dues, concurrent checkout, purchases, payments)
- [ ] Sales returns/refunds (deferred by decision)

### Phase 5 — Business management ✅ (browser click-through QA pending)
- [x] Customers: list (search, with-due filter, totals), add/edit, delete blocked when sales exist, detail with history/payments
- [x] Due collection: applied to the oldest unpaid invoices first, cannot exceed the outstanding amount, recorded as a payment
- [x] Expenses: add/edit/delete, category + date filters, totals, 6-month monthly expense report
- [x] Reports (date range + daily/weekly/monthly/yearly where relevant): sales, profit & loss (incl. expenses), medicine sales,
      purchases, stock, expiry, suppliers, customers, expenses — summary cards, trend chart, table
- [x] Export every report as PDF, Excel (.xlsx) and CSV (`/api/reports/export`, permission-checked)
- [x] Activity log page (search, area filter, pagination)
- [x] Service tests on SQLite and MongoDB (due allocation, report totals vs. transactions, guards)

### Owner requests (2026-12-26) ✅
- [x] Product renamed to **MediLedger**
- [x] Barcode scanning hidden (`FEATURES.barcode = false` in `src/lib/features.ts`) — data and code kept; stored barcodes are preserved on save
- [x] Medicine images not used (`FEATURES.productImages = false`) — upload hidden, dosage-form icons shown; Firebase Storage not needed
- [x] POS: search by medicine name, discount defaults to % of product price, large "Customer paid" / "Change to return"
      (e.g. ৳100 − 5% = ৳95, paid ৳200 → change ৳105), "Pay later (full due)", partial payment → due (e.g. bill ৳200, paid ৳120 → ৳80 due)
- [x] **Payment Due** page (`/dues`): every customer who owes money, total, unpaid invoices, age, last payment, collect due; sidebar count
- [x] **Loyal Customers** (`/loyal`): mark customers loyal, their regular medicines (daily dose, days of supply, last given),
      countdown to run-out with progress bars, **Refill due** section (≤ 7 days / finished), "Sell refill" opens the POS pre-filled,
      manual refill recording; POS sales to a loyal customer restart the countdown automatically (days = quantity ÷ daily dose)
- [x] SQLite migration `0001_loyal_customers` (additive), MongoDB collection `regular_medicines` + indexes; contract tests on both (62 tests)

### English / বাংলা ✅ (core screens) · 🚧 (remaining screens)
- [x] Language system (`src/i18n`): cookie-based per browser, EN | বাং switch in the top bar, user menu (mobile) and login page;
      `<html lang>` follows the choice; Noto Sans Bengali font for Bangla text
- [x] Translated: navigation, top bar, login, dashboard (incl. charts), POS, sales list & detail, Payment Due, Loyal Customers,
      customers list, shared badges/pagination/date filter
- [x] Tests: every `t("…")` key exists in English; Bangla has every English key
- [ ] Still English: medicines, categories, inventory, expiry, purchases, suppliers, expenses, reports, activity, invoice print,
      dialog/form internals, and server-side error messages

### Phase 6 — Auth & settings ⏳
- [x] Local authentication with demo accounts
- [ ] User management, profile/password
- [ ] Pharmacy settings

### Phase 7 — Testing & QA ⏳
### Phase 8 — Cloud integration 🚧
- [x] MongoDB repository adapter (`src/server/repositories/mongodb/`) implementing every repository interface
  - string UUID `_id`, integer paisa, same string date formats; `$lookup`/aggregation for stock & totals
  - atomic `findOneAndUpdate` for batch decrements, `$inc` + upsert counters, per-branch settings upsert
  - SQLite foreign-key rules reproduced (category delete nulls medicines; supplier delete refused while purchases exist; FK checks on create)
  - transactions via `ClientSession.withTransaction`, session-bound repositories, nested calls join
  - indexes created idempotently at startup (partial unique indexes for nullable barcode/phone)
- [x] MongoDB demo seed via in-memory SQLite staging + bulk inserts with an `_meta.seed` completion marker
- [x] Demo data never auto-seeded into MongoDB unless `SEED_ON_EMPTY=true`; `npm run db:create-admin` for the first admin
- [x] `npm run db:check` (ping, write/read, transaction commit + rollback in `_connection_test`)
- [x] Contract tests (`npm run test:contract`): repository cases × 2 drivers, inventory, sales/purchase and business service cases × 2 drivers, seed-safety case (57 tests)
- [x] `db:check` against Atlas — all checks OK (2026-12-26)
- [x] SQLite data migrated to Atlas with `npm run db:migrate-to-mongo -- --confirm` — all counts and totals verified (2026-12-26)
- [ ] ⚠️ Atlas now contains the 4 demo accounts with public passwords — replace them with real accounts (user management UI is Phase 6)
- [x] Firebase project created; Admin credentials in `.env.local`; `npm run firebase:check` OK (Auth reachable, no Storage bucket yet) — 2026-12-26
- [x] Firebase web app config (`NEXT_PUBLIC_FIREBASE_*`) in `.env.local`; Email/Password provider enabled; `localhost` authorized
- [x] Firebase Auth adapter (`AUTH_DRIVER=firebase`): browser sign-in with Firebase JS SDK (in-memory persistence) → server verifies
      the ID token (signature, expiry, revocation, auth within 5 min, password provider) → active app user with the same email →
      app session cookie. Local password login refused in Firebase mode. "Forgot password?" via Firebase reset email.
- [x] `npm run firebase:create-user` (and `db:create-admin` in Firebase mode) creates/updates the Firebase login for an app user
- [x] Verified live against the Firebase project with a temporary user (created → signed in → verified → tampered/wrong-password/
      deactivated rejected → deleted) and unit-tested provider rules
- [ ] Phase 6 user management: create/disable users in Firebase too when AUTH_DRIVER=firebase
- [~] Firebase Storage adapter — not needed (owner decided: no medicine images)
- [ ] ⚠️ Rotate the service-account key that was pasted into chat (key id 57ed1c41…)

## Notes for the MongoDB driver
- `withTransaction` may re-run a transaction callback on transient errors. All service callbacks only touch the database.
  Exception: `seedDatabase` keeps in-memory simulation state (PRNG, batch quantities) inside its callback, so it is never
  run inside a MongoDB transaction — MongoDB is seeded through the SQLite staging copy instead.
- Search uses case-insensitive regex (escaped); SQLite `LIKE`/`NOCASE` only fold ASCII, so results can differ for non-ASCII letters.
- Bugs found by the contract tests: category `medicineCount` was always 0 in SQLite (unqualified column in a subquery) — fixed.

## Known limitations (local mode)
- SQLite is a single file for a single server process — not for serverless hosting or many concurrent writers.
- Transactions are serialised in-process (one at a time), which is correct but limits write throughput.
- Dashboard/report aggregation is done in application code over the selected date range; fine for a single pharmacy's volume, should move to database aggregation for very large datasets.
- Uploaded files live in `storage/uploads`; back them up together with `data/`.
