# AutoServis

AutoServis is a web platform that connects car owners with car repair workshops. It covers the full lifecycle of a repair order: booking a slot, vehicle intake, diagnosis, cost estimate and client approval, repair, invoice and payment.

The user interface is in Polish because the target users are Polish clients and workshops. Everything aimed at developers (code, API, documentation, commits) is in English.

> Status: **Stage 7 of 8 completed** — public workshop search, client vehicles, online booking, a daily workshop calendar, service orders on a live Kanban board, repair estimates with client approval, workshop inventory, an order chat with photos, PDF invoices with payments recorded by the workshop, a vehicle service book with maintenance reminders, a manager dashboard and in-app notifications.

## Features

| Who | What |
| --- | --- |
| Everyone | Search workshops by city and name (`/warsztaty`), see opening hours, upcoming closures and the price list |
| Client | Register, sign in, manage profile and vehicles (`/pojazdy`) with VIN and plate validation; keep a service book per vehicle (`/pojazdy/[id]/ksiazka-serwisowa`) with the maintenance plan, the history from workshops and own entries, reminders and a PDF export |
| Client | Follow repair orders (`/zlecenia`) with a progress bar, the diagnosis and the status history, accept or reject repair estimates, talk to the workshop with photos, see and download invoices and keep billing details for company invoices in the account; get live notifications under the bell icon and emails for key status changes |
| Client | Book a visit (`/warsztaty/[slug]/rezerwacja`): pick a service, vehicle, day and free time slot; see upcoming and past visits and cancel them up to 12 hours ahead (`/wizyty`) |
| Mechanic | Order board (`/panel/zlecenia`) with drag and drop, keyboard support and live updates, order details with diagnosis, estimates built from the inventory, a chat with the client and photos, status notes and history; inventory (`/panel/magazyn`); daily workshop calendar (`/panel/kalendarz`) with appointments per bay, vehicle check-in with the odometer reading and no-show marking; read-only workshop data, opening hours, bays, services and team |
| Manager | A dashboard (`/panel/pulpit`) with key figures for a chosen period compared with the period before, a revenue chart, top services, mechanic workload and the current state of the workshop; everything a mechanic sees plus issuing invoices early, recording payments, the invoice list (`/panel/faktury`), moving any order, assigning mechanics, cancelling appointments and editing workshop data, opening hours, closures, bays and the price list with a required bay type per service |
| Administrator | Manage users and roles (`/admin/uzytkownicy`), create and deactivate workshops and assign staff (`/admin/warsztaty`) |

## Tech stack

| Area | Technologies |
| --- | --- |
| Frontend | Next.js 16 (App Router, React Server Components, Cache Components), TypeScript, next-intl, TanStack Query, Zustand, Tailwind CSS, shadcn/ui, React Hook Form, Zod, openapi-fetch |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic, Pydantic v2, ARQ, structlog |
| Data | PostgreSQL 16, Redis 7, SeaweedFS as S3 compatible object storage |
| Quality | Ruff, mypy (strict), pytest, ESLint, Prettier, Vitest, Testing Library, GitHub Actions |
| Local tooling | Docker Compose, uv, pnpm, Mailpit |
| Images | Pillow (metadata removal, WebP conversion, thumbnails), aiobotocore |

## Getting started

Requirements: Docker Desktop (or Docker Engine with Compose v2) and Git.

```bash
git clone https://github.com/PSkrzyp11/AutoServis.git
cd AutoServis
cp .env.example .env
```

Set `JWT_SECRET_KEY` in `.env` to a random string of at least 32 characters and `S3_SECRET_ACCESS_KEY` to a random string of at least 16 characters, then start the stack:

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Web application | http://localhost:3000 |
| API documentation (Swagger UI) | http://localhost:8000/docs |
| Readiness probe | http://localhost:8000/health/ready |
| Mailpit (captured emails) | http://localhost:8025 |
| Object storage (S3 API) | http://localhost:8333 |

The `migrate` service applies database migrations and prepares the photo bucket (`python -m app.cli init-storage`) before the API and the worker start.

Create an administrator account:

