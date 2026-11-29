# Build Prompt: Tickr — Freelancer Time-Tracking & Invoicing Suite

> Copy everything below this line into a coding AI (Claude Code, Cursor, etc.) started in an empty folder.

---

## 0. Your role and how to work

You are a senior full-stack engineer. Build the complete project described below, end to end, in this folder. It is a university full-stack project for an evaluation, so:

- The code must **run**, be **simple to read**, and be **easy to explain in a viva**. Prefer clarity over cleverness. Add short comments explaining *why* at key points (JWT check, event publishing, entry locking, invoice numbering, overdue cron).
- Use **JavaScript (ES modules, `"type": "module"`)**, not TypeScript.
- Do not skip features or leave `TODO`s. If something is out of scope, it is listed in section 10.
- Build in the order in section 9, and after each step make sure that part actually runs before moving on.
- No Docker is installed on the developer's machine. Everything must run locally with plain `npm` using **cloud services** (MongoDB Atlas, CloudAMQP, Mailtrap). Also provide an optional `docker-compose.yml` for completeness, but it must not be required.
- Never commit secrets. Every service gets a `.env.example`; real `.env` files are git-ignored.

---

## 1. Project summary

**Tickr** ("Keep the hours ticking.") is a web app for freelancers. A freelancer logs hours against clients and projects (live timer or manual entry). When it's time to bill, Tickr turns unbilled hours into a numbered invoice with a PDF, emails it to the client, and tracks it through **Draft → Sent → Paid**, with **Overdue** set automatically by a daily job. Billed time entries are locked so no hour is billed twice.

Technically it demonstrates **microservices**: an API gateway, database-per-service, and asynchronous events over **RabbitMQ** (topic exchange).

---

## 2. Architecture

```
Browser ── React + Vite frontend
              │  HTTPS / REST / JWT (Authorization: Bearer <token>)
              ▼
        API Gateway :4000  (Express, no database)
   /api/auth/*  │   /api/clients/* /api/projects/* /api/time/*   │  /api/invoices/* /api/dashboard/*
        ▼                         ▼                                         ▼
  Auth :4001                Core :4002  ◀── GET /internal/entries ── Invoice :4003 (pdfkit, node-cron)
  auth_db                   core_db         (x-internal-key)           invoice_db
     │                        ▲                                          │
     │ user.registered        │ invoice.created                          │ invoice.created / sent / paid / overdue
     ▼                        │                                          ▼
  ┌──────────────── RabbitMQ topic exchange "freelance.events" ────────────────┐
  └───────────────────────────────────────────────────────────────────────────┘
                              │ user.registered, invoice.sent, invoice.paid, invoice.overdue
                              ▼
                     Notification :4004 ── SMTP (Mailtrap) ──▶ client inbox
                     notification_db
```

### Services

| Service | Port | Responsibility |
|---|---|---|
| gateway | 4000 | Verifies JWT, rate limits, strips spoofable headers, injects `x-user-id`, proxies to services. Blocks `/internal/*` from the outside. No DB. |
| auth-service | 4001 | Users, register, login, profile. Publishes `user.registered`. |
| core-service | 4002 | Clients, projects, time entries, running timer. Consumes `invoice.created` (lock entries) and `invoice.deleted` (unlock entries). Exposes internal endpoints for the invoice service. |
| invoice-service | 4003 | Invoice generation, numbering, PDF, state machine, overdue cron, dashboard stats. Publishes invoice events. |
| notification-service | 4004 | Consumes events, sends emails via SMTP, logs every email. |

### Rules
- **Database per service**: each service uses its own MongoDB database (`tickr_auth`, `tickr_core`, `tickr_invoice`, `tickr_notification`) on the same Atlas cluster, via separate `MONGO_URI`s. A service must never read another service's DB.
- **JWT is verified only at the gateway.** The gateway sets `x-user-id` (and `x-user-email`) headers. Downstream services trust these headers **only** if the request also carries `x-gateway-secret` matching `GATEWAY_SECRET` (prevents bypassing the gateway). Write a small `requireUser` middleware in each service for this.
- **Service-to-service calls** (invoice → core) use `/internal/*` routes protected by `x-internal-key` = `INTERNAL_API_KEY`. The gateway must return 404 for any `/internal` path.
- Every service exposes `GET /health` → `{ status: "ok", service: "<name>", db: "up|down", rabbit: "up|down" }`.
- Every request gets an `x-request-id` (generated in the gateway if missing, forwarded downstream, logged by every service with `pino`).

