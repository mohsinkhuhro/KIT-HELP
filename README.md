# KIT-HELP — Learn O Bots Kit & Inventory Management System

A mobile-first Progressive Web App (PWA) for managing robotics inventory, individually tracked physical units, kit templates, physical kit assemblies, project allocations, check-out/check-in transactions, approval requests, QR labels/scanning, CSV import/export, and tamper-resistant audit logs.

---

## Mobile release and Railway deployment

### Local preview

Use Node 24 in the project root on the main branch. Run these commands on a clean development database.

~~~sh
npm ci
npm run db:seed
npm run build
npm start
~~~

Open http://localhost:4000 with the local demo account **admin@learnobots.local** and **Admin@1234**. The seeder skips databases that already have users. If you set `ADMIN_PASSWORD` before seeding, use that password for the demo administrator. Run `npm run test:all` for the API tests, build and browser tests. On Windows PowerShell, use `npm.cmd` if script execution is restricted.

Below 1024 CSS pixels, Home, Inventory, Scan, Kits and Requests stay at the bottom of authenticated screens. The drawer holds projects and role-specific tools. Desktop keeps the sidebar.

Eligible browsers can offer installation after four seconds on the dashboard. The native prompt requires a tap. Safari on iPhone and iPad shows instructions for Share and Add to Home Screen. Dismissal pauses the card for seven days when local storage is available. Use the production build for the service worker.

### Railway setup

Use the project root containing `Dockerfile`, `railway.json` and `package.json`. One Express process serves the React build and API. SQLite and local uploads make a single instance the simplest deployment.

1. Connect the main branch to one Railway service. Keep one replica. Attach a persistent volume at **/data** before entering any real data. The Dockerfile selects Node 24 and sets `DB_PATH=/data/inventory.db`, `UPLOAD_DIR=/data/uploads`, `BACKUP_DIR=/data/backups`, `NODE_ENV=production` and `COOKIE_SECURE=true`. Leave `PORT` to Railway.
2. Generate a new secret locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Set `SESSION_SECRET` in Railway variables. Keep .env files and demo databases out of Git.
3. Deploy and generate a public domain. Set `APP_ORIGIN` to your public HTTPS URL. Startup runs migrations. The health check uses `/api/health`. Check the JSON response and load `/login`.
4. For the first administrator, supply `ADMIN_NAME`, `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` as temporary private variables. In a shell on the **running service** run `npm run db:create-admin`. Remove these three variables afterward. The demo seed command is disabled in production.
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
- **Testing**: Vitest 5.1.2 + Supertest (API, RBAC, concurrency, audit immutability, CSV) & Playwright (end-to-end browser, PWA offline/online, responsive UI)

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
│   ├── pages/                  # 26 page files (27 application screens)
│   └── utils/                  # Per-user offline cache & formatters
├── tests/
│   ├── backend/api.test.js     # Vitest + Supertest integration & concurrency suite
│   └── e2e/
│       ├── app.spec.js         # Playwright E2E, PWA offline & responsive suite
│       └── test-server.js      # Isolated temporary-DB server for E2E tests
├── .env.example                # Environment variable template
├── index.html                  # HTML entry point & PWA metadata
├── package.json
├── package-lock.json
├── playwright.config.js        # Playwright E2E configuration
├── vite.config.js              # Vite build & API proxy configuration
└── vitest.config.js            # Vitest backend test configuration
```

---

## 5. Prerequisites

- **Node.js**: v24+ recommended (uses native `node:sqlite`)
- **npm**: v10+
- **Browser (for E2E tests)**: Microsoft Edge or Chromium

---

## 6. Installation Steps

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
- `APP_ORIGIN`: Allowed application origin (default `http://localhost:5173`)
- `DB_PATH`: Path to SQLite database file (default `./data/inventory.db`)
- `UPLOAD_DIR`: Directory for uploaded item images (default `./uploads`)
- `SESSION_SECRET`: Use a random value of at least 32 characters in production. Avoid the placeholder `change-me`.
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

