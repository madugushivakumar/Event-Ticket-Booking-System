# Event Ticket Booking System

A production-quality, full-stack **Event Ticket Booking System** built with TypeScript, Express, Prisma, PostgreSQL, React, Vite, and Tailwind CSS using Test-Driven Development (TDD).

---

## Project Overview

EventBook enables attendees to discover upcoming events, search and filter by multiple criteria, book tickets atomically without overselling, and manage or cancel eligible reservations. Administrators can create, update, add seats to, and delete events through a role-protected dashboard.

### Intended Users
- **Attendees (`USER`)**: Browse upcoming events, filter/search events, reserve seats, view booking history, and cancel eligible bookings before an event starts.
- **Administrators (`ADMIN`)**: Manage event inventory (create, update, add seats, delete events without booking history).

### Technology Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Lucide Icons
- **Backend**: Node.js, TypeScript, Express, Prisma ORM, PostgreSQL, JWT (`jsonwebtoken`), `bcrypt`, Zod, Pino, Helmet, CORS, `express-rate-limit`, Swagger/OpenAPI (`swagger-ui-express`)
- **Testing & Quality**: Vitest, Supertest, React Testing Library, Playwright, ESLint, GitHub Actions, Docker & Docker Compose

---

## Features

- **Authentication & Security**: User registration with email normalization, strong password policy, `bcrypt` hashing, JWT authentication, and rate-limited `/api/auth/*` endpoints. Public registration always assigns `USER` role.
- **Role-Based Authorization**: Server-enforced `ADMIN` and `USER` roles (`requireRole('ADMIN')`).
- **Event Management**: Create, update, delete (protected when bookings exist), and atomically add seats (`POST /api/events/:id/add-seats`).
- **Search & Filtering**: Case-insensitive search by name and venue, category filter (`concert`, `conference`, `sports`, `theatre`), date range, price range, and pagination. Past events are excluded from public listings.
- **Atomic Booking & Concurrency Control**: PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) inside `prisma.$transaction` guarantees zero overselling under concurrent requests, decimal-safe pricing (`Prisma.Decimal`), and immutable historical prices.
- **Safe Cancellation**: Ownership verification, pre-start timing check, single atomic seat restoration, and preserved `CANCELLED` booking history.
- **Responsive SPA**: Accessible React frontend supporting desktop, tablet, and mobile viewports with loading, empty, validation, and error states.

---

## Architecture

```
+-------------------+        HTTP/JSON (Bearer JWT)       +---------------------+
|   React + Vite    |  -------------------------------->  |   Express REST API  |
|  (apps/web, 5173) |  <--------------------------------  |   (apps/api, 4000)  |
+-------------------+                                     +---------------------+
                                                                     |
                                                              Prisma ORM + Tx
                                                                     |
                                                          +---------------------+
                                                          |   PostgreSQL 18     |
                                                          |  (users, events,    |
                                                          |   bookings)         |
                                                          +---------------------+
```

### Monorepo Structure
- `packages/shared`: Shared TypeScript types and constants (`UserRole`, `BookingStatus`, `EVENT_CATEGORIES`).
- `apps/api`: Modular Express backend (`config/`, `common/`, `middleware/`, `modules/auth|events|bookings/`, `prisma/`, `tests/`).
- `apps/web`: React SPA (`components/`, `layouts/`, `pages/`, `features/auth|bookings/`, `services/`, `utils/`, `types/`, `tests/`).
- `docs/`: [Requirement Traceability Matrix](docs/requirement-traceability-matrix.md).
- `reports/`: [Test Execution & Coverage Report](reports/test-report.md).
- `screenshots/`: Genuine screenshots captured during Playwright E2E runs.
- `prompts/`: Exported AI conversation transcript.

