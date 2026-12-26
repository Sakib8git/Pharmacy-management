# Project Progress — Nirapod Pharmacy Management System

_Last updated: 2026-12-26_

## Approved decisions

| Area | Decision |
|---|---|
| Framework | Next.js 16.5 (App Router, Turbopack), TypeScript strict, Tailwind v4, shadcn/ui (Radix), Lucide |
| Rendering | `cacheComponents` **disabled** — every page is per-user and dynamic (auth-gated dashboard on a synchronous local DB) |
| Local DB | SQLite (`better-sqlite3` + Drizzle) at `data/pharmacy.db`, auto-migrated, auto-seeded when empty |
| Cloud DB | MongoDB Atlas via the same repository interfaces (`DB_DRIVER=mongodb`) — adapter pending |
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

### Phase 2 — Core product management ⏳
- [ ] Medicine CRUD with image upload/replace
- [ ] Categories
- [ ] Search, filter (category/brand/stock), sort, pagination
- [ ] Medicine detail with batches & stock history
- [ ] CSV/Excel import & export

### Phase 3 — Inventory ⏳
- [ ] Stock in / stock out / adjustment with reasons
- [ ] Stock history
- [ ] Low/out-of-stock views, expiry tracker (expired, 30/60/90 days)

### Phase 4 — Sales & purchases ⏳
- [ ] POS (search, barcode, unit/pack, discounts, VAT, payment methods, customer, due)
- [ ] Safe sale processing (transaction, FEFO, invoice numbers)
- [ ] Invoice view + print (A4/thermal), sales history
- [ ] Purchases (multi-line, batches, payment status), suppliers

### Phase 5 — Business management ⏳
- [ ] Customers & due collection
- [ ] Expenses
- [ ] Reports (daily/weekly/monthly/yearly sales, purchase, profit, stock, expiry, supplier, customer) + CSV/Excel/PDF
- [ ] Activity log

### Phase 6 — Auth & settings ⏳
- [x] Local authentication with demo accounts
- [ ] User management, profile/password
- [ ] Pharmacy settings

### Phase 7 — Testing & QA ⏳
### Phase 8 — Cloud integration ⏳
- [ ] MongoDB repository adapter (user is provisioning Atlas)
- [ ] Firebase Auth / Storage adapters

## Known limitations (local mode)
- SQLite is a single file for a single server process — not for serverless hosting or many concurrent writers.
- Transactions are serialised in-process (one at a time), which is correct but limits write throughput.
- Dashboard/report aggregation is done in application code over the selected date range; fine for a single pharmacy's volume, should move to database aggregation for very large datasets.
- Uploaded files live in `storage/uploads`; back them up together with `data/`.
