# Learn O Bots Kit & Inventory Management System

A mobile-first Progressive Web App (PWA) for managing robotics inventory, individually tracked physical units, kit templates, physical kit assemblies, project allocations, check-out/check-in transactions, approval requests, QR labels/scanning, CSV import/export, and tamper-resistant audit logs.

---

## Mobile release and Railway deployment

### Local preview

Use the integrated project root with Node 24 and Microsoft Edge. Run these commands on a clean development database.

~~~sh
npm ci
npm run db:seed
npm run build
npm start
~~~

Open http://localhost:4000 with the local demo account **admin@learnobots.local** and **Admin@1234**. The seeder skips databases that already have users. Run `npm run test:all` for the API tests, build and browser tests. On Windows PowerShell, use `npm.cmd` if script execution is restricted.

Below 1024 CSS pixels, Home, Inventory, Scan, Kits and Requests stay at the bottom of authenticated screens. The drawer holds projects and role-specific tools. Desktop keeps the sidebar.

Eligible browsers can offer installation after four seconds on the dashboard. The native prompt requires a tap. Safari on iPhone and iPad shows instructions for Share and Add to Home Screen. Dismissal pauses the card for seven days when local storage is available. Use the production build for the service worker.

### Railway setup

Use the project root containing `Dockerfile`, `railway.json` and `package.json`. One Express process serves the React build and API. SQLite and local uploads make a single instance the simplest deployment.

1. Create a Railway service from the integrated repository. Keep one replica. Attach a persistent volume at **/data** before entering any real data. The Dockerfile selects Node 24 and sets `DB_PATH=/data/inventory.db`, `UPLOAD_DIR=/data/uploads`, `BACKUP_DIR=/data/backups`, `NODE_ENV=production` and `COOKIE_SECURE=true`. Leave `PORT` to Railway.
2. Generate a new secret locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Set `SESSION_SECRET` in Railway variables. Keep .env files and demo databases out of Git.
3. Deploy and generate a public domain. Set `APP_ORIGIN` to your public HTTPS URL. Startup runs migrations. The health check uses `/api/health`. Check the JSON response and load `/login`.
4. For the first administrator, supply `ADMIN_NAME`, `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` as temporary private variables. In a shell on the **running service** run `npm run db:create-admin`. Remove these three variables afterward. Never run `db:seed` here.
5. Sign in, create a disposable item with an image, redeploy and confirm both survive. Verify camera permission and installation on an actual phone. Schedule volume backups and keep an independent copy of database snapshots and uploads off the volume. Test recovery before accepting real inventory.
6. Connect password reset email delivery before a public launch. The backend creates reset tokens but only exposes them during local development and testing. For a pilot, restrict access at the hosting layer and manually review new accounts.

Supabase Postgres would require replacing the SQLite driver, statements, triggers, transaction handling and backup tools. Consider that migration if you need several application instances or a managed database. Plan object storage for shared uploads.