### Booking Transaction Workflow
1. Client sends `POST /api/events/:id/book` with `{ tickets }`.
2. `authenticate` verifies JWT; `validateRequest` validates UUID and integer `tickets >= 1`.
3. `PrismaBookingsRepository.bookTicketsAtomically` starts `prisma.$transaction`:
   - Acquires `SELECT ... FOR UPDATE` row lock on the target event.
   - Verifies event exists, `startDateTime > now`, and `availableSeats >= tickets`.
   - Computes `totalPrice = unitPrice * tickets` using `Prisma.Decimal`.
   - Decrements `availableSeats` and inserts `CONFIRMED` booking with unique `bookingReference`.

---

## Database Design

- **`users`**: `id` (UUID), `name`, `email` (unique, normalized lowercase), `password_hash`, `role` (`USER` | `ADMIN`), timestamps.
- **`events`**: `id` (UUID), `event_code` (unique), `name`, `description`, `venue`, `category`, `start_date_time` (`TIMESTAMPTZ`), `ticket_price` (`DECIMAL(10,2)`), `total_seats`, `available_seats`, timestamps.
  - Indexed on `start_date_time`, `category`, `venue`, `ticket_price`.
  - Database `CHECK` constraints enforce `ticket_price >= 0`, `total_seats > 0`, `available_seats >= 0`, and `available_seats <= total_seats`.
- **`bookings`**: `id` (UUID), `booking_reference` (unique), `user_id` (FK `RESTRICT`), `event_id` (FK `RESTRICT`), `tickets`, `unit_price_at_booking` (`DECIMAL(10,2)`), `total_price` (`DECIMAL(12,2)`), `booked_at` (`TIMESTAMPTZ`), `status` (`CONFIRMED` | `CANCELLED`), timestamps.
  - Database `CHECK` constraints enforce `tickets >= 1`, `unit_price_at_booking >= 0`, `total_price >= 0`.

---

## Prerequisites

- **Node.js**: `>= 20.0.0` (verified on `v24.0.0`)
- **npm**: `>= 10.0.0` (verified on `11.3.0`)
- **PostgreSQL**: `>= 16` (verified on `18.6`)
- **Docker** (optional, for containerized PostgreSQL/API via `docker-compose.yml`)

---

## Local Installation & Running

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` (and `apps/api/.env`) and set `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, and admin bootstrap credentials.
3. **Build shared package & generate Prisma client**:
   ```bash
   npm run build --workspace=@etbs/shared
   npx --workspace=@etbs/api prisma generate
   ```
4. **Apply migrations & seed development data**:
   ```bash
   npx --workspace=@etbs/api prisma migrate deploy
   npm run prisma:seed --workspace=@etbs/api
   ```
5. **Start API and Web servers**:
   ```bash
   npm run dev:api
   npm run dev:web
   ```
   - Frontend: `http://localhost:5173`
   - API: `http://localhost:4000/api`
   - Swagger/OpenAPI UI: `http://localhost:4000/api/docs`

---

## Environment Variables

