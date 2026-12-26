# MediLedger — Pharmacy Management System

Inventory with batch-level expiry tracking, FEFO point of sale, purchases, suppliers, customers, expenses and reports.
Built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4 and shadcn/ui.

Progress and decisions: see [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## Quick start (local, no accounts or keys needed)

```bash
npm install
npm run dev
```

Open http://localhost:3000. On first start the app creates `data/pharmacy.db` (SQLite) and loads demo data.

| Role | Email | Password |
|---|---|---|
| Admin | admin@pharmacy.local | Admin@123 |
| Manager | manager@pharmacy.local | Manager@123 |
| Salesman | sales@pharmacy.local | Sales@123 |
| Viewer | viewer@pharmacy.local | Viewer@123 |

These demo accounts exist only in the local SQLite database and are listed on the login page in development builds.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` · `npm run lint` | TypeScript and ESLint |
| `npm run test:contract` | Repository contract tests — same cases against SQLite and an in-memory MongoDB replica set |
| `npm run db:reset` | Delete `data/pharmacy.db` and re-seed demo data (stop the dev server first) |
| `npm run db:generate` | Generate a SQL migration after changing `src/server/db/schema.ts` |
| `npm run db:check` | Check the MongoDB connection from `.env.local` (sign-in, ping, write/read, transaction commit + rollback) |
| `npm run db:migrate-to-mongo -- --confirm` | Copy `data/pharmacy.db` into an **empty** MongoDB database (snapshot read, counts + totals verified). Without `--confirm` it is a dry run |
| `npm run firebase:create-user -- --email you@example.com` | Give an existing app user a Firebase sign-in (or reset its password) — hidden password prompt |
| `npm run firebase:check` | Read-only check of the Firebase Admin credentials, Authentication and Storage bucket from `.env.local` |
| `npm run db:create-admin -- --email you@example.com --name "Your Name"` | Create an admin account; password is typed at a hidden prompt (or `ADMIN_PASSWORD` env for non-interactive shells) |

## Architecture

```
src/
  app/                    routes (App Router): (dashboard)/…, login, api/
  components/             ui (shadcn), layout (sidebar/topbar), shared
  features/<module>/      module UI, server actions and Zod schemas
  server/
    container.ts          picks implementations from env (DB/AUTH/STORAGE_DRIVER)
    repositories/types.ts repository interfaces (the only DB contract services use)
    repositories/local/   SQLite implementation (better-sqlite3 + Drizzle)
    repositories/mongodb/ MongoDB implementation (official driver, no Mongoose)
    services/             business rules (pricing, FEFO, stock, numbering…)
    auth/ storage/ db/    providers, session, schema/migrations/seed
```

Money is stored as integer paisa, quantities in base units, timestamps as ISO UTC strings and calendar dates as `YYYY-MM-DD`.

## Switching to MongoDB Atlas

1. In `.env.local` set `MONGODB_URI` (with the real, URL-encoded password) and `MONGODB_DB=pharmacy`.
2. `npm run db:check` — every line must say `OK`.
3. Create your admin: `npm run db:create-admin -- --email you@example.com --name "Your Name"` (with `DB_DRIVER=mongodb` set in `.env.local`, or prefix the command with it).
   Alternatively, for a demo database, set `SEED_ON_EMPTY=true` once; the demo accounts (public passwords above) will be created.
4. Set `DB_DRIVER=mongodb` in `.env.local` and restart `npm run dev`.

Collections and indexes are created automatically at startup. Existing SQLite data is only copied when you run `npm run db:migrate-to-mongo -- --confirm`.

## Switching sign-in to Firebase Authentication

1. Put the Firebase web config (`NEXT_PUBLIC_FIREBASE_*`) and Admin credentials (`FIREBASE_*`) in `.env.local` — see `.env.example`. Run `npm run firebase:check`.
2. Make sure Email/Password is enabled in Firebase → Authentication → Sign-in method.
3. For each person who should sign in: `npm run firebase:create-user -- --email them@example.com` (the user must already exist in the app; their role comes from the app).
4. Set `AUTH_DRIVER=firebase` in `.env.local` and restart. The login page now signs in through Firebase, with "Forgot password?" by email.

How it works: the browser proves the password to Firebase and sends a fresh ID token; the server verifies it with the Admin SDK (signature, expiry, revocation, sign-in within 5 minutes), requires an **active** app user with the same email, and issues the app's own HTTP-only session cookie. Local password login is refused while Firebase mode is on.

## Limitations of local mode

- SQLite is one file for one server process — not suitable for serverless hosting or many concurrent writers.
- Local transactions are serialised in-process.
- Uploaded images live in `storage/uploads/` — back it up together with `data/`.
- Authentication is local by default (bcrypt + signed HTTP-only cookie); Firebase Authentication is available with `AUTH_DRIVER=firebase`. The Firebase Storage adapter is not implemented yet.
- Not production-hardened yet: no deployment security review, rate limiting is in-memory only.
