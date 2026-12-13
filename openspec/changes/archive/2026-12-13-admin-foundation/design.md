# Design

## Context

- Keycloak realm role `admin` and a user `admin` exist in `keycloak/realm-dev.json` and `keycloak/realm-staging.json`. The backend already maps realm roles into groups (`smallrye.jwt.path.groups=realm_access/roles`), so `@RolesAllowed("admin")` works without configuration changes. No endpoint uses it yet.
- `CurrentUserResolver.requireCurrentUser()` and `currentUserIfAuthenticated()` link or create a PartyHub user for **every** authenticated subject (`linkOrCreateUser`). Without a change, an admin calling any user endpoint (including `/api/users/me`, which the frontend calls after login) becomes a party user.
- The host dashboard (`at.htl.dashboard`) already implements the time-range presets (`DashboardRange`) and join counting from `attendance_event` history. Favorites live in `favorite`, follows in `follow` and `follow_event`.
- The browser frontend is plain HTML/JS per page folder under `META-INF/resources`, with `auth-service.js` (Keycloak PKCE) and `route-guard.js` (`requireAuth`).
- `users` has no creation timestamp, so signups over time cannot be reported.

- Pull request #264 (`feat/keycloak-admin-user`, not yet merged) turns the realm's `admin` user into a Keycloak management account with the `realm-management` client role `realm-admin` and removes its realm role `admin`.

## Goals / Non-Goals

**Goals:**
- One enforcement point for admin access on the backend (role check) and a clear rule that admins are never party users.
- Reuse the host dashboard's range and join-counting logic instead of duplicating it.
- An `/api/admin/**` and `/admin` structure that later changes (`content-reports`, `admin-moderation`) extend without reworking.

**Non-Goals:**
- Any write action, audit log, reports or suspensions.
- iOS admin UI.
- Admin management from inside PartyHub (adding or removing admins stays in Keycloak).

## Decisions

### D1: Role check with `@RolesAllowed("admin")` on a class-level `AdminResource`
All admin endpoints live in resource classes under `at.htl.admin` annotated `@Path("/api/admin/...")` and `@RolesAllowed("admin")` at class level, so a new method cannot forget the check. A test enumerates the admin resources and asserts 401/403 for every endpoint.
*Alternative:* a path-based HTTP permission (`quarkus.http.auth.permission`) — rejected because it is easy to drift from the class layout and is not visible next to the code.

### D2: `CurrentUserResolver` refuses admin tokens
Before any lookup or `linkOrCreateUser`, the resolver checks `securityIdentity.hasRole("admin")` and throws `ForbiddenException`. Admin endpoints never call the resolver; they don't need an acting PartyHub user. The `X-User-Id` dev filter never adds the `admin` role, so that header cannot reach the admin API (spec: "Dev header used to reach the admin API").
*Alternative:* let admins have a hidden user row (flag column) — rejected: needs a migration, and every query in the app would need to filter the flag.

### D3: Statistics reuse `DashboardRange` and history tables
`AdminStatsService` uses `DashboardRange` for parsing, start computation and buckets, and counts joins from `attendance_event` with the same "first join per guest, party and range" rule as `DashboardService`. Shared query fragments are extracted into a package-visible helper instead of copied. All queries are JPQL/native with bound parameters, read-only (`@Transactional(SUPPORTS)` or none).

### D4: Admin exclusion without a schema change
Because of D2 no admin gets a user row from now on, so "admins are not counted" holds by construction. The dev `admin` user might already have a row from earlier logins; dev seed and the local DB are checked once (task), and any such row is unlinked in `afterMigrate.sql` for dev. In production the role is only given to new, dedicated accounts (documented), which never had a row.

### D4b: Separate accounts for Keycloak management and the dashboard
Decided with the team, following PR #264: the realm's `admin` user is the Keycloak management account (`realm-management` → `realm-admin`) without the realm role `admin`, and the dashboard uses a separate account with only the realm role `admin`. Each account has only the rights it needs: a leaked dashboard login cannot change Keycloak, and the Keycloak admin cannot moderate PartyHub. `realm-dev.json` gets the dashboard account `partyhub-admin` (on top of #264); `realm-staging.json` gets none, because its fixtures carry passwords from the repository. Deployed realms assign the role by hand to a dedicated account with OTP. A realm fixture test enforces the separation.
*Alternative:* one `admin` account with both roles — first chosen for simplicity, then dropped because #264 deliberately keeps the Keycloak admin without the dashboard role.

### D5: Frontend detects the role from the token
`auth-service.js` gains `hasRealmRole(role)` reading `realm_access.roles` from the parsed access token. After login, if the account holds `admin`, the app redirects to `/admin/admin.html` and never calls `/api/users/me`. The admin page uses a new `requireAdmin()` in `route-guard.js` that calls `requireAuth()` and then redirects non-admins to `/index.html`. The client check is only UX; the backend role check is the security boundary.

### D6: Response shapes
- `GET /api/admin/stats/overview?range=30d` → totals + series (same bucket format as the host dashboard).
- `GET /api/admin/rankings/{hosts|parties|followed}?range=30d&limit=10`.
- `GET /api/admin/users?q=&page=&size=`, `GET /api/admin/users/{id}`.
- `GET /api/admin/parties?q=&page=&size=`, `GET /api/admin/parties/{id}`.
Dedicated admin DTOs (records), never `ProfileDto` or entities, so fields like phone number and birth date cannot leak by accident. Text is serialized through Jackson and rendered with `textContent` in the admin page.

## Risks / Trade-offs

- [Someone gives the `admin` role to their normal account] → they lose access to the party app with that login (403). Documented: admin accounts are dedicated accounts.
- [Admin account compromise exposes all users' e-mails] → OTP required for production admin accounts (Keycloak required action `CONFIGURE_TOTP`), strong password, e-mail only in the detail view.
- [Aggregate queries get slow as data grows] → ranges are bounded (max 6 months), rankings are limited to 50, search is paged; existing indexes on `party.created_at`/history tables are checked in a task.
- [Client role check bypassed] → no impact; every admin endpoint enforces the role on the server.

## Migration Plan

1. Merge and deploy: no database migration.
2. In the production Keycloak Admin Console: create a dedicated dashboard account (not the Keycloak `admin`), assign it only the realm role `admin`, add required action "Configure OTP" and set a strong password. Verify that the realm has the `admin` role (it does when imported from `realm-staging.json`).
3. Rollback: revert the deployment; nothing to undo in the database.