---

## 3. Tech stack

**Backend (each service):** Node.js 20+, Express, Mongoose, amqplib, dotenv, pino + pino-http, zod (validation), cors, helmet.
- gateway: `http-proxy-middleware`, `jsonwebtoken`, `express-rate-limit`
- auth: `bcryptjs`, `jsonwebtoken`
- invoice: `pdfkit`, `node-cron`, `axios`
- notification: `nodemailer`

**Frontend:** React 18 + Vite, React Router, Tailwind CSS, axios, Recharts (charts), react-hot-toast (notifications), date-fns, lucide-react (icons).

**Cloud (free tiers):** MongoDB Atlas, CloudAMQP (RabbitMQ), Mailtrap (email sandbox), Render (backend hosting), Vercel (frontend hosting).

---

## 4. Repository structure

Single repo (monorepo), no workspaces tooling needed:

```
tickr/
├── README.md
├── package.json              # root scripts: install:all, dev (runs all with concurrently), seed
├── docker-compose.yml        # optional
├── render.yaml               # Render blueprint for the 5 services
├── shared/                   # copied-in helpers, NOT an npm package (see note)
├── gateway/
├── auth-service/
├── core-service/
├── invoice-service/
├── notification-service/
├── frontend/
└── scripts/
    └── seed.js               # demo data through the gateway API
```

Each service:
```
<service>/
├── package.json
├── .env.example
└── src/
    ├── index.js              # start: connect DB, connect Rabbit, start Express
    ├── app.js                # express app (routes, middleware) — exported for clarity
    ├── config.js             # reads + validates env vars
    ├── db.js
    ├── rabbit.js             # connect, publish(routingKey, payload), subscribe(queue, keys, handler)
    ├── logger.js
    ├── middleware/           # requireUser, requireInternal, validate(zodSchema), errorHandler
    ├── models/
    ├── routes/
    └── events/               # consumers (where relevant)
```

**Shared code note:** Render deploys each service folder on its own, so do not import across folders. Instead, keep `rabbit.js`, `logger.js` and the middleware as small near-identical files inside each service. (Put a comment at the top saying they are intentionally duplicated for independent deployment.) Remove the `shared/` folder if unused.

**Root `package.json` scripts:**
- `install:all` → `npm install` in every service and frontend
- `dev` → uses `concurrently` to run all 5 services + frontend with colored prefixes
- `seed` → `node scripts/seed.js`

---

## 5. Messaging (RabbitMQ)

- One **topic exchange**: `freelance.events` (durable).
- Every message is JSON: `{ eventId: uuid, type: "<routing key>", occurredAt: ISO, data: {...} }`, published `persistent: true`.
- Consumers use durable named queues, `prefetch(10)`, and `ack` only after successful processing. On error: `nack(msg, false, false)` and log it (keep it simple; no DLQ in this version — but put a comment where a DLQ would go).
- `rabbit.js` must **reconnect automatically** (retry every 5s) if the broker connection drops or isn't available at startup, so a service still starts and serves HTTP without RabbitMQ. Publishing while disconnected should log a warning and not crash the request.

| Routing key | Publisher | Payload `data` | Consumers |
|---|---|---|---|
| `user.registered` | auth | `{ userId, name, email }` | notification (welcome email) |
| `invoice.created` | invoice | `{ invoiceId, userId, timeEntryIds[] }` | core (lock entries: set `invoiceId`, `billed: true`) |
| `invoice.deleted` | invoice | `{ invoiceId, userId, timeEntryIds[] }` | core (unlock entries) |
| `invoice.sent` | invoice | `{ invoiceId, number, userId, clientEmail, clientName, senderName, total, currency, dueDate, pdfUrl }` | notification |
| `invoice.paid` | invoice | same shape as sent + `paidAt` | notification |
| `invoice.overdue` | invoice | same shape as sent | notification |