```bash
docker compose exec backend python -m app.cli create-admin --email admin@autoservis.pl --full-name "Administrator"
```

Load demo data (two workshops in Warsaw and Kraków, their staff, clients, vehicles and about four months of order history):

```bash
docker compose exec backend python -m app.cli seed-demo
```

The command is idempotent and refuses to run when `APP_ENV=production`. Orders and their history are only added to workshops that have no orders yet, so a database seeded before this version needs a reset (`docker compose down -v`) to show the generated history. All demo accounts use the password from `DEMO_USER_PASSWORD` in `.env`, for example:

| Role | Email |
| --- | --- |
| Manager (Warsaw) | `tomasz.wisniewski@example.com` |
| Mechanic (Warsaw) | `marek.kaminski@example.com` |
| Manager (Kraków) | `katarzyna.lewandowska@example.com` |
| Client | `magdalena.jankowska@example.com` |

Demo content lives in `backend/app/seed/data/pl/demo.json` and is validated with the same schemas as the API.

## Development commands

All tooling runs inside containers, so nothing except Docker has to be installed locally.

### Backend

```bash
docker compose run --rm backend ruff format .
docker compose run --rm backend ruff check .
docker compose run --rm backend mypy app alembic tests
docker compose run --rm backend pytest --cov
docker compose run --rm backend alembic upgrade head
docker compose run --rm backend python -m app.cli export-openapi --output openapi.json
```

### Frontend

```bash
docker compose run --rm --no-deps frontend pnpm lint
docker compose run --rm --no-deps frontend pnpm typecheck
docker compose run --rm --no-deps frontend pnpm test
docker compose run --rm --no-deps frontend pnpm build
```

### End-to-end tests

Playwright drives a real Chromium against the production images of the whole stack. The run uses its own Compose project with a freshly seeded database and no published ports, so it never touches the development stack:

```bash
sh scripts/run-e2e.sh
```

The suite walks a new client from registration through booking, check-in, diagnosis, the estimate, approval, the invoice and the card payment, checks the service book, the manager dashboard and role access, and runs an axe accessibility audit on the main pages. The HTML report lands in `e2e/playwright-report`.

### API contract

`backend/openapi.json` is the contract between the backend and the frontend. After changing an endpoint or schema:

1. Export the schema with `python -m app.cli export-openapi --output openapi.json` (backend).
2. Regenerate the typed client with `pnpm generate:api` (frontend).

CI fails when either file is out of date.

## Architecture

```mermaid
flowchart LR
    Browser -->|"pages, /api/* rewrite"| Next[Next.js]
    Next -->|"/api/v1"| API[FastAPI]
    API --> Postgres[(PostgreSQL)]
    API --> Redis[(Redis)]
    API -->|enqueue jobs| Redis
    Worker[ARQ worker] -->|consume jobs| Redis
    Worker --> Mailpit[SMTP / Mailpit]
    Browser -->|"signed photo upload"| Storage[(SeaweedFS S3)]
    API -->|"sign links, check uploads"| Storage
    Worker -->|"clean and resize photos"| Storage
    API -->|publish events| Redis
    Redis -->|pub/sub| API
    Browser <-->|WebSocket| API
```

### Backend layers

```
backend/app
├── api            HTTP routers, versioned under /api/v1, request and response mapping only
├── services       business logic, transactions and authorization rules
├── repositories   database access with SQLAlchemy
├── models         SQLAlchemy models
├── schemas        Pydantic request and response models
├── core           configuration, security, errors, logging, infrastructure clients
├── workers        ARQ background tasks and task queue abstraction
├── ws             WebSocket gateway, connection manager and Redis pub/sub hub
└── templates/pl   Polish email and document templates
```

Routers call services, services call repositories. Business logic never lives in routers.

### Error format