Set ADMIN_NAME, ADMIN_EMAIL and a unique ADMIN_PASSWORD in the service environment. On the running service, create the first administrator with a new email address. Remove the temporary values after setup.

```bash
npm run db:create-admin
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

## 11. Production build

Run these commands from the repository root on the build machine. Vite and Tailwind are development dependencies, so keep them installed until the build finishes.

If your local `.env` sets `NODE_ENV=development`, set `NODE_ENV=production` for the release build to avoid including the development version of React. In PowerShell use `$env:NODE_ENV = "production"` for the build session. On Linux or macOS use `NODE_ENV=production npm run build` for the build step.

```sh
npm ci --include=dev
npm run build
```

Check that `dist/index.html` exists. Keep the entire `dist/` folder with the backend. Complete the production configuration in section 13 before starting the server.

---

## 12. Testing

Windows uses Microsoft Edge by default. On macOS and Linux, install Playwright Chromium once after installing dependencies.

```sh
npx playwright install chromium
```

On Linux hosts that need browser system libraries, use `npx playwright install --with-deps chromium` with appropriate permissions. To use Chromium on Windows, install it as above and run `$env:PW_CHANNEL = 'chromium'` in PowerShell.

Run all checks from the project root with development dependencies installed.

```sh
npm run test:all
```

This runs the backend tests, builds the frontend and runs Playwright in sequence. For individual checks, use `npm test`, `npm run build` and `npm run test:e2e`. Build before running browser tests and leave port 4100 free for the test server.

---

## 13. VM deployment and HTTPS

1. Use Node.js 24 and build as described in section 11. If deploying a prebuilt release, include its matching `dist/` directory and run `npm ci --omit=dev` on the target host. If you built directly on the target, you can run `npm prune --omit=dev` after building and testing.
2. For a new deployment, copy `.env.example` to `.env`. Preserve any existing production configuration. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and `APP_ORIGIN` to your public HTTPS origin. Set `SESSION_SECRET` to a fresh value generated with the following command.

   ```sh
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

3. Configure persistent, writable directories for the database, uploads and backups. Keep backups separate from the live database. Run `npm run db:migrate`.
4. On first setup, replace the example administrator details with your own credentials and run `npm run db:create-admin`. Remove the bootstrap password from the environment afterward. Skip demo seeding in production.
5. Start the application with `npm start` from the project root. For ongoing operation configure a service manager to run `node server/server.js` from that directory.
6. Replace the sample domain in `deploy/Caddyfile` and configure Caddy or Nginx to forward HTTPS traffic to the backend on port 4000. Keep the backend port private. Verify the homepage, `/api/health`, login and camera scanning over HTTPS.

---

## 14. Backup and recovery

The server creates SQLite snapshots every `BACKUP_INTERVAL_HOURS` while running. The default is 24 hours. Administrators can also use **Settings → Run Backup Now** or run the following command.

```sh
npm run db:backup
```

Retention uses file modification time and applies to regular files matching the timestamped inventory backup naming pattern. Store unrelated files elsewhere. Back up uploaded files separately.

### Restore a trusted snapshot

1. Stop the server and close all SQLite connections. Keep an independent copy of the current data. If SQLite journal, WAL or SHM files remain, resolve the database state before continuing. Do not delete these files manually.
2. Replace the example filename with your actual snapshot path.

   ```sh
   npm run db:restore -- ./backups/inventory-backup-YYYY-MM-DDTHH-MM-SS-SSSZ.db
   ```

3. The script checks the staged database against the current schema and migration versions, then verifies SQLite integrity and foreign keys. A different schema version may require a matching application release. Before replacing an existing database, the script saves a timestamped `.bak` copy beside it.
4. After a successful restore, restart the server and verify `/api/health`, dashboard totals and sample inventory records.
