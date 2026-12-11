# Test Execution & Coverage Report

- **Execution Date**: 2026-12-11
- **Environment**: Windows, Node.js `v24.0.0`, npm `11.3.0`, PostgreSQL `18.6`
- **Tools**: Vitest `3.2.7`, Supertest `7.0.0`, React Testing Library `16.2.0`, Playwright `1.66.0` (Chromium)

## Summary

| Suite | Command | Files | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- | --- |
| Backend Unit & Integration | `npm run test:coverage --workspace=@etbs/api` | 7 | 55 | 0 | 0 |
| Frontend Unit (RTL) | `npm run test --workspace=@etbs/web` | 2 | 5 | 0 | 0 |
| End-to-End (Playwright) | `npm run test:e2e` | 1 | 3 | 0 | 0 |
| **Total** | | **10** | **63** | **0** | **0** |

## Backend Coverage (`@vitest/coverage-v8`)

| Scope | % Stmts | % Branch | % Funcs | % Lines |
| --- | --- | --- | --- | --- |
| **All files** | **96.09%** | **87.76%** | **95.06%** | **96.09%** |
| `src/modules/auth` | 98.57% | 100.00% | 93.33% | 98.57% |
| `src/modules/bookings` | 96.98% | 90.19% | 100.00% | 96.98% |
| `src/modules/events` | 97.29% | 82.97% | 100.00% | 97.29% |
| `src/middleware` | 99.27% | 95.55% | 100.00% | 99.27% |

## Breakdown by Suite

1. **Backend Unit Tests (`38 passed`)**:
   - `tests/unit/auth.unit.test.ts` (13 passed): email normalization, password policy, privilege escalation prevention, bcrypt hashing, JWT signing/verification, `authenticate` & `requireRole` middleware.
   - `tests/unit/events.unit.test.ts` (11 passed): event creation/update schemas, `addSeats` integer validation, search query bounds (`minPrice <= maxPrice`, `startDate <= endDate`), capacity invariants, delete protection.
   - `tests/unit/bookings.unit.test.ts` (7 passed): ticket count validation, decimal-safe total price calculation, cancellation eligibility (`canCancel`), ownership/conflict error propagation.
   - `tests/unit/middleware-and-env.unit.test.ts` (7 passed): `loadEnv` validation, central `errorHandler` (`AppError`, `ZodError`, Prisma `P2002`/`P2025`, 500 redaction), JWT empty/wrong-secret/invalid-role edge cases.
2. **Backend Integration Tests against PostgreSQL (`17 passed`)**:
   - `tests/integration/auth.integration.test.ts` (6 passed): registration, duplicate email `409`, login, `/api/health` DB check, `/api/docs.json` OpenAPI check, `429` rate limiting on auth routes.
   - `tests/integration/events.integration.test.ts` (5 passed): ADMIN vs USER vs anonymous enforcement, unique `eventCode`, past-event exclusion, combined search filters, atomic `add-seats`, 404s, capacity below booked seats `409`, booking-history delete protection (`409`).
   - `tests/integration/bookings.integration.test.ts` (6 passed): atomic booking, historical price preservation, user isolation, 10-way concurrent booking for 3 seats (3 succeed, 7 return 409, 0 oversell), 5-way concurrent cancellation (1 succeeds, 4 return 409, seats restored once), post-start rejection, sold-out/insufficient-seats, and transaction rollback.
3. **Frontend Unit Tests (`5 passed`)**:
   - `tests/unit/auth-and-events.test.tsx` (2 passed): registration validation & submission, event cards, sold-out/past disabled states, search filter requests.
   - `tests/unit/bookings-and-admin.test.tsx` (3 passed): role-gated Admin navigation, My Bookings cancellation dialog & API call, Admin Create Event submission.
4. **Playwright E2E Tests (`3 passed`)**:
   - `tests/e2e/booking-system.spec.ts` (3 passed): full user registration -> browse -> search/filter -> book -> My Bookings -> cross-user cancel rejection -> cancel & seat restoration; Admin login -> create -> duplicate code rejection -> add seats -> update -> delete; sold-out UI button disabled + 320px mobile & 768px tablet responsive no-overflow verification.

## Known Limitations

- Remote GitHub Actions CI has not been triggered because the repository has not been pushed to a remote GitHub origin.