Every error response has the same shape. The frontend maps `code` to a Polish message.

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password",
    "details": {}
  }
}
```

Validation errors use the `VALIDATION_ERROR` code and list invalid fields in `details.fields`.

### Authentication

- Sign in returns a short-lived access token (JWT, 15 minutes) that the frontend keeps in memory.
- The refresh token is an opaque random value stored as a SHA-256 hash in the database and sent to the browser as an `HttpOnly`, `SameSite=Lax` cookie scoped to `/api/v1/auth`.
- Every refresh rotates the refresh token. Reusing an already rotated token revokes the whole session family, which protects against stolen tokens.
- Passwords are hashed with Argon2id. Sign in, registration and password reset are rate limited in Redis.
- Next.js rewrites `/api/*` to the backend, so the browser talks to a single origin and no CORS configuration is needed.
- Roles: `CLIENT`, `MECHANIC`, `MANAGER`, `ADMIN`. Endpoints declare required roles through FastAPI dependencies.
- Workshop data is scoped by membership: mechanics and managers only reach workshops they are assigned to, managers can change them, administrators can access all of them.

### Domain rules

- Money is stored as `NUMERIC(12,2)` and handled with `Decimal`. Prices are kept net with a VAT rate (0, 5, 8 or 23 percent) and serialized as strings with two decimal places.
- Opening hours are stored as local wall-clock times in the workshop time zone (`Europe/Warsaw`), with ISO weekdays where 1 is Monday.
- VINs and plate numbers are normalized to upper case without spaces. A VIN is unique among vehicles that are not deleted, so a sold car can be added to a new account.
- Vehicles are soft deleted to keep their service history.

### Bookings

- Free slots are computed every 15 minutes from the weekly opening hours, closure days, the service duration and existing appointments. A slot is free when at least one suitable bay is free for the whole duration. Services can require a bay type, for example a tire bay.
- Clients pick a time, the bay is assigned automatically inside a database savepoint.
- Double booking is impossible at the database level. Two `EXCLUDE USING gist` constraints on a generated `tstzrange` column prevent overlapping active appointments on the same bay and for the same vehicle. A concurrency test books the last free slot from two transactions at once and expects exactly one winner.
- When two transactions insert conflicting rows at the same moment, PostgreSQL can resolve the exclusion check with a deadlock instead of a constraint violation. The losing booking retries the insert on the same bay, waits for the winner and then gets the regular `APPOINTMENT_SLOT_TAKEN` answer.
- Opening hours are local wall-clock times. Slots are converted to UTC with `zoneinfo`, so daylight saving time changes are handled.
- A confirmation email is sent after booking. An ARQ cron job runs every 15 minutes and sends reminders 24 hours ahead, claiming rows with `FOR UPDATE SKIP LOCKED` so that parallel workers never send the same reminder twice.
- Booking rules are configurable in `.env`: lead time, booking horizon, client cancellation deadline and reminder window.
- The booking page shows the next three weeks with closed days disabled. When someone takes the chosen slot first, the API returns `APPOINTMENT_SLOT_TAKEN` and the page reloads free slots.
- The workshop calendar is a grid with one column per bay and 15 minute rows on larger screens and a list grouped by bay on phones.

### Service orders

- Checking a vehicle in on the workshop calendar opens a service order in status `RECEIVED` in the same transaction. A checked-in appointment can no longer be cancelled; the order is cancelled instead.
- Order statuses follow an explicit transition map in `app/services/order_workflow.py`: `RECEIVED → DIAGNOSIS → WAITING_FOR_APPROVAL → (WAITING_FOR_PARTS →) IN_PROGRESS → READY → COMPLETED`, back from `WAITING_FOR_APPROVAL` to `DIAGNOSIS` after a rejected estimate, and `CANCELLED` from every open status except `READY`. Any other change returns `INVALID_STATUS_TRANSITION`. Asking the client for approval requires a diagnosis.
- Every change is stored in `order_status_history` with the author and an optional note. Clients see the history without internal notes.
- A status change states the status the user saw (`expected_status`). The order row is locked with `SELECT ... FOR UPDATE`, so when two people move the same card at once the second one gets `ORDER_STATUS_CONFLICT` instead of silently overwriting the first change. A test runs both changes in parallel transactions.
- Mechanics see all orders of their workshop but change only orders assigned to them or unassigned ones; moving an unassigned order assigns it to them. Managers can change any order and assign mechanics. Each order in the API lists the transitions the signed in user may perform, so the frontend does not duplicate the rules.
- Clients receive an in-app notification for every status change and an email (Polish template) when the order waits for their approval, is ready for pickup or is cancelled. Mechanics are notified when a manager assigns them an order.

### Estimates and inventory

- Every workshop keeps its parts in stock with a SKU, net price, VAT rate, quantity and minimum level (`/api/v1/workshops/{id}/parts`). Managers add parts, record deliveries and corrections, and every change is stored as a stock movement with its author and reason.
- Mechanics prepare an estimate from inventory parts and labor hours. Part prices default to the inventory price and labor to the workshop hourly rate. Amounts are calculated on the server with `Decimal`, rounded per line to grosze and stored as net, VAT and gross.
- Sending the estimate moves the order to `WAITING_FOR_APPROVAL`. Only the estimate can move the order into or out of that status: staff cannot do it by hand (`ESTIMATE_REQUIRED`).
- The client accepts or rejects the estimate with one click. A manager can record the decision on the client's behalf after a phone call, with a required note kept in the order history.
- Acceptance takes the parts from stock and starts the repair. When a part is missing, the stock goes below zero, the order waits for parts and managers see the shortage in the low stock list. Managers get an in-app notification and an email when a part drops below its minimum.
- Part rows are locked in the same order (by id) during acceptance, so two acceptances sharing parts never deadlock. A test accepts two estimates with the same parts in reverse order at the same time.
- A rejected estimate sends the order back to diagnosis; the next version starts as a copy of the rejected one, and all versions stay in the history. Only one estimate per order can be in progress, enforced by a partial unique index.
- In the staff order view the estimate editor searches the workshop inventory, adds labor at the workshop hourly rate (set in the workshop tab), warns when a part is missing from stock and previews the totals with the same per line rounding as the server, using `BigInt` grosze instead of floating point numbers. Unsaved changes trigger a warning before leaving the page.
- Clients see the pending estimate in their order with every item and the totals, accept it after a confirmation or reject it with an optional reason. Older versions stay available in a collapsible history.
- The inventory tab (`/panel/magazyn`) lists parts with search, a below minimum filter, sorting and paging. Managers add and edit parts, record deliveries and corrections and see the movement history with links to orders. Low stock notifications open the inventory filtered to the part.
### Order chat with photos

- Every order has a conversation between the client and the workshop (`/api/v1/orders/{id}/chat` for the client, `/api/v1/workshops/{id}/orders/{id}/chat` for staff). Every member of the workshop can write. Messages cannot be edited or deleted, so the chat stays a record of what was agreed, and closed orders keep a read-only chat.
- Photos never pass through the API. The browser asks for an upload form, the API stores a pending attachment and returns an S3 presigned POST valid for 5 minutes that only accepts the declared image type and at most 10 MB, and the browser posts the file straight to storage. The bucket allows browser uploads only from the frontend origin (CORS).
- When the message is sent, the API checks that each photo really exists in storage, belongs to the author and was not sent before (rows are locked), then queues processing after the commit.
- The ARQ worker opens the file with Pillow, rejects anything that is not a JPEG, PNG or WebP image or has too many pixels, applies the camera orientation and rebuilds the pixels without any metadata, so GPS coordinates and camera details never reach other users. It stores a WebP image (up to 2048 px) and a thumbnail (480 px), deletes the original and notifies both sides through the realtime channel.
- Messages list newest pages first with a cursor (`before`) and return short lived signed download links. An hourly job removes uploads that were never sent.
- A new message creates at most one unread notification per order for the other side: the client, or the assigned mechanic, or the managers when nobody is assigned. Reading the chat marks those notifications as read.
- In both order views the chat loads the newest messages first with a button for older ones, groups them by day in the Warsaw time zone and scrolls to the newest message. The composer accepts up to 5 photos with previews, rejects other file types and files over 10 MB before upload and shows the upload progress; Ctrl+Enter sends.
- Thumbnails open in an accessible dialog with the full photo. While photos are processed the chat refreshes every few seconds, and signed links are renewed every 10 minutes before they expire. The `chat.changed` event updates an open chat at once, and an open chat marks new messages as read.

### Invoices

- An invoice is issued automatically when an order moves to ready for pickup; a manager can issue it earlier once the repair has started. Each order has at most one invoice.
- Items are the booked service and the items of the accepted estimate. Amounts are rounded per line like estimates, the invoice keeps a summary per VAT rate, and seller and buyer details are copied at issue time so later edits of the workshop or the client profile never change an issued invoice.
- The buyer is the client, or the company with its NIP and address when the client saved billing details in the account (`/api/v1/users/me/billing-profile`).
- Numbers follow `FV/YYYY/MM/NNNN` per workshop and month without gaps: the counter row is incremented with `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` inside the issuing transaction, so parallel invoices wait for each other and a rolled back invoice does not burn a number. A test takes numbers from three transactions at once.
- The ARQ worker renders the PDF from a Jinja template with WeasyPrint, stores it in object storage and emails it to the client as an attachment. Download links are short lived and signed; when a document is missing the API answers `INVOICE_PDF_NOT_READY` and queues it again.
- Payments are taken at the workshop: a manager records cash, card or transfer, which emails a confirmation. A daily job sends one reminder for invoices unpaid after three days.
- In the app, clients see the invoice in their order with the items, the VAT summary and a PDF download, and keep billing details in their account. Staff see the invoice card in the order with the PDF, managers issue invoices early and record payments, and the workshop invoice list filters by status and searches by number or buyer. Completing an order with an unpaid invoice shows a warning and asks for confirmation.
- Out of scope for this portfolio project: online payments, corrective invoices and the national e-invoicing system KSeF.

### Vehicle service book

- Every vehicle has a service book (`/api/v1/vehicles/{id}/service-book`): completed orders from all workshops with their invoice items, plus own entries the owner adds for service done elsewhere (date, mileage, optional maintenance item and workshop name). Dates in the future are rejected.
- A fixed maintenance catalog drives the plan: oil change every 12 months or 15 000 km, technical inspection every 12 months, brake fluid every 24 months, air conditioning every 12 months, timing belt every 60 months or 120 000 km. Managers tag a service in the price list with the maintenance item it covers, so a completed order counts automatically. Each item is OK, due soon (30 days or 1000 km ahead), overdue or unknown without history; the plan is computed on read in pure, unit tested code.
- Staff enter the odometer reading at check-in. It is stored on the order and becomes the vehicle mileage, and a reading lower than the last known one is rejected with `MILEAGE_LOWER_THAN_RECORDED`.
- Staff see the earlier visits of the vehicle in their own workshop only (`/vehicle-history` on an order); orders from other workshops and the owner's own entries stay private.
- A daily ARQ job sends an email and an in-app notification when an item becomes due soon or overdue. A row in `maintenance_reminders` with a unique key per vehicle, item, cycle and state guarantees one reminder per state and cycle, and owners can turn reminders off per vehicle.
- The owner downloads the service book as a PDF rendered on request with WeasyPrint.
- In the app the service book page lists the plan with items needing attention first and the days or kilometres left, the merged history with invoice items, a form for own entries and the reminders switch. Managers pick the maintenance item in the price list, and the staff order view shows the intake mileage and the earlier visits in the same workshop. Maintenance reminders in the notification bell open the service book of the vehicle.

### Manager dashboard

- `GET /api/v1/workshops/{id}/dashboard` returns key figures for a period (the last 30 days by default, at most 366 days) and for the period of the same length right before it: invoiced and paid revenue, orders opened, completed and cancelled, mean and median repair time, estimate acceptance rate and the no-show rate.
- It also returns a revenue series (daily up to 31 days, weekly from Mondays above that), the top five services, the workload of each mechanic and a snapshot of the workshop now: open orders by status, unassigned orders, unpaid invoices, appointments today and tomorrow and parts below their minimum.
- Every figure is an SQL aggregate over existing tables, with dates local to the workshop; only managers of the workshop and administrators can read it.
- The dashboard page (`/panel/pulpit`) is the managers' start page in the panel. It shows the workshop right now (appointments today and tomorrow, orders without a mechanic, unpaid invoices, parts below minimum, open orders by status, each linking to the matching view) above a period filter (7, 30 or 90 days or a custom range, kept in the address so a view can be shared). Below the filter come six key figures with their change against the previous period, coloured by whether the change is good or bad, a Recharts revenue chart with a legend, tooltips and a table view, the top services and the mechanic workload. Mechanics do not see the tab.
- Chart colours come from a palette checked for colour blindness and contrast against the card background in both themes, and every chart has a text or table equivalent.
- The demo seed generates about four months of history from patterns in `demo.json` with a fixed random seed: completed and cancelled orders, rejected estimates, unpaid invoices and no-shows. Generated estimates do not take parts from stock, and selected vehicles are kept out so their maintenance stays overdue in the service book.

### Realtime updates

- The browser asks `POST /api/v1/realtime/tickets` for a one-time ticket (stored hashed in Redis for 30 seconds) and opens `ws://.../api/v1/realtime/socket?ticket=...`. The access token never appears in a URL, and the `Origin` header is checked against an allow list.
- A ticket lists the channels the user may listen to: their own notification channel and the channels of workshops they work in.
- Services publish small events (`order.changed`, `appointment.changed`, `notification.created`, `chat.changed`) to Redis only after the database transaction commits, through an outbox collected during the request. Clients react by reloading data through the REST API.
- Every API process subscribes to `realtime:*` in Redis and forwards messages to its own WebSocket connections, so events reach users connected to any process.
- The frontend keeps one connection per signed in user. Each event invalidates the matching TanStack Query caches, reconnects use exponential backoff (1 s up to 30 s) and every reconnect refreshes all data to catch up with missed events. The connection state lives in a small Zustand store shown on the order board.
- On the order board a card can be moved by dragging its handle with a mouse or a finger, with the keyboard (space to pick up, arrows to jump between columns, space to drop) or with the status list on the card. Moves are applied optimistically and rolled back when the API returns an error such as `ORDER_STATUS_CONFLICT`. Columns the order cannot move to are dimmed, and screen readers get Polish announcements for every step.
### Internationalization

- UI texts live only in `frontend/messages/pl.json` with English keys such as `auth.login.submit`. The structure is ready for additional locales.
- Translation keys are type-checked. Adding a new backend error code without a Polish translation fails the TypeScript build.
- Polish URLs (`/logowanie`, `/konto`) map to English route folders through next-intl pathnames.
- Public pages (`/warsztaty`) are rendered on the server with Partial Prerendering: a static shell is served immediately and workshop data is streamed in, so search engines see the full content.
- Signed-in areas are client-side guarded and fetch data with TanStack Query through the typed API client.
- Dates, numbers and amounts are formatted for `pl-PL` in the `Europe/Warsaw` time zone. All timestamps are stored in UTC.
- Texts generated by the backend for users (emails, documents) use templates in `backend/app/templates/pl`.

## Conventions

- **No comments in code or configuration.** Names, types, enums and small functions explain the code. API documentation comes from FastAPI parameters. `scripts/check_no_comments.py` and an ESLint rule enforce this in CI.
- **English for developers, Polish for users.** Code, commits, logs and API messages are English. UI texts are Polish and go through i18n.
- **Strict typing.** mypy runs in strict mode and TypeScript runs in strict mode with `noUncheckedIndexedAccess`.
- **Conventional Commits** for commit messages and one branch per stage.

## Roadmap

1. ✅ Monorepo foundation, Docker Compose, configuration, health checks, CI, i18n, authentication and RBAC
2. ✅ Workshops, vehicles, service bays and demo seed data
3. ✅ Bookings and calendar with database-level double booking protection
4. ✅ Repair orders, state machine, Kanban board, WebSockets, notifications
5. ✅ Cost estimates, inventory, chat with photo attachments
6. ✅ PDF invoices, payments recorded by the workshop, background emails
7. ✅ Vehicle service book with maintenance reminders and the manager dashboard
8. End-to-end tests, UI polish, monitoring and deployment