Queues: `core.invoice-events` (binds `invoice.created`, `invoice.deleted`), `notification.events` (binds `user.registered`, `invoice.sent`, `invoice.paid`, `invoice.overdue`).

---

## 6. Service specifications

All endpoints below are shown as the **public path through the gateway**. Services mount the same routes without the `/api` prefix (the gateway rewrites `/api/auth/*` → auth `/auth/*`, etc. — pick one consistent scheme and document it). All responses are JSON. Errors: `{ error: { message, details? } }` with correct status codes (400 validation, 401, 403, 404, 409 conflict, 500). Validate every request body with zod. All list endpoints only return the current user's data (filter by `userId` from `x-user-id`).

### 6.1 Gateway (:4000)
- `helmet`, `cors` (allow `FRONTEND_URL`), `pino-http`, request-id middleware.
- Strip any incoming `x-user-id`, `x-user-email`, `x-gateway-secret`, `x-internal-key` headers from client requests.
- Public routes (no JWT): `POST /api/auth/register`, `POST /api/auth/login`, `GET /health`, `GET /api/invoices/public/:token/pdf` (see 6.4).
- All other `/api/*` routes require `Authorization: Bearer <jwt>`; on success set `x-user-id`, `x-user-email`, `x-gateway-secret`.
- Rate limits: global 300 req / 15 min per IP; `/api/auth/login` and `/register` 10 req / 15 min per IP.
- Proxy map:
  - `/api/auth` → AUTH_URL
  - `/api/clients`, `/api/projects`, `/api/time` → CORE_URL
  - `/api/invoices`, `/api/dashboard` → INVOICE_URL
  - `/api/notifications` → NOTIFICATION_URL
- Any path containing `/internal` → 404.
- `GET /health` also pings each service's `/health` and returns an aggregate (`{ gateway: "ok", services: { auth: "ok", ... } }`). This is useful to wake up Render free instances before the demo.
- Important: with `http-proxy-middleware` and `express.json()`, don't parse the body in the gateway before proxying (or use `fixRequestBody`). Make sure POST bodies reach services.

### 6.2 Auth service (:4001)
**User model:** `name`, `email` (unique, lowercase), `passwordHash`, `business: { name, address, taxId, phone }`, `currency` (default `"INR"`), `defaultTaxRate` (default 18), `invoicePrefix` (default `"INV"`), timestamps.

