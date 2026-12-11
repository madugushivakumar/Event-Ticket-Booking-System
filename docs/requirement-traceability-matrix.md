# Requirement Traceability Matrix

| Requirement | Implementation Location | Test Location | Verification Result | Evidence | Remaining Issue |
| --- | --- | --- | --- | --- | --- |
| Fresh Git repo & monorepo structure | Root `package.json`, `apps/api`, `apps/web`, `packages/shared` | `npm run build` | Verified | Commit `0a36335` onwards | None |
| PostgreSQL + Prisma schema & migrations | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/` | `apps/api/tests/integration/*.test.ts` | Verified | Migrations applied & integration tests pass | None |
| User registration & login (JWT, bcrypt, email norm) | `apps/api/src/modules/auth/*` | `apps/api/tests/unit/auth.unit.test.ts`, `auth.integration.test.ts` | Verified | 13 unit + 4 integration tests pass | None |
| Role-based authorization (ADMIN vs USER) | `apps/api/src/middleware/auth.ts`, `events.routes.ts` | `auth.unit.test.ts`, `events.integration.test.ts`, `booking-system.spec.ts` | Verified | 401/403 enforced on server | None |
| Event CRUD, unique code, search filters, pagination | `apps/api/src/modules/events/*` | `events.unit.test.ts`, `events.integration.test.ts` | Verified | 11 unit + 4 integration tests pass | None |
| Atomic add-seats & capacity invariants | `apps/api/src/modules/events/events.repository.ts`, `migration.sql` | `events.unit.test.ts`, `events.integration.test.ts` | Verified | DB CHECK constraints + atomic increment | None |
| Atomic booking & concurrency oversell prevention | `apps/api/src/modules/bookings/bookings.repository.ts` (`FOR UPDATE`) | `bookings.unit.test.ts`, `bookings.integration.test.ts` | Verified | 10 concurrent requests for 3 seats -> 3 succeed, 7 fail (409) | None |
| My Bookings & safe atomic cancellation | `apps/api/src/modules/bookings/*` | `bookings.unit.test.ts`, `bookings.integration.test.ts` | Verified | Ownership, timing, single seat restoration verified | None |
| OpenAPI / Swagger & centralized error handling | `apps/api/src/config/openapi.ts`, `errorHandler.ts` | `auth.integration.test.ts` (`/api/health`) | Verified | `/api/docs` & `/api/docs.json` mounted | None |
| Responsive React SPA (Auth, Events, Booking, My Bookings, Admin) | `apps/web/src/pages/*`, `apps/web/src/features/*` | `apps/web/tests/unit/*.test.tsx`, `apps/web/tests/e2e/booking-system.spec.ts` | Verified | 5 unit tests + 2 E2E journeys pass | None |
| CI/CD Pipeline | `.github/workflows/ci.yml` | Local CI-equivalent commands executed | Verified locally | Workflow YAML configured; not pushed to remote GitHub | Remote GitHub Actions not triggered locally |
| Screenshots & Test Report | `screenshots/*.png`, `reports/test-report.md` | Playwright E2E + Vitest | Verified | 8 PNGs + report generated | None |
| AI History & Documentation | `prompts/`, `README.md` | File inspection | Verified | Transcript exported & README complete | None |
