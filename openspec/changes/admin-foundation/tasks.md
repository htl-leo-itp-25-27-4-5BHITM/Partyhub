# Tasks

## 1. Admin identity

- [x] 1.1 Make `CurrentUserResolver` reject tokens with the realm role `admin` (403) before any lookup or provisioning; verify with a test that an admin token on `/api/users/me` returns 403 and creates no `users` row
- [x] 1.2 Confirm the `X-User-Id` dev filter never grants the `admin` role; verify with a test that `X-User-Id` alone on an admin endpoint is rejected
- [x] 1.3 Check whether the dev `admin` Keycloak user is linked to a `users` row in the local DB or dev seed and, if so, unlink it in `src/main/resources/db/dev-seed/afterMigrate.sql`; verify with a query after `./mvnw quarkus:dev`
- [ ] 1.4 Add the separate dashboard account `partyhub-admin` (realm role `admin` only, no `realm-admin`) to `realm-dev.json` on top of PR #264, keep `realm-staging.json` without a dashboard admin, and enforce both in the realm fixture test (design D4b); verify with the Node tests and that `partyhub-admin` signs in to the admin area

## 2. Admin API skeleton

- [x] 2.1 Create package `at.htl.admin` with class-level `@RolesAllowed("admin")` resources under `/api/admin`; verify with a test that anonymous calls get 401 and ordinary users 403 on every admin endpoint
- [x] 2.2 Extract the range and join-counting query fragments shared with `DashboardService` into a reusable helper without changing host dashboard behaviour; verify the existing `dashboard` tests still pass

## 3. Statistics and rankings

- [x] 3.1 Implement `GET /api/admin/stats/overview?range=` (totals, public/private split, parties and joins series); verify with tests for the default range, an invalid range (400) and join de-duplication
- [x] 3.2 Implement `GET /api/admin/rankings/hosts`, `/parties` and `/followed` with `range` and `limit` (1–50, default 10); verify with tests for ordering, the party tie-breakers and limit validation
- [x] 3.3 Check that the ranking and overview queries use indexes on `party.created_at`, `attendance_event` and `favorite`; add a Flyway migration with the next free number only if an index is missing, and verify with `EXPLAIN` on the seeded dev DB

## 4. Search and detail views

- [x] 4.1 Implement `GET /api/admin/users?q=&page=&size=` and `GET /api/admin/users/{id}` with dedicated record DTOs; verify with tests that private accounts are found, blocks don't hide results, and phone number and birth date are absent
- [x] 4.2 Implement `GET /api/admin/parties?q=&page=&size=` and `GET /api/admin/parties/{id}`; verify with tests for private parties, paging bounds (size ≤ 50) and 404 for unknown IDs

## 5. Browser admin area

- [x] 5.1 Add `hasRealmRole(role)` to `auth-service.js` and `requireAdmin()` to `route-guard.js`; redirect admins to `/admin/admin.html` after login without calling `/api/users/me`; verify in the browser with the dev `admin` login and a demo user login
- [x] 5.2 Build `admin/admin.html`, `admin.css`, `admin.js` with overview tiles and series, range picker, the three rankings, user and party search and detail views and a logout, using `design-system.css` tokens and `textContent` for all data; verify manually with the dev `admin` account
- [x] 5.3 Verify that an ordinary user opening `/admin/admin.html` is redirected to `/index.html` without admin content flashing

## 6. Docs, contract and verification

- [x] 6.1 Add `api/admin.http` covering every admin endpoint for admin, ordinary user and anonymous; verify with `./run-http-tests.sh`
- [x] 6.2 Add the admin endpoints to `docs/openspec-baseline/api-contract-matrix.md` and check they appear in `/q/openapi`
- [x] 6.3 Document production admin setup (dedicated account, realm role `admin`, required OTP, no dev password) in the `docs/` deployment notes
- [x] 6.4 Run `./mvnw clean test` and a real Keycloak login with the dev `admin` account and a demo user; all tests pass and both logins behave as specified