Endpoints:
- `POST /api/auth/register` `{ name, email, password (min 8) }` → hash with bcrypt (10 rounds), create user, publish `user.registered`, return `{ token, user }`. 409 if email exists.
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`. Same generic 401 message for wrong email or password.
- `GET /api/auth/me` → current user (never return `passwordHash`).
- `PUT /api/auth/me` → update `name`, `business`, `currency`, `defaultTaxRate`, `invoicePrefix`.
- `PUT /api/auth/me/password` `{ currentPassword, newPassword }`.
- **Internal:** `GET /internal/users/:id` (x-internal-key) → profile used by invoice service for the sender snapshot.

JWT: `jsonwebtoken`, payload `{ sub: userId, email }`, expiry `JWT_EXPIRES_IN` (default `"1d"`), secret `JWT_SECRET` (shared with gateway).

### 6.3 Core service (:4002)
**Client model:** `userId`, `name`, `email`, `company`, `address`, `phone`, `paymentTermsDays` (default 15), `notes`, `archived` (default false), timestamps.

**Project model:** `userId`, `clientId`, `name`, `description`, `hourlyRate` (number, ≥0), `color` (hex, for UI), `archived`, timestamps.

**TimeEntry model:** `userId`, `projectId`, `clientId` (denormalized for fast filtering), `description`, `startTime`, `endTime` (null while running), `durationMinutes` (computed on stop/save), `billable` (default true), `invoiceId` (null until billed), `billed` (bool), `isRunning` (bool), timestamps. Add a **partial unique index** on `{ userId: 1 }` where `isRunning: true` so only one timer can run per user at the database level.

Endpoints:
- Clients: `GET /api/clients?archived=false&search=`, `POST`, `GET /:id`, `PUT /:id`, `PATCH /:id/archive` (toggle). No hard delete if the client has projects; allow delete otherwise.
- Projects: `GET /api/projects?clientId=&archived=`, `POST` (validate the client belongs to the user), `GET /:id`, `PUT /:id`, `PATCH /:id/archive`. Each project in list responses includes `clientName` and `totalHours` / `unbilledHours` (use an aggregation).
- Time:
  - `GET /api/time/entries?from=&to=&projectId=&clientId=&billed=&page=&limit=` → paginated, newest first, each entry populated with project name/color and client name.
  - `POST /api/time/entries` (manual) `{ projectId, description, startTime, endTime, billable }` → endTime must be after startTime.
  - `PUT /api/time/entries/:id`, `DELETE /api/time/entries/:id` → **return 409 "Entry is locked because it has been invoiced" if `billed`**.
  - `POST /api/time/timer/start` `{ projectId, description }` → 409 if a timer is already running.
  - `POST /api/time/timer/stop` → stops the running timer, computes duration.
  - `GET /api/time/timer` → current running entry or `null`.
  - `GET /api/time/summary?from=&to=` → hours per day (for a small chart) and per project.
- **Internal (x-internal-key):**
  - `GET /internal/entries/unbilled?userId=&clientId=` → billable, not billed, not running entries, with project name and hourlyRate, grouped data is fine.
  - `GET /internal/clients/:id?userId=` → client details for invoice snapshot.
- **Consumer** `core.invoice-events`: on `invoice.created` set `billed: true, invoiceId` on the listed entries (only if they belong to that user and aren't already billed — this makes it safe if the message arrives twice); on `invoice.deleted` reverse it.

### 6.4 Invoice service (:4003)
**Counter model:** `{ userId, seq }` — use `findOneAndUpdate({userId}, {$inc:{seq:1}}, {upsert:true, new:true})` for atomic per-user numbering → `INV-0001` (prefix from user profile, 4-digit zero pad).

**Invoice model:**
- `userId`, `number` (unique per user: compound unique index `{userId, number}`), `clientId`
- `status`: `draft | sent | paid | overdue`
- `issueDate`, `dueDate` (issueDate + client.paymentTermsDays)
- `lineItems[]`: `{ description, quantity (hours), rate, amount, timeEntryIds[] }`
- `subtotal`, `taxRate`, `taxAmount`, `discount` (flat, default 0), `total`, `currency`
- `notes`
- `clientSnapshot`: `{ name, email, company, address }`
- `senderSnapshot`: `{ name, businessName, address, taxId, email, phone }`
- `timeEntryIds[]` (all entries billed by this invoice)
- `sentAt`, `paidAt`, `overdueNotifiedAt`
- `publicToken` (random 32-byte hex, generated when sent; used for the public PDF link)
- timestamps

All money math in the service: round to 2 decimals. Compute totals on the server, never trust client totals.

Endpoints:
- `GET /api/invoices/unbilled?clientId=` → calls core `/internal/entries/unbilled`, returns entries grouped by project with suggested line items (hours × project rate). Used by the "New invoice" screen.
- `POST /api/invoices` → create a **draft**. Body: `{ clientId, timeEntryIds[], extraLineItems[], taxRate?, discount?, notes?, issueDate? }`. The service fetches the selected entries from core (verifies they're still unbilled and belong to the user — 409 otherwise), builds one line item **per project** (sum of hours × rate, description = project name + date range), adds extra manual line items, fetches the client + sender snapshots, assigns the number, saves, publishes `invoice.created`. A manual invoice is just `timeEntryIds: []` with extra line items.
- `GET /api/invoices?status=&clientId=&search=&page=&limit=` → paginated list.
- `GET /api/invoices/:id`
- `PUT /api/invoices/:id` → **only while draft**: edit line items, taxRate, discount, notes, dueDate. Recompute totals. 409 otherwise.
- `DELETE /api/invoices/:id` → **only while draft**; publishes `invoice.deleted` so core unlocks the entries.
- `POST /api/invoices/:id/send` → draft → sent; set `sentAt`, `publicToken`; publish `invoice.sent` with `pdfUrl = PUBLIC_BASE_URL + /api/invoices/public/<token>/pdf`.
- `POST /api/invoices/:id/mark-paid` → sent|overdue → paid; set `paidAt`; publish `invoice.paid`.
- `GET /api/invoices/:id/pdf` → stream the PDF (auth required).
- `GET /api/invoices/public/:token/pdf` → stream the PDF with no auth (the link in the client's email). 404 for invalid token or draft.
- `POST /api/invoices/run-overdue-check` → runs the overdue job now for the current user (demo button) and returns how many were marked.
- Dashboard:
  - `GET /api/dashboard/summary` → `{ totalInvoiced, totalPaid, outstanding, overdueAmount, counts: { draft, sent, paid, overdue }, currency }`
  - `GET /api/dashboard/revenue?months=6` → `[{ month: "2026-06", invoiced, paid }]` using a MongoDB aggregation, including months with zero.
  - `GET /api/dashboard/recent` → last 5 invoices.

**State machine:** put allowed transitions in one place (`const transitions = { draft: ["sent"], sent: ["paid","overdue"], overdue: ["paid"], paid: [] }`) and a helper `assertTransition(from, to)` that throws 409.

**Overdue job:** `node-cron` schedule from `OVERDUE_CRON` (default `"0 9 * * *"`, daily at 09:00). Finds `status: "sent"` and `dueDate < now`, sets `overdue`, publishes `invoice.overdue` for each. Use an atomic `findOneAndUpdate({_id, status:"sent"}, {status:"overdue"})` per invoice so two runs can't both notify. Comment that with multiple replicas a lock document would be needed (future work).

**PDF (pdfkit):** clean A4 layout — header with business name + "INVOICE" + number; From / Bill To blocks from snapshots; issue date, due date, status; table of line items (Description, Hours, Rate, Amount) with alternating row shading; subtotal, tax, discount, **total** right-aligned; notes; footer "Generated by Tickr". Currency formatted with `Intl.NumberFormat` (`en-IN` for INR). Generate on request (stream), don't store files.

### 6.5 Notification service (:4004)
**EmailLog model:** `eventId` (unique index — used to ignore duplicate messages), `userId`, `type`, `to`, `subject`, `status` (`sent | failed`), `error`, `attempts`, timestamps.

- Consumer on `notification.events`. For each event: if an `EmailLog` with that `eventId` and status `sent` exists, ack and skip (idempotency). Otherwise build the email and send with nodemailer.
- On SMTP failure: log `failed` with the error, then retry up to 3 times with a delay (simple in-process `setTimeout` backoff: 5s, 15s, 45s); after that leave it `failed`. Invoicing never waits for email — this is the resilience story.
- Email templates (simple inline-styled HTML + text fallback, in `src/templates/`):
  - `user.registered` → to the freelancer: "Welcome to Tickr"
  - `invoice.sent` → to the client: "Invoice INV-0001 from <business>", amount, due date, **button linking to `pdfUrl`**
  - `invoice.paid` → to the client: "Payment received for INV-0001 — thank you"
  - `invoice.overdue` → to the client: "Reminder: INV-0001 is overdue", amount + link
- Endpoints (through gateway): `GET /api/notifications?page=&limit=` → email log for the current user (the UI shows it as "Email activity"). `POST /api/notifications/:id/retry` → resend a failed email.
- SMTP config from env (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). Default to Mailtrap sandbox.

---

## 7. Frontend (React + Vite + Tailwind)

### General
- `VITE_API_URL` points at the gateway. One axios instance that adds the JWT and, on 401, clears the token and redirects to `/login`.
- `AuthContext` stores the token + user in `localStorage`. Protected routes redirect to `/login`.
- Layout: left sidebar (Dashboard, Timer & Timesheet, Clients, Projects, Invoices, Emails, Settings), top bar showing the **running timer** (live ticking `HH:MM:SS`, project name, Stop button) on every page.
- Clean, modern SaaS look: neutral background, white cards with soft shadow and rounded-xl corners, one accent color (indigo), Inter font. Status badges: draft gray, sent blue, paid green, overdue red. Responsive down to mobile width (sidebar collapses to a menu).
- Every list has loading skeletons, an empty state with a call to action, and error toasts. Forms show field-level validation errors from the API. Money formatted with the user's currency.
- Logo: the wordmark "Tickr" with a small clock icon, tagline "Keep the hours ticking."

### Pages
1. **Landing (`/`)** — short hero ("Hours in. Invoices out."), 3 feature cards, Login / Get started buttons. Logged-in users go straight to the dashboard.
2. **Login / Register** — validated forms.
3. **Dashboard** — 4 stat cards (Invoiced, Paid, Outstanding, Overdue), bar/area chart of revenue for the last 6 months (Recharts), hours logged this week, recent invoices table, "Unbilled hours" card with a "Create invoice" button.
4. **Timer & Timesheet** — big timer card (pick project, description, Start/Stop). Manual entry form (date, start, end, project, description, billable toggle). Timesheet table filtered by date range and project, grouped by day with daily totals; locked (billed) entries show a lock icon and have edit/delete disabled with a tooltip.
5. **Clients** — table with search and an "Show archived" toggle; create/edit in a modal; client detail page showing their projects, unbilled hours and invoices.
6. **Projects** — cards with color, client, rate, total/unbilled hours; create/edit modal; archive.
7. **Invoices list** — status filter tabs (All/Draft/Sent/Paid/Overdue), search by number/client, pagination, "New invoice" button, "Run overdue check" button.
8. **New invoice** — step 1 choose client; step 2 checkbox list of unbilled entries grouped by project (select all per project), live preview of line items; add manual line items; tax rate (defaults from profile), discount, notes; live subtotal/tax/total; "Save as draft".
9. **Invoice detail** — invoice preview styled like the PDF; actions depending on status: Edit (draft), Delete (draft), Send (draft), Mark as paid (sent/overdue), Download PDF, Copy public link (after sent). Show a small timeline (Created → Sent → Paid/Overdue with dates).
10. **Emails** — the email activity log (type, to, subject, status badge, time) with a Retry button for failed ones.
11. **Settings** — business profile (name, address, tax ID, phone), currency, default tax rate, invoice prefix; change password.

---

## 8. Configuration, seed data, deployment, docs

### Environment variables (`.env.example` in each service)
- All services: `PORT`, `MONGO_URI`, `RABBITMQ_URL`, `GATEWAY_SECRET`, `INTERNAL_API_KEY`, `LOG_LEVEL`
- gateway: `JWT_SECRET`, `FRONTEND_URL`, `AUTH_URL`, `CORE_URL`, `INVOICE_URL`, `NOTIFICATION_URL`
- auth: `JWT_SECRET`, `JWT_EXPIRES_IN`
- invoice: `CORE_URL`, `AUTH_URL`, `PUBLIC_BASE_URL` (gateway public URL), `OVERDUE_CRON`
- notification: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `APP_URL`
- frontend: `VITE_API_URL`

Also provide a root `scripts/setup-env.js` that copies every `.env.example` to `.env` and generates random values for `JWT_SECRET`, `GATEWAY_SECRET`, `INTERNAL_API_KEY` (same values across services), so the developer only has to paste `MONGO_URI`, `RABBITMQ_URL` and SMTP credentials into **one** root `.env.shared` file that the script distributes.

### Seed script (`npm run seed`)
Through the gateway API (so it exercises the real flow): registers `demo@tickr.app` / `Demo@1234` (or logs in if it exists), creates 3 clients, 5 projects with different rates, ~40 time entries spread over the last 6 weeks, then 4 invoices: one paid (dated 2 months ago), one sent, one overdue (due date in the past, then run the overdue check), one draft. Prints the login details at the end.

### Deployment
- **Frontend → Vercel:** root directory `frontend`, build `npm run build`, output `dist`, env `VITE_API_URL`. Add `vercel.json` with an SPA rewrite to `index.html`.
- **Backend → Render:** write `render.yaml` defining 5 free web services (one per folder, `rootDir`, `buildCommand: npm install`, `startCommand: npm start`, `healthCheckPath: /health`, env vars marked `sync: false` for secrets). Services call each other via their public Render URLs.
- Services must bind to `process.env.PORT`.
- Mention in the README that Render free instances sleep after 15 minutes; open `<gateway>/health` ~2 minutes before a demo to wake everything up.

### README.md (important for evaluation)
Include: project description and problem it solves; architecture diagram (the ASCII one above or Mermaid); service table; event table; data models; full API reference table; how invoice numbering, entry locking, the state machine, the overdue job and email retry/idempotency work (a short paragraph each); local setup step by step (accounts to create: Atlas, CloudAMQP, Mailtrap; `npm run install:all`, `node scripts/setup-env.js`, `npm run dev`, `npm run seed`); deployment steps; demo script (the 10-step walkthrough below); future work (section 10).

### Demo walkthrough (also put in README)
1. Register → welcome email appears in Mailtrap.
2. Settings → fill business profile.
3. Add a client and a project with an hourly rate.
4. Start the timer, stop it; add a manual entry.
5. New invoice → select entries → save draft (entries now show a lock).
6. Try to edit a locked entry → blocked.
7. Send invoice → email with PDF link in Mailtrap; open the public PDF.
8. Run overdue check on an old sent invoice → overdue email.
9. Mark as paid → payment email; dashboard numbers and chart update.
10. Open the RabbitMQ (CloudAMQP) management UI to show the exchange and queues; show `/health`.

---

## 9. Build order (verify each step runs before continuing)

1. Repo skeleton, root scripts, `setup-env.js`, `.gitignore`, the shared-style helpers in each service (`config`, `db`, `logger`, `rabbit`, middleware, `/health`).
2. Auth service + gateway (JWT, proxy, rate limit, header stripping). Test register/login through the gateway with curl.
3. Frontend skeleton: Tailwind, layout, routing, auth pages, AuthContext, axios instance, Settings page.
4. Core service: clients, projects, time entries, timer, internal routes. Frontend: Clients, Projects, Timer & Timesheet, top-bar running timer.
5. Invoice service: numbering, create from entries, CRUD, state machine, PDF, public link. Core consumer for lock/unlock. Frontend: Invoices list, New invoice, Invoice detail.
6. Notification service: consumer, templates, nodemailer, retry, idempotency, email log API. Frontend: Emails page.
7. Overdue cron + manual trigger. Dashboard endpoints + Dashboard page.
8. Seed script, landing page, UI polish (empty states, skeletons, responsive).
9. `render.yaml`, `vercel.json`, optional `docker-compose.yml`, README.
10. Final check: run everything from a clean install following only the README; walk through the full demo script and fix anything broken.

## 10. Out of scope (list as "Future work" in README)
Dead-letter queues, distributed lock for the cron across replicas, online payments (Stripe/Razorpay), client portal, recurring invoices, multi-currency exchange rates, per-country tax rules, partial payments/credit notes, estimates/quotes, team members, expenses, CSV/Excel export, separate analytics service, automated test suite, TypeScript, CI.

## 11. Definition of done
- `npm run install:all && npm run dev` starts all 5 services and the frontend with no errors (given valid cloud credentials).
- Every page in section 7 works with no console errors.
- The full demo walkthrough in section 8 works end to end, including real emails arriving in Mailtrap and RabbitMQ events flowing.
- A billed time entry can never be edited, deleted or invoiced again.
- Stopping the notification service does not break invoicing; emails are sent once it comes back.
- No secrets committed; every service has a `.env.example`.