See `.env.example` for all supported variables:
- `DATABASE_URL` / `TEST_DATABASE_URL`: PostgreSQL connection strings.
- `PORT`: API server port (default `4000`).
- `CORS_ORIGIN`: Allowed frontend origin (default `http://localhost:5173`).
- `JWT_SECRET`: Signing secret (minimum 32 characters; never commit real secrets).
- `JWT_EXPIRES_IN`: Token lifetime (default `1d`).
- `BCRYPT_ROUNDS`: Password hashing cost factor (default `10`).
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`: Development-only seed administrator credentials.
- `VITE_API_URL`: Frontend API base URL.

---

## API Documentation

Interactive OpenAPI 3.0.3 documentation is available at `/api/docs` (and JSON spec at `/api/docs.json`).

| Method | Path | Auth | Role | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | - | Health & DB connectivity check |
| `POST` | `/api/auth/register` | Public | - | Register new `USER` account |
| `POST` | `/api/auth/login` | Public | - | Authenticate & issue JWT |
| `GET` | `/api/events` | Public | - | List paginated upcoming events |
| `GET` | `/api/events/search` | Public | - | Search upcoming events with filters |
| `POST` | `/api/events` | JWT | `ADMIN` | Create a new event |
| `PUT` | `/api/events/:id` | JWT | `ADMIN` | Update event details & capacity |
| `DELETE` | `/api/events/:id` | JWT | `ADMIN` | Delete event without bookings |
| `POST` | `/api/events/:id/add-seats` | JWT | `ADMIN` | Atomically add seats |
| `POST` | `/api/events/:id/book` | JWT | Any | Atomically book tickets |
| `GET` | `/api/bookings/me` | JWT | Any | List authenticated user's bookings |
| `POST` | `/api/bookings/:id/cancel` | JWT | Owner | Cancel booking & restore seats |

---

## Testing

- **Backend unit & integration + coverage**: `npm run test:coverage --workspace=@etbs/api` (43 passed: 31 unit + 12 PostgreSQL integration tests; 86.92% overall statements, >92% across `auth`, `events`, and `bookings` modules).
- **Frontend unit tests**: `npm run test --workspace=@etbs/web` (5 passed).
- **End-to-end tests**: `npm run test:e2e` (2 full Playwright journeys passed).
- Full details are recorded in [reports/test-report.md](reports/test-report.md).

---

## Screenshots

Genuine screenshots captured from the running application during Playwright E2E execution:
- `screenshots/01-register-page.png` — Registration page
- `screenshots/02-events-dashboard.png` — Events dashboard
- `screenshots/03-events-search.png` — Filtered event search
- `screenshots/04-booking-modal.png` — Ticket booking dialog
- `screenshots/05-my-bookings.png` — My Bookings history
- `screenshots/06-login-page.png` — Login page
- `screenshots/07-admin-dashboard.png` — Admin dashboard
- `screenshots/08-admin-event-form.png` — Admin event creation form

---

## My AI Usage

*(Factual account based on the recorded development session; review and adjust if adding personal reflections.)*

- **AI Tools Used**: Antigravity AI coding assistant (used directly inside the workspace for architecture, TDD test authoring, implementation, debugging, and documentation).
- **How AI Was Used**:
  - **Architecture & Database**: Designed the monorepo layout, Prisma schema, and PostgreSQL `CHECK` constraints, plus the `SELECT ... FOR UPDATE` transaction pattern for overselling prevention.
  - **Test Generation (TDD)**: Authored failing unit tests (`auth.unit.test.ts`, `events.unit.test.ts`, `bookings.unit.test.ts`, React Testing Library suites) before implementing each corresponding module, followed by PostgreSQL integration tests and Playwright E2E journeys.
  - **Implementation & Debugging**: Implemented Express routes/services/repositories and React SPA pages; diagnosed environment issues such as TypeScript parent `node_modules/@types` resolution, Windows Unicode path handling for PostgreSQL `initdb`, Express v5 `req.params` typing, and Playwright strict-mode locator matching.
  - **Documentation**: Generated OpenAPI specs, `reports/test-report.md`, `docs/requirement-traceability-matrix.md`, and this `README.md`.
- **Verification & Risks**: Every AI-generated module and test was verified by executing `tsc --noEmit`, `eslint`, `vitest`, `playwright`, and production `vite build` against a live PostgreSQL 18.6 instance. Relying on AI carries risks of subtle assumptions (e.g., environment paths or test-runner timing), which were mitigated through real database integration tests and E2E browser verification.

---

## Known Limitations

- **Token Storage Trade-off**: The frontend stores the bearer JWT in `sessionStorage` rather than `HttpOnly` cookies. While `sessionStorage` limits persistence across browser tabs/sessions compared to `localStorage`, it remains accessible to JavaScript if an XSS vulnerability were introduced. Moving to `HttpOnly; Secure; SameSite=Lax` cookies with CSRF tokens is recommended for high-security production deployments.
- **No Email Verification / Password Reset**: Registration activates accounts immediately without email confirmation or self-service password reset.
- **No Payment Gateway**: Ticket booking records monetary totals (`Prisma.Decimal`) without integrating an external payment processor.
- **Deployment**: Docker configuration (`Dockerfile`, `docker-compose.yml`) and GitHub Actions CI (`.github/workflows/ci.yml`) are included, but no live cloud deployment URL is provisioned.
