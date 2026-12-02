<div align="center">

# AutoServis

### Car repairs without the phone tag

Book a slot in seconds, watch the repair move from diagnosis to pickup in real time, approve the estimate with one tap and keep every invoice and service in one place.<br>
Workshops get a live calendar, a drag-and-drop order board, estimates built from their own stock, invoices that issue themselves and a dashboard that shows how the month is going.

[![Backend](https://github.com/PSkrzyp11/AutoServis/actions/workflows/backend.yml/badge.svg)](https://github.com/PSkrzyp11/AutoServis/actions/workflows/backend.yml)
[![Frontend](https://github.com/PSkrzyp11/AutoServis/actions/workflows/frontend.yml/badge.svg)](https://github.com/PSkrzyp11/AutoServis/actions/workflows/frontend.yml)
[![End-to-end tests](https://github.com/PSkrzyp11/AutoServis/actions/workflows/e2e.yml/badge.svg)](https://github.com/PSkrzyp11/AutoServis/actions/workflows/e2e.yml)
[![Repository quality](https://github.com/PSkrzyp11/AutoServis/actions/workflows/quality.yml/badge.svg)](https://github.com/PSkrzyp11/AutoServis/actions/workflows/quality.yml)

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?logo=fastapi&logoColor=white)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Playwright](https://img.shields.io/badge/E2E-Playwright-2EAD33?logo=playwright&logoColor=white)

<img src="docs/screenshots/landing.png" alt="AutoServis home page with an order moving through the repair steps" width="900">

</div>

---

## Why it exists

Getting a car fixed still runs on phone calls. You call to book, you call to ask whether it is done, and the price lands on the counter when you come to pick it up. The workshop, meanwhile, juggles a paper calendar, a whiteboard of jobs and an invoicing tool that knows nothing about either.

AutoServis puts both sides in one shared, live view of the repair:

- **Drivers** book online, follow every step, approve or reject the estimate before any work starts, chat with the workshop (photos included) and keep a service book that reminds them about the next oil change.
- **Workshops** see every bay on one calendar, move jobs across a live board, price estimates straight from their stock, have invoices issue themselves and read the month at a glance on a dashboard.

The interface speaks Polish (`pl-PL`, `Europe/Warsaw`, PLN) and is built on next-intl, so adding another language is a matter of a translation file.

## A tour

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/booking.png" alt="Booking a visit: service, car, day and a free slot"><br><b>Book in four clicks.</b> Pick a service, a car, a day and a free slot. Double bookings are impossible: the database itself refuses them.</td>
    <td width="50%"><img src="docs/screenshots/estimate-approval.png" alt="Client view of an estimate waiting for approval"><br><b>No surprise bills.</b> The mechanic prices parts and labour, the client approves or rejects with one tap, and only then does the repair start.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/order-board.png" alt="Workshop order board with columns per repair status"><br><b>A live order board.</b> Drag a card with a mouse, a finger or the keyboard. Everyone in the workshop and the client see the change instantly.</td>
    <td><img src="docs/screenshots/staff-order.png" alt="Staff order view with the estimate, the invoice and the chat"><br><b>Everything about a job in one place.</b> Every estimate version, the invoice with payment recording, chat with photos and the car's earlier visits.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/service-book.png" alt="Service book with the maintenance plan and history"><br><b>A service book that thinks ahead.</b> Every repair lands in the car's history, and the plan warns 30 days or 1000 km before the next service is due.</td>
    <td><img src="docs/screenshots/dashboard.png" alt="Manager dashboard with key figures and a revenue chart"><br><b>The workshop at a glance.</b> Revenue, repair times, estimate approval and no-shows, each compared with the period before.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/phone-order.png" alt="Order progress on a phone" width="300"><br>
  <b>Made for the phone in your pocket</b> and a proper web app on the desktop, with a collapsible side menu, breadcrumbs and a three-column order view on wide screens. Every screen is checked for keyboard and screen reader use.
</p>

## One repair, start to finish

This is the exact journey the end-to-end test drives through a real browser on every pull request:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant App as AutoServis
    actor Manager
    actor Mechanic
    Client->>App: Books an oil change for Tuesday 10:00
    App-->>Client: Confirmation email, reminder the day before
    Manager->>App: Checks the car in with the odometer reading
    App-->>Client: "Your car is at the workshop"
    Mechanic->>App: Writes the diagnosis, prices parts from stock and labour
    App-->>Client: The estimate is waiting for your approval
    Client->>App: Approves the estimate
    App->>App: Takes the parts from stock and starts the repair
    Mechanic->>App: Marks the car ready for pickup
    App-->>Client: Invoice PDF by email
    Manager->>App: Records the card payment and closes the order
    App->>App: Adds the visit to the service book and plans the next service
```

## What each role gets

| | |
| --- | --- |
| **Everyone** | Search workshops by city and name, opening hours, upcoming days off and the price list |
| **Drivers** | Booking with live free slots, visit history and cancellation up to 12 hours ahead, repair progress with the diagnosis, estimate approval, chat with photos, invoices with company billing details, a service book with reminders and a PDF export, in-app and email notifications |
| **Mechanics** | The daily calendar per bay with check-in and no-shows, the live order board, diagnosis and estimates built from the inventory, the chat, the car's earlier visits and the parts inventory |
| **Managers** | Everything mechanics have, plus the dashboard, assigning mechanics, recording payments, the invoice list, stock deliveries and corrections, and the workshop's hours, days off, bays and price list |
| **Administrators** | Users and roles, creating workshops and assigning their staff |

## Under the hood

```mermaid
flowchart LR
    Browser -->|"pages and /api/* on one origin"| Next[Next.js 16]
    Next -->|"/api/v1"| API[FastAPI]
    API --> Postgres[(PostgreSQL 16)]
    API -->|"jobs and events"| Redis[(Redis)]
    Worker[ARQ worker] -->|"consumes jobs"| Redis
    Worker -->|"emails"| SMTP[SMTP / Mailpit]
    Worker -->|"PDFs, cleaned photos"| Storage[(SeaweedFS S3)]
    Browser -->|"direct signed upload"| Storage
    Redis -->|"pub/sub"| API
    Browser <-->|"WebSocket"| API
```

| Layer | Built with |
| --- | --- |
| Frontend | Next.js 16 (App Router, React Server Components, Cache Components), TypeScript, TanStack Query, Zustand, next-intl, Tailwind CSS, shadcn/ui, React Hook Form, Zod, Recharts, dnd-kit, openapi-fetch |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic, Pydantic v2, ARQ, structlog, WeasyPrint, Pillow |
| Data | PostgreSQL 16, Redis 7, SeaweedFS (S3 compatible) |
| Quality | pytest, Vitest, Testing Library, Playwright, axe-core, mypy (strict), Ruff, ESLint, Prettier, GitHub Actions |
| Monitoring | structlog logs with request ids, health and readiness probes, optional Sentry for the API, the worker and the web app |

### The parts worth a closer look

- **Double booking is impossible, not just unlikely.** Two `EXCLUDE USING gist` constraints on a generated `tstzrange` stop overlapping appointments on the same bay and for the same car. A test books the last free slot from two transactions at once and expects exactly one winner.
- **No lost updates on the order board.** Every status change carries the status the user saw, the row is locked with `SELECT ... FOR UPDATE`, and a stale move gets `ORDER_STATUS_CONFLICT` instead of silently overwriting someone else's change. The board rolls the card back.
- **Invoice numbers without gaps, even under load.** `FV/YYYY/MM/NNNN` per workshop comes from an `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` counter inside the issuing transaction, so a rolled back invoice never burns a number.
- **Realtime that cannot leak tokens.** The browser trades its session for a one-time WebSocket ticket, events are published only after the database commits (an outbox collected during the request) and every API process fans them out through Redis pub/sub.
- **Photos never pass through the API.** The browser uploads straight to storage with a short-lived signed form; the worker re-encodes the image to WebP and strips every byte of metadata, so GPS coordinates never reach the other side.
- **Money is exact everywhere.** `NUMERIC(12,2)` and `Decimal` on the server, integer grosze (`BigInt`) for the live estimate preview in the browser, the same per-line rounding on both sides.
- **One contract for both sides.** The OpenAPI schema is exported from FastAPI and the TypeScript client is generated from it; CI fails when either side drifts.
- **Sessions that survive theft.** Short-lived access tokens live in memory, refresh tokens rotate on every use, and reusing an old one revokes the whole session family.
- **Accessible by default.** axe-core audits the main pages on every pull request, the order board works with the keyboard and announces moves in Polish, and chart colours are validated for colour blindness and contrast.

<details>
<summary><b>Bookings and the calendar</b></summary>

- Free slots are computed every 15 minutes from the weekly opening hours, days off, the service duration and existing appointments. A slot is free when at least one suitable bay is free for the whole visit, and services can require a bay type such as a tyre bay.
- Clients pick a time and the bay is assigned automatically inside a database savepoint. When two bookings race for the last bay, PostgreSQL may resolve the exclusion check with a deadlock; the losing booking retries, waits for the winner and gets the regular `APPOINTMENT_SLOT_TAKEN` answer, after which the page reloads the free slots.
- Opening hours are local wall-clock times converted to UTC with `zoneinfo`, so daylight saving changes just work.
- A confirmation email follows every booking. A cron job sends reminders 24 hours ahead and claims rows with `FOR UPDATE SKIP LOCKED`, so parallel workers never send the same reminder twice.
- Lead time, booking horizon, the client cancellation deadline and the reminder window are configurable.
- The workshop calendar is a grid with one column per bay and 15-minute rows on larger screens, and a list grouped by bay on phones. Checking a car in records the odometer reading, which can never go below the last known value.

</details>

<details>
<summary><b>Repair orders and the board</b></summary>

- Checking a car in opens an order in the same transaction. Statuses follow an explicit transition map: `RECEIVED → DIAGNOSIS → WAITING_FOR_APPROVAL → (WAITING_FOR_PARTS →) IN_PROGRESS → READY → COMPLETED`, back to diagnosis after a rejected estimate, and `CANCELLED` from any open status except ready for pickup. Anything else returns `INVALID_STATUS_TRANSITION`.
- Every change is kept in the order history with its author and an optional internal note that clients never see.
- Mechanics see all orders of their workshop but move only their own or unassigned ones (moving an unassigned order assigns it). Managers move any order and assign mechanics. Each order in the API lists the moves the signed-in user may make, so the frontend never duplicates the rules.
- Clients get an in-app notification for every status change and an email when the order waits for their approval, is ready for pickup or is cancelled.
- Cards move by dragging the handle, with the keyboard (space to pick up, arrows to jump between columns, space to drop) or from the status list on the card. Moves are optimistic and roll back on errors, and columns the order cannot reach are dimmed.

</details>

<details>
<summary><b>Estimates and the inventory</b></summary>

- Each workshop keeps parts with a SKU, net price, VAT rate, stock and a minimum level. Deliveries and corrections are stock movements with an author and a reason.
- Mechanics build estimates from inventory parts and labour at the workshop's hourly rate. Amounts are computed on the server, rounded per line to the grosz and stored as net, VAT and gross.
- Sending the estimate moves the order to waiting for approval, and only the estimate can move it in or out of that status. A manager can record the client's decision after a phone call, with a required note.
- Approval takes the parts from stock. A missing part sends the order to wait for parts, and managers are notified when anything drops below its minimum. Part rows are always locked in the same order, so two approvals that share parts never deadlock.
- A rejected estimate sends the order back to diagnosis; the next version starts as a copy, and every version stays in the history. A partial unique index allows only one open estimate per order.

</details>

<details>
<summary><b>Chat with photos</b></summary>

- Every order has a conversation between the client and the workshop. Messages cannot be edited or deleted, so the chat stays a record of what was agreed.
- The API hands out a presigned POST valid for five minutes that accepts only the declared image type up to 10 MB. When the message is sent, the API checks that each photo exists, belongs to the author and was not used before, then queues processing after the commit.
- The worker rejects anything that is not a JPEG, PNG or WebP or has too many pixels, applies the camera orientation and rebuilds the pixels without metadata. It stores a 2048 px WebP and a 480 px thumbnail and deletes the original. An hourly job removes uploads that were never sent.
- Download links are short-lived and renewed automatically; a new message creates at most one unread notification per order for the other side.

</details>

<details>
<summary><b>Invoices and payments</b></summary>

- An invoice issues itself when the car is ready for pickup; a manager can issue it earlier once the repair has started. Items are the booked service and the approved estimate, seller and buyer details are copied at issue time, and the invoice keeps a summary per VAT rate.
- Clients can save company billing details (NIP and address) once and get company invoices from then on.
- The worker renders the PDF from a Jinja template with WeasyPrint, stores it and emails it as an attachment. Download links are signed and short-lived.
- Payments are taken at the workshop: a manager records cash, card or transfer, which emails a confirmation. A daily job sends one reminder for invoices still unpaid after three days, and completing an order with an unpaid invoice asks for confirmation.

</details>

<details>
<summary><b>The service book</b></summary>

- Every car has a service book: completed orders from all workshops with their invoice items, plus entries the owner adds for service done elsewhere.
- A maintenance catalogue drives the plan: oil every 12 months or 15 000 km, technical inspection every 12 months, brake fluid every 24 months, air conditioning every 12 months and the timing belt every 60 months or 120 000 km. Managers tag the services in their price list, so a completed order counts automatically.
- Each item is fine, due soon, overdue or unknown. A daily job sends one email and in-app reminder per state and cycle, guaranteed by a unique key, and owners can switch reminders off per car.
- Staff see the car's earlier visits in their own workshop only; other workshops' orders and the owner's own entries stay private. The owner can download the whole book as a PDF.

</details>

<details>
<summary><b>The manager dashboard</b></summary>

- One endpoint returns the key figures for a period (the last 30 days by default, up to a year) and for the period of the same length right before it: invoiced and paid revenue, orders opened, completed and cancelled, mean and median repair time, estimate approval and no-show rates.
- It also returns a revenue series (daily up to 31 days, weekly from Mondays beyond that), the top five services, each mechanic's workload and the workshop right now: open orders by status, unassigned orders, unpaid invoices, appointments today and tomorrow and parts below their minimum.
- Every figure is an SQL aggregate over the live tables in the workshop's time zone. The period lives in the address, so a view can be shared, and every chart has a table view.

</details>

<details>
<summary><b>Security, errors and internationalisation</b></summary>

- Passwords are hashed with Argon2id. Sign-in, registration and password reset are rate limited in Redis. The refresh token is an `HttpOnly` cookie scoped to the auth endpoints and stored as a SHA-256 hash.
- Next.js rewrites `/api/*` to the backend, so the browser talks to a single origin and no CORS is needed for the API.
- Roles are `CLIENT`, `MECHANIC`, `MANAGER` and `ADMIN`; workshop data is scoped by membership.
- Every error has the same shape, and the frontend translates the code:

  ```json
  { "error": { "code": "APPOINTMENT_SLOT_TAKEN", "message": "This time has just been booked by someone else", "details": {} } }
  ```

- Translation keys are type-checked, so a new backend error code without a translation fails the build. Polish URLs such as `/logowanie` map to route folders through next-intl.
- Public pages are rendered on the server with Partial Prerendering: a static shell is served at once and workshop data streams in.

</details>

## Run it locally

You only need Docker (Docker Desktop or Docker Engine with Compose v2) and Git. Everything else runs in containers.

```bash
git clone https://github.com/PSkrzyp11/AutoServis.git
cd AutoServis
cp .env.example .env
```

Put a random string of at least 32 characters in `JWT_SECRET_KEY` and at least 16 characters in `S3_SECRET_ACCESS_KEY`, then start everything:

```bash
docker compose up --build
```

Load the demo data: two workshops in Warsaw and Kraków with their staff, clients, cars and about four months of history, so the dashboard and the service books have something to show.

```bash
docker compose exec backend python -m app.cli seed-demo
docker compose exec backend python -m app.cli create-admin --email admin@example.com --full-name "Administrator"
```

| Open | Address |
| --- | --- |
| The app | http://localhost:3000 |
| API docs (Swagger UI) | http://localhost:8000/docs |
| Captured emails (Mailpit) | http://localhost:8025 |
| Readiness probe | http://localhost:8000/health/ready |

Every demo account uses the password from `DEMO_USER_PASSWORD` in `.env`:

| Try it as | Email |
| --- | --- |
| Manager in Warsaw | `tomasz.wisniewski@example.com` |
| Mechanic in Warsaw | `marek.kaminski@example.com` |
| Manager in Kraków | `katarzyna.lewandowska@example.com` |
| Driver with an overdue oil change | `magdalena.jankowska@example.com` |
| Driver with an estimate waiting for approval | `agnieszka.krawczyk@example.com` |

The seed is idempotent and refuses to run in production. The demo content lives in `backend/app/seed/data/pl/demo.json` and is validated with the same schemas as the API.

## Tests and quality

| Suite | What it covers | Run it |
| --- | --- | --- |
| Backend | 368 pytest tests: services, API endpoints, migrations, real two-transaction races, the seeder | `docker compose run --rm backend pytest --cov` |
| Frontend | 204 Vitest and Testing Library tests: pure logic, forms and screens | `docker compose run --rm --no-deps frontend pnpm test` |
| End to end | Playwright on the production images: the full repair above, the service book, the dashboard, role access and an axe accessibility audit | `sh scripts/run-e2e.sh` |
| Static checks | mypy in strict mode, Ruff, TypeScript in strict mode, ESLint, Prettier, Alembic drift check | see the CI workflows |

The end-to-end run starts its own Compose project with a freshly seeded database and no published ports, so it never touches your development stack, and it cleans up after itself. The same setup refreshes the screenshots in this README:

```bash
sh scripts/run-e2e.sh pnpm screenshots
```

Every pull request runs all of it on GitHub Actions, together with a build of the production images.

<details>
<summary><b>Day-to-day commands</b></summary>

```bash
docker compose run --rm backend ruff format .
docker compose run --rm backend ruff check .
docker compose run --rm backend mypy app alembic tests
docker compose run --rm backend alembic upgrade head
docker compose run --rm --no-deps frontend pnpm lint
docker compose run --rm --no-deps frontend pnpm typecheck
docker compose run --rm --no-deps frontend pnpm build
```

After changing an endpoint or a schema, export the contract and regenerate the typed client:

```bash
docker compose run --rm backend python -m app.cli export-openapi --output openapi.json
cd frontend && pnpm generate:api
```

</details>

## Monitoring

Logs are structured with structlog and switch to JSON lines with `LOG_JSON=true`, every request carries an id, and the API exposes liveness and readiness probes. Error tracking with Sentry is optional and switches on only when a DSN is set:

| Variable | Used by |
| --- | --- |
| `SENTRY_DSN` | the API and the background worker |
| `NEXT_PUBLIC_SENTRY_DSN` | the web app, in the browser and on the server |
| `APP_RELEASE` | tags every event with the deployed version, for example a commit hash |

Without a DSN nothing is sent and the browser never even downloads the Sentry SDK. Personal data is not attached to events.

## Project layout

```
.
├── backend          FastAPI app: api → services → repositories, models, Alembic migrations,
│                    ARQ worker, WebSocket hub, Polish email and PDF templates, demo seed
├── frontend         Next.js app: routes in src/app, one folder per feature in src/features,
│                    translations in messages/pl.json, API types generated from openapi.json
├── e2e              Playwright tests, accessibility audit and the screenshot script
├── docs/screenshots Screenshots used in this README
├── infra            Database bootstrap for local development
└── scripts          Helper scripts, including the end-to-end runner
```

## Not in scope yet

- Online card payments (payments are recorded at the workshop)
- Corrective invoices and the Polish national e-invoicing system (KSeF)
- A production deployment setup
- Interface languages other than Polish (the translation layer is ready for them)
