# ⏱ Tickr: Freelancer Time-Tracking & Invoicing Suite

> **Hours in. Invoices out.** - *Keep the hours ticking.*

Tickr is a full-stack web app for freelancers. You log hours against clients and projects (live timer or manual entry). When it's time to bill, Tickr turns those unbilled hours into a numbered invoice with a PDF, emails it to the client, and tracks it through **Draft → Sent → Paid**. Invoices are marked **Overdue** automatically by a daily job.

**The problem it solves:** freelancers usually keep time and invoices in separate tools or spreadsheets. Hours get forgotten, billed twice, or invoiced weeks late, and overdue payments are chased by hand. Tickr **locks every time entry once it is invoiced**, so each hour is billed exactly once. It sends emails automatically and flags overdue invoices every day.

**Technically**, it is built as **event-driven microservices**: an API gateway, a separate database for each service, and asynchronous messaging over **RabbitMQ**. The full Docker setup adds an **nginx load balancer** (2 gateways, 2 core-service copies), **Kafka** as an event log feeding an activity service, and a **Redis** cache.

---

## Contents
1. [Architecture](#architecture)
2. [Tech stack](#tech-stack)
3. [Features](#features)
4. [How the key parts work](#how-the-key-parts-work)
5. [Run it locally](#run-it-locally)
6. [Run the full stack in Docker (nginx, Kafka, Redis)](#run-the-full-stack-in-docker-nginx-kafka-redis)
7. [Demo walkthrough](#demo-walkthrough)
8. [Deployment](#deployment)
9. [API reference](#api-reference)
10. [Data models](#data-models)
11. [Project structure](#project-structure)
12. [Future work](#future-work)

---

## Architecture

```mermaid
flowchart TB
    U[Freelancer - browser] --> FE[React + Vite frontend]
    FE -->|HTTPS / REST / JWT| GW[API Gateway :4000<br/>JWT, rate limit, proxy]
    GW -->|/api/auth| AUTH[Auth service :4001]
    GW -->|/api/clients, projects, time| CORE[Core service :4002]
    GW -->|/api/invoices, dashboard| INV[Invoice service :4003<br/>PDFKit + node-cron]
    GW -->|/api/notifications| NOTI[Notification service :4004]
    INV -->|internal HTTP + x-internal-key| CORE
    INV -->|internal HTTP| AUTH
    AUTH --- DB1[(tickr_auth)]
    CORE --- DB2[(tickr_core)]
    INV --- DB3[(tickr_invoice)]
    NOTI --- DB4[(tickr_notification)]
    AUTH -. user.registered .-> MQ{{RabbitMQ<br/>topic exchange<br/>freelance.events}}
    INV -. invoice.created / deleted / sent / paid / overdue .-> MQ
    MQ -. invoice.created / deleted .-> CORE
    MQ -. user.registered, invoice.sent / paid / overdue .-> NOTI
    NOTI -->|SMTP| MAIL[Mailtrap / SMTP] --> C[Client inbox]
```

| Service | Port | Responsibility | Database |
|---|---|---|---|
| **gateway** | 4000 | Single entry point. Verifies the JWT, rate limits (stricter on login), strips spoofed headers, hides `/internal` routes, adds request ids, proxies to services | none |
| **auth-service** | 4001 | Register, login, business profile, password change. Publishes `user.registered` | `tickr_auth` |
| **core-service** | 4002 | Clients, projects, time entries, live timer. Locks and unlocks entries for invoices | `tickr_core` |
| **invoice-service** | 4003 | Invoice creation, numbering, totals, PDF, state machine, overdue cron, dashboard stats | `tickr_invoice` |
| **notification-service** | 4004 | Consumes events, sends emails with retries, keeps an email log | `tickr_notification` |
| **activity-service** *(Docker setup)* | 4005 | Reads every event from the Kafka topic `tickr.activity` and builds each user's activity feed | `tickr_activity` |

### Events (RabbitMQ topic exchange `freelance.events`)

| Routing key | Published by | Consumed by | What happens |
|---|---|---|---|
| `user.registered` | auth | notification | Welcome email |
| `invoice.created` | invoice | core | Time entries are locked (safety net, idempotent) |
| `invoice.deleted` | invoice | core | Time entries are unlocked (draft deleted or line removed) |
| `invoice.sent` | invoice | notification | Invoice email to the client with a PDF link |
| `invoice.paid` | invoice | notification | Payment confirmation email |
| `invoice.overdue` | invoice | notification | Overdue reminder email |

Every message has the shape `{ eventId, type, occurredAt, data }`. Messages are persistent and queues are durable, so they survive a broker restart.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Tailwind CSS 4, Recharts, axios, react-hot-toast, lucide-react |
| Backend | Node.js 20+, Express 5, Mongoose 8, zod (validation), pino (structured logs), helmet |
| Gateway | http-proxy-middleware, jsonwebtoken, express-rate-limit, cors |
| Messaging | RabbitMQ (amqplib) via CloudAMQP; Kafka (kafkajs) event log in the Docker setup |
| Cache | Redis (node-redis) for dashboard numbers, Docker setup |
| Load balancing / containers | nginx (round-robin + least_conn), Docker, Docker Compose |
| Database | MongoDB Atlas, with one database per service |
| Auth | JWT (verified only at the gateway) + bcrypt password hashing |
| PDF / scheduling / email | PDFKit, node-cron, Nodemailer (Mailtrap sandbox) |
| Hosting | Vercel (frontend), Render (5 services) |

---

## Features

**Accounts & profile:** register and log in (bcrypt + JWT), a welcome email, and a business profile (name, address, GSTIN, phone, currency, default tax rate, invoice prefix). You can also change your password.

**Clients:** add, edit, search, archive or restore. Each client has an email, address, phone and payment terms. A detail page shows the client's projects, unbilled hours, outstanding amount and invoices.

**Projects:** each belongs to a client and has its own hourly rate and colour. You can archive them, and each one shows total and unbilled hours.

**Time tracking:**
- A live timer that keeps ticking in the top bar on every page. Only one timer can run at a time, and the **database enforces this**.
- Manual entries for time you forgot to track.
- Billable or non-billable entries.
- A timesheet grouped by day with daily totals, filtered by date range and project.
- **Billed entries are locked** (shown with a lock icon) and cannot be edited or deleted.

**Invoices:**
- Pick a client and select unbilled entries (grouped by project). Tickr builds one line item per project (hours × rate). You can add extra manual items.
- Tax %, discount, notes, and a live total preview.
- Automatic numbering per user (`INV-0001`, `INV-0002`, …).
- Drafts can be edited or deleted. Removing a line unlocks its time entries.
- **Draft → Sent → Paid / Overdue** state machine with a status timeline.
- PDF download, plus a **public, unguessable PDF link** for the client (no login needed).
- A **"Run overdue check"** button runs the daily job on demand, which is handy for a demo.

**Dashboard:** totals for invoiced, paid, outstanding and overdue money; a 6-month revenue chart (invoiced vs paid); hours this week; "ready to bill" amount; and recent invoices.

**Email activity:** every automatic email with its status (sent / failed / pending), the number of attempts, and a **Retry** button.

**System qualities:**
- Rate limiting
- Input validation on every endpoint
- Spoofed headers stripped at the gateway
- Hidden internal routes
- Request ids across services
- `/health` on every service
- Email retries with idempotent consumers

---

## How the key parts work

These are the parts worth explaining in a viva.

### 1. Authentication at the gateway
The JWT is checked **only once**, in the gateway (`gateway/src/index.js`). If it is valid, the gateway adds `x-user-id` and a shared `x-gateway-secret` header before forwarding the request. Each service's `requireUser` middleware (`src/lib/middleware.js`) trusts `x-user-id` **only if the secret matches**. Because of this, calling a service directly with a fake user id does not work. The gateway also deletes these headers from incoming requests, so a browser can't spoof them.

### 2. Database per service
All services use the same Atlas cluster but **different databases** (`dbName` in each `config.js`). No service reads another's data. When the invoice service needs a client's details or time entries, it calls core's `/internal/*` HTTP routes, which are protected by `x-internal-key`. The gateway returns 404 for any public path containing `/internal`.

### 3. "Every hour billed exactly once": entry locking
When an invoice is created (`invoice-service/src/routes/invoices.js`):
1. The invoice service checks that the selected entries are finished, billable, unbilled, and belong to that client.
2. It calls `POST /internal/entries/lock` on core. That runs **one atomic `updateMany`** that only matches free entries. If not all of them could be locked, it undoes the lock and returns **409**. So even two invoices created at the same moment can't share an hour.
3. It saves the invoice and publishes `invoice.created`. Core's consumer applies the same lock again. This is idempotent: running it twice changes nothing.

Core rejects any edit or delete of a `billed` entry with **409 "Entry is locked because it has been invoiced"**. Deleting a draft (or removing a line from it) unlocks the entries again.

### 4. Invoice numbering
`invoice-service/src/models/Counter.js` keeps one counter document per user and uses `findOneAndUpdate` with `$inc`. This is atomic in MongoDB, so numbers never repeat. A unique index on `{ userId, number }` guarantees it at the database level as well.

### 5. Invoice state machine
`invoice-service/src/models/Invoice.js` lists every allowed transition in one place:
```js
draft → sent → paid
          ↘ overdue → paid
```
Any other change (for example paid → sent, or editing a sent invoice) returns **409**.

### 6. Snapshots
At creation the invoice copies the client's and the freelancer's details (`clientSnapshot`, `senderSnapshot`). Old invoices therefore never change when someone later edits their address.

### 7. Daily overdue job
`invoice-service/src/services/overdue.js` uses node-cron (`OVERDUE_CRON`, default 09:00 daily). It finds `sent` invoices past their due date and moves each one to `overdue` with an **atomic "only if still sent" update**, then publishes `invoice.overdue`. If the job runs twice, a client still gets only one reminder. With several replicas a lock document would be needed; this is listed as future work.

### 8. Resilient, idempotent emails
- The notification service **acknowledges the RabbitMQ message right away** and sends the email in the background. If SMTP is down, invoicing is never blocked.
- **Throttling:** emails are sent one at a time with a gap between them (`SMTP_MIN_INTERVAL_MS`, default 12 s). Mailtrap's free sandbox rejects bursts with *"550 Too many emails per second"*, so a burst of events, for example from the seed script, is spaced out instead of failing.
- If sending fails, it retries after 15s, 30s and 60s. A sweeper then retries failed emails every 2 minutes, and the UI has a manual **Retry** button.
- **Idempotency:** each email log stores the event's `eventId` with a unique index. If RabbitMQ delivers the same event twice, the second copy is ignored.
- If RabbitMQ itself is down, services keep serving HTTP and reconnect every 5 seconds (`src/lib/rabbit.js`).

### 9. Money math on the server
Totals are always calculated by the server (`invoice-service/src/services/calc.js`): subtotal, then discount, then tax, then total, rounded to 2 decimals. The frontend preview uses the same rule but is never trusted.

---

## Run it locally

You need **Node.js 20+**. This way uses free cloud services; for the all-local Docker way see [below](#run-the-full-stack-in-docker-nginx-kafka-redis).

### 1. Create the free accounts (≈10 minutes)

| Service | What to do | What to copy |
|---|---|---|
| **MongoDB Atlas** (mongodb.com/atlas) | Create a free **M0** cluster → *Database Access*: add a user + password → *Network Access*: add `0.0.0.0/0` → *Connect → Drivers* | the `mongodb+srv://…` connection string (put your password in it) |
| **CloudAMQP** (cloudamqp.com) | Create a free **Little Lemur** instance | the **AMQP URL** (`amqps://…`) |
| **Mailtrap** (mailtrap.io) | *Email Testing → Inboxes → My Inbox → SMTP Settings* | **Username** and **Password** |

### 2. Install and configure
```bash
npm run install:all     # installs root + 5 services + frontend
npm run setup           # creates .env.shared and generates secrets
```
Open **`.env.shared`** and paste `MONGO_URI`, `RABBITMQ_URL`, `SMTP_USER` and `SMTP_PASS`. Then run:
```bash
npm run setup           # writes a .env into every service
```

### 3. Start everything
```bash
npm run dev             # 5 services + frontend, colour-coded logs
```
- App: http://localhost:5173
- Health of all services: http://localhost:4000/health

### 4. (Optional) Load demo data
```bash
npm run seed
```
This creates 3 clients, 5 projects, about 25 time entries over 6 weeks, and invoices in every state.
**Login:** `demo@tickr.app` / `Demo@1234`

---

## Run the full stack in Docker (nginx, Kafka, Redis)

Everything runs on your machine, with **no cloud accounts**: its own MongoDB, RabbitMQ, Kafka, Redis and a fake mail inbox (MailHog). You only need **Docker Desktop**.

```bash
docker compose up --build -d     # first build takes ~3-5 minutes
npm run seed:docker              # optional demo data (demo@tickr.app / Demo@1234)
```

| Open | URL |
|---|---|
| **The app** (through nginx) | http://localhost:8080 |
| RabbitMQ management | http://localhost:15672 (guest / guest) |
| Kafka UI (topics, messages, consumer groups) | http://localhost:8090 |
| MailHog (every email sent) | http://localhost:8025 |

Stop with `docker compose down` (add `-v` to also delete the data).

```mermaid
flowchart LR
    B[Browser] -->|:8080| NG[nginx<br/>static app + load balancer]
    NG -->|round-robin| G1[gateway-1]
    NG -->|round-robin| G2[gateway-2]
    G1 & G2 --> AUTH[auth] & INV[invoice] & NOTI[notification] & ACT[activity]
    G1 & G2 -->|:8002| NG2[nginx<br/>least_conn]
    INV -->|:8002| NG2
    NG2 --> C1[core-1] & C2[core-2]
    INV --- R[(Redis cache)]
    AUTH & INV -. events .-> MQ{{RabbitMQ}}
    AUTH & INV -. same events .-> K[[Kafka topic<br/>tickr.activity]]
    MQ -.-> C1 & C2 & NOTI
    K -.-> ACT
```

### 10. nginx load balancer
`nginx/nginx.conf`. nginx is the single front door on port 8080: it serves the built React app and sends `/api` to **two gateway containers** (round-robin). The gateways and the invoice service reach core-service through nginx's internal port 8002, which balances **two core-service containers** (`least_conn`: the copy with fewer active requests). If a copy crashes, nginx marks it failed (`max_fails`, `fail_timeout`) and retries the request on the other copy (`proxy_next_upstream`), so the app keeps working.

You can **see** the balancing: every response has `x-gateway` (which gateway) and `x-served-by` (which service copy) headers:
```bash
npm run lb:demo                 # 10 requests: which gateway -> which core copy answered
docker compose stop core-1      # the app keeps working on core-2 (run lb:demo again)
docker compose start core-1
```
Both core copies also consume the same RabbitMQ queue, so invoice events are shared between them (**competing consumers**).

### 11. Kafka event log + activity service
RabbitMQ and Kafka do different jobs:
- **RabbitMQ = work queue.** Each event triggers a job once (send an email, lock entries) and is then removed.
- **Kafka = event log.** Events are **kept, in order**. Any number of consumers can read them at their own pace, or replay them from the beginning.

Every event auth and invoice publish to RabbitMQ is **also** written to the Kafka topic `tickr.activity` (`src/lib/kafka.js`), keyed by user id so one user's events stay in order on one partition. The **activity-service** reads the topic as consumer group `activity-service` and stores a readable line per event (idempotent: unique `eventId`). The dashboard shows it as the **Activity** card. New consumers (analytics, audit) could be added without touching the publishing services.

### 12. Redis cache
`invoice-service/src/lib/cache.js`. The dashboard's summary, revenue chart and recent invoices are cached per user in one Redis hash (`dash:<userId>`). Any successful change to that user's invoices, or the overdue job, deletes the hash, so numbers are never stale. Responses carry `x-cache: HIT | MISS`.

All three are **optional**: if `REDIS_URL` or `KAFKA_BROKERS` is not set (as on the free Render deployment), that feature switches itself off and the app works as before.

---

## Demo walkthrough

1. **Register** a new account. The welcome email appears in **Mailtrap**.
2. **Settings:** fill in your business details and GSTIN.
3. **Clients → New client** (use any email; Mailtrap catches it). **Projects → New project** with an hourly rate.
4. **Time tracking:** start the timer and watch it tick in the top bar on every page, then stop it. Add a manual entry.
5. **Invoices → New invoice:** pick the client, select entries, add tax, and **Save as draft**. In the timesheet those entries now show 🔒 *Billed*.
6. Try to edit a locked entry. It's blocked (and the API returns 409).
7. **Send** the invoice. The client email with a **PDF link** arrives in Mailtrap. Open the link: no login needed.
8. On an older sent invoice, click **Run overdue check**. It becomes *Overdue* and a reminder email is sent.
9. **Mark as paid.** A confirmation email is sent, and the **dashboard** totals and chart update.
10. Show the **CloudAMQP → RabbitMQ Manager**: the `freelance.events` exchange and the `core.invoice-events` / `notification.events` queues. Show `/health` and the **Email activity** page.

---

## Deployment

### Backend → Render (5 free web services)
1. Push this repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo. `render.yaml` creates all 5 services.
3. Fill in the secret env vars. Use the same `JWT_SECRET`, `GATEWAY_SECRET` and `INTERNAL_API_KEY` values as in your `.env.shared`.
4. After the first deploy, set the URLs to the real `https://….onrender.com` addresses:
   - gateway: `AUTH_URL`, `CORE_URL`, `INVOICE_URL`, `NOTIFICATION_URL`, `FRONTEND_URL` (your Vercel URL)
   - invoice: `CORE_URL`, `AUTH_URL`, `PUBLIC_BASE_URL` (the gateway URL)
   - notification: `APP_URL` (your Vercel URL)

### Frontend → Vercel
1. **New Project** → import the repo → **Root directory: `frontend`** (Vite is detected automatically).
2. Env var `VITE_API_URL` = your gateway URL, e.g. `https://tickr-gateway.onrender.com`.
3. `vercel.json` already rewrites all routes to `index.html`.

> ⚠️ **Render free instances sleep after 15 minutes of inactivity.** About 2 minutes before a demo, open `https://<your-gateway>.onrender.com/health`. It pings and wakes up every service.

The live deployment runs without nginx, Kafka and Redis (Render's free plan has no room for them); those run in the [Docker setup](#run-the-full-stack-in-docker-nginx-kafka-redis).

---

## API reference

All routes go through the gateway at `/api/...`. 🔓 = public; every other route needs `Authorization: Bearer <token>`.

**Auth**
| Method | Path | Description |
|---|---|---|
| POST 🔓 | `/api/auth/register` | `{ name, email, password }` → `{ token, user }` |
| POST 🔓 | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | Current profile |
| PUT | `/api/auth/me` | Update profile, currency, tax rate, invoice prefix |
| PUT | `/api/auth/me/password` | `{ currentPassword, newPassword }` |

**Clients & projects**
| Method | Path | Description |
|---|---|---|
| GET | `/api/clients?search=&archived=` | List (with project count and unbilled hours) |
| POST / GET / PUT | `/api/clients`, `/api/clients/:id` | Create / read / update |
| PATCH | `/api/clients/:id/archive` | Archive / restore |
| DELETE | `/api/clients/:id` | Only if it has no projects or time |
| GET | `/api/projects?clientId=&archived=` | List (with total and unbilled hours) |
| POST / GET / PUT | `/api/projects`, `/api/projects/:id` | Create / read / update |
| PATCH | `/api/projects/:id/archive` | Archive / restore |

**Time**
| Method | Path | Description |
|---|---|---|
| GET | `/api/time/entries?from=&to=&projectId=&clientId=&billed=&page=&limit=` | Timesheet |
| POST | `/api/time/entries` | Manual entry |
| PUT / DELETE | `/api/time/entries/:id` | **409 if billed (locked)** |
| GET | `/api/time/timer` | Running timer or `null` |
| POST | `/api/time/timer/start` | `{ projectId, description }`, **409 if one is already running** |
| POST | `/api/time/timer/stop` | Stop and save |
| GET | `/api/time/summary?from=&to=` | Minutes per day and per project, unbilled amount |

**Invoices & dashboard**
| Method | Path | Description |
|---|---|---|
| GET | `/api/invoices/unbilled?clientId=` | Unbilled entries grouped by project |
| POST | `/api/invoices` | Create a draft `{ clientId, timeEntryIds, extraLineItems, taxRate, discount, notes, issueDate }` |
| GET | `/api/invoices?status=&clientId=&search=&page=&limit=` | List |
| GET / PUT / DELETE | `/api/invoices/:id` | Read / edit draft / delete draft |
| POST | `/api/invoices/:id/send` | draft → sent (emails the client) |
| POST | `/api/invoices/:id/mark-paid` | sent/overdue → paid `{ paidAt? }` |
| POST | `/api/invoices/run-overdue-check` | Run the daily job now |
| GET | `/api/invoices/:id/pdf` | Download PDF |
| GET 🔓 | `/api/invoices/public/:token/pdf` | Public PDF link from the email |
| GET | `/api/dashboard/summary` · `/revenue?months=6` · `/recent` | Dashboard data |

**Notifications**
| Method | Path | Description |
|---|---|---|
| GET | `/api/notifications?page=&limit=` | Email log |
| POST | `/api/notifications/:id/retry` | Resend a failed email |

Errors always look like `{ "error": { "message": "...", "details": { "field": ["..."] } } }`, with status 400 / 401 / 404 / 409 / 500.

---

## Data models

- **User** (auth): name, email (unique), passwordHash, business { name, address, taxId, phone }, currency, defaultTaxRate, invoicePrefix
- **Client** (core): userId, name, email, company, address, phone, paymentTermsDays, notes, archived
- **Project** (core): userId, clientId, name, description, hourlyRate, color, archived
- **TimeEntry** (core): userId, projectId, clientId, description, startTime, endTime, durationMinutes, billable, isRunning, **billed, invoiceId**. Partial unique index → only one running timer per user.
- **Invoice** (invoice): userId, number (unique per user), clientId, status, issueDate, dueDate, lineItems[], subtotal, taxRate, taxAmount, discount, total, currency, notes, clientSnapshot, senderSnapshot, timeEntryIds, sentAt, paidAt, overdueAt, publicToken
- **Counter** (invoice): userId, seq
- **EmailLog** (notification): **eventId (unique)**, userId, type, to, subject, html, text, status, attempts, error, sentAt

---

## Project structure

```
tickr/
├── gateway/                 # API gateway (no DB)
├── auth-service/            # users + JWT
├── core-service/            # clients, projects, time, locking
├── invoice-service/         # invoices, PDF, cron, dashboard
├── notification-service/    # emails from events
├── activity-service/        # activity feed from the Kafka event log
│   └── src/
│       ├── index.js         # start-up
│       ├── config.js        # env vars
│       ├── lib/             # db, rabbit, logger, middleware, server (same in every service)
│       ├── models/          # Mongoose schemas
│       └── routes/ …
├── frontend/                # React app
├── scripts/                 # setup-env, install-all, seed
├── nginx/                   # nginx.conf (load balancer) + Dockerfile (builds the frontend)
├── */Dockerfile             # one image per service
├── render.yaml              # Render blueprint
└── docker-compose.yml       # full local stack: nginx, 2 gateways, 2 core, Kafka, Redis …
```
The files in `src/lib` are intentionally **copied into each service** rather than shared. Each service is deployed on its own, so it cannot import from a sibling folder.

---

## Future work
- Dead-letter queues for messages that keep failing
- A transactional outbox, so no event is lost while RabbitMQ is down
- A distributed lock for the cron job when running several replicas
- Online payments (Stripe / Razorpay) with webhooks that trigger `invoice.paid`
- A client portal; recurring invoices; estimates that convert into invoices
- Multi-currency exchange rates, per-country tax rules, partial payments, credit notes
- Team members, expenses, CSV / Excel export
- An automated test suite (Jest + Supertest), TypeScript, CI with GitHub Actions