See [Railway volumes](https://docs.railway.com/volumes), [Railway deployment configuration](https://docs.railway.com/config-as-code/reference), [health checks](https://docs.railway.com/deployments/healthchecks) and [Supabase database](https://supabase.com/docs/guides/database/overview).

## 1. Project Overview

Built to replace manual spreadsheets with an audited, concurrency-safe operational platform for **Learn O Bots**:
- **Role-Based Access Control (RBAC)** enforced server-side across four roles: **Admin**, **Staff**, **Manager** (read-only unless granted dual Staff rights), and **Member**.
- **Real-time Inventory Accuracy**: `Available = On-Hand − Allocated`, accounting for active project assignments, kit allocations (without double-counting), and items under repair.
- **Individual Unit & Kit Tracking**: Unique QR codes (`LOB:UNIT:UNT-xxxx` and `LOB:KIT:KIT-xxxx`), printable labels, camera QR scanner + manual lookup fallback, and automated kit completeness checks (`Complete` vs `Missing Parts`).
- **Concurrency-Safe Transactions**: SQLite `BEGIN IMMEDIATE` serialized write transactions + partial unique database indexes guarantee that simultaneous check-out attempts on the same kit or unit allow strictly one winner.
- **Tamper-Resistant Audit Log**: Append-only `audit_logs` table protected by both Express route guards (`403`) and SQLite `BEFORE UPDATE` / `BEFORE DELETE` triggers.
- **Installable PWA with Read-Only Offline Mode**: Caches recently loaded inventory, kits, projects, and assignments per authenticated user; displays an offline banner with last-updated timestamp; disables mutations while offline; auto-refreshes on reconnect; and wipes cached data on logout.

---

## 2. Technology Stack

- **Frontend**: React 19, React Router 7, Tailwind CSS v4, Lucide React, `qrcode`, `jsqr`, Vite 7
- **Backend**: Node.js 24, Express 4, Helmet, Cookie-Parser, Express-Rate-Limit, Multer 2
- **Database**: SQLite via Node.js native `node:sqlite` (`WAL` mode, foreign keys, `BEGIN IMMEDIATE` transactions, DB triggers)
- **Testing**: Vitest + Supertest (API, RBAC, concurrency, audit immutability, CSV) & Playwright (end-to-end browser, PWA offline/online, responsive UI)

---

## 3. Architecture Overview

- **Presentation Layer (`src/`)**: React SPA with `AuthContext` (session lifecycle, inactivity timer, offline cache warm-up/wipe), `NetworkContext` (connectivity detection & auto-reconnect refresh), and `ToastContext`.
- **API & Security Layer (`server/middleware/`, `server/routes/`)**: Cookie-based HTTP-only sessions (`lob_session`), configurable inactivity timeout, CSRF header verification (`X-Requested-With: XMLHttpRequest`), auth rate limiting, magic-byte image upload validation, and role middleware.
- **Business Logic & Data Layer (`server/services/`, `server/db/`)**: Transactional services (`inventory.service.js`, `kit.service.js`, `project.service.js`, `transaction.service.js`, `request.service.js`, `csv.service.js`, `audit.service.js`, `backup.service.js`).

---

## 4. Folder Structure

```text
├── deploy/
│   └── Caddyfile               # Production HTTPS reverse proxy config
├── public/
│   ├── icons/                  # PWA icons (192x192, 512x512, SVG)
│   ├── manifest.webmanifest    # PWA Web App Manifest
│   └── sw.js                   # Service worker (shell precache & offline fallback)
├── scripts/
│   ├── backup.js               # Online SQLite snapshot backup (VACUUM INTO)
│   └── restore.js              # Verified backup restoration script
├── server/
│   ├── config/env.js           # Environment configuration & production checks
│   ├── db/
│   │   ├── connection.js       # SQLite connection, WAL pragmas, BEGIN IMMEDIATE
│   │   ├── migrate.js          # Schema migrations & audit immutability triggers
│   │   ├── create-admin.js     # Initial Admin CLI setup
│   │   └── seed.js             # Sample development dataset
│   ├── middleware/             # Auth, CSRF, rate limiter, upload, error handler
│   ├── routes/                 # REST API routers
│   ├── services/               # Transactional business logic
│   ├── app.js                  # Express app factory
│   └── server.js               # HTTP server + scheduled backup runner
├── src/
│   ├── api/client.js           # Fetch API client
│   ├── components/             # Layout shell, modals, QR scanner/label, badges
│   ├── context/                # Auth, Network/Offline, Toast providers
│   ├── hooks/useCachedQuery.js # Live query + per-user offline cache fallback
│   ├── pages/                  # All 27 application screens
│   └── utils/                  # Per-user offline cache & formatters
├── tests/
│   ├── backend/api.test.js     # Vitest + Supertest integration & concurrency suite
│   └── e2e/app.spec.js         # Playwright E2E, PWA offline & responsive suite
├── .env.example                # Environment variable template
├── package.json
└── vite.config.js
```

---

## 5. Prerequisites

- **Node.js**: v22.13+ or **v24+** (uses native `node:sqlite`)
- **npm**: v10+
- **Browser (for E2E tests)**: Microsoft Edge or Chromium

---

## 6. Installation Steps

Use the integrated branch after all three teammates have pushed their five commits. Earlier feature branches are incomplete.

```bash
git clone https://github.com/mohsinkhuhro/KIT-HELP.git
cd KIT-HELP
npm ci
```

> **Windows Application Control Note**: If your Windows environment enforces Smart App Control / WDAC blocking unsigned `.node` binaries, `package.json` maps `rollup` to `@rollup/wasm-node` via `overrides` so Vite builds without native `.node` addons.

---

## 7. Environment Configuration

Copy `.env.example` to `.env` and configure values:

```bash
cp .env.example .env
```

Key variables:
- `NODE_ENV`: `development` or `production`
- `PORT`: Server port (default `4000`)
- `DB_PATH`: Path to SQLite database file (default `./data/inventory.db`)
- `SESSION_SECRET`: Strong 64-char random secret (required in production)
- `SESSION_INACTIVITY_MINUTES`: Default inactivity timeout (also editable in Admin Settings)
- `COOKIE_SECURE`: Set `true` behind HTTPS in production
- `BACKUP_DIR` / `BACKUP_INTERVAL_HOURS` / `BACKUP_RETENTION_DAYS`: Automated daily backups

---

## 8. Database Setup & Migrations

Run migrations to initialize tables, constraints, partial unique lock indexes, and audit triggers:

```bash
npm run db:migrate
```

*(Optional for development/testing)* Seed sample data including all four user roles, robotics items, kit templates, kits, and an active project:

```bash
npm run db:seed
```

---

## 9. How to Create the First Admin (Production)

Never use demo seed passwords in production. Create the first Admin via CLI:

```bash
ADMIN_NAME="Your Admin Name" ADMIN_EMAIL="admin@yourdomain.org" ADMIN_PASSWORD="StrongPassword123!" npm run db:create-admin
```

---

## 10. Development Commands

Start both the Express API (`:4000`) and Vite dev server (`:5173`) concurrently:

```bash
npm run dev
```

Or run them separately:

```bash
npm run dev:server
npm run dev:client
```

---

## 11. Production Build & Start Commands

Build the optimized frontend bundle (`dist/`) and start the unified production Express server (serves both `/api/*` and the built PWA frontend):

```bash
npm run build
NODE_ENV=production npm start
```

---

## 12. Testing Commands

Run backend unit, RBAC, concurrency, audit immutability, and CSV tests:

```bash
npm test
```

Run full end-to-end browser, PWA offline/online, and responsive Playwright tests (after `npm run build`):

```bash
npm run test:e2e
```

---

## 13. Alternative VM Deployment & HTTPS Steps

PWA installation and camera QR scanning require **HTTPS**.

1. Provision a Linux/Windows VM or container with Node.js 24+.
2. Clone repository and run `npm ci --include=dev` followed by `npm run build`.
3. Create `.env` with `NODE_ENV=production`, `COOKIE_SECURE=true`, and a generated `SESSION_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
4. Run `npm run db:migrate` and create the initial Admin using `npm run db:create-admin`.
5. Run the Node server under a process manager (e.g. `pm2 start server/server.js --name learnobots-inventory` or systemd).
6. Place **Caddy** (recommended, see `deploy/Caddyfile`) or Nginx in front of port `4000` to terminate TLS with automatic Let's Encrypt certificates.

---

## 14. Backup & Recovery Instructions

The running server automatically creates an online snapshot backup every `BACKUP_INTERVAL_HOURS` (default 24h) using SQLite `VACUUM INTO`, and Admin can trigger one anytime from **Settings -> Run Backup Now**.

### Manual Backup

```bash
npm run db:backup
```

### Restore Procedure

1. Stop the running server (`pm2 stop learnobots-inventory` or stop systemd unit).
2. Run the restore script (automatically verifies `PRAGMA integrity_check` and saves a `.bak` safety copy of the current DB before replacing):
   ```bash
   node scripts/restore.js ./backups/inventory-backup-YYYY-MM-DDTHH-MM-SS-SSSZ.db
   ```
3. Start the server again and verify `/api/health` and dashboard counts.
