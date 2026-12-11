# Proposal

## Why

PartyHub has no way for the team that runs the app to see what is happening on the platform or to step in when something goes wrong. The Keycloak realm already defines an `admin` role and an `admin` account, but the backend and frontend ignore it. This change lays the foundation for an admin dashboard: a separate, protected admin area with read-only platform statistics and search. It is the first of three changes; `content-reports` (users report users, parties and photos) and `admin-moderation` (suspensions, party cancellation, photo deletion, audit log) build on it.

## What Changes

- Introduce a separate **admin account** concept: callers whose token carries the Keycloak realm role `admin` are platform managers, not party users. They are never provisioned as PartyHub users, never appear in search, rankings, follows or profiles, and cannot use the normal user endpoints.
- Add a protected **admin API** under `/api/admin/**` that only admin accounts can call (anonymous → 401, ordinary users → 403).
- Add a read-only **statistics overview**: platform totals (users, parties, joins) and parties and joins over time, using the same fixed time ranges as the host dashboard (7 days, 30 days, 3 months, 6 months).
- Add **rankings**: users by parties created, most popular parties (by joins, then favorites) and most-followed users.
- Add read-only **search** for users and parties, with a user detail view and a party detail view.
- Add an **`/admin` area in the browser frontend**, reachable only by admin accounts; ordinary users never see a link to it and are turned away if they open it directly.
- Document the **production setup**: the role is assigned in the Keycloak Admin Console, admin accounts must use OTP, and the dev password must never be used outside dev.

Out of scope: reports, suspensions, party cancellation, photo deletion and the audit log (later changes); signups over time, because users have no creation date; the iOS app.

## Capabilities

### New Capabilities
- `admin-dashboard`: Separate admin accounts, admin-only access to the admin API and the `/admin` area, and read-only platform statistics, rankings and search for admins.

### Modified Capabilities
- `user-auth-and-identity`: Accounts with the `admin` realm role are no longer linked to or provisioned as PartyHub users, and are refused on ordinary user endpoints.

## Impact

- **Backend**: new `at.htl.admin` package (resource, service, DTOs) under `/api/admin`; `CurrentUserResolver` refuses admin tokens instead of linking or creating a user.
- **Frontend**: new `admin/` page (HTML/CSS/JS) and an admin-aware redirect after login, reusing `auth-service.js` and `design-system.css`.
- **Keycloak**: `realm-dev.json` already contains the role and the `admin` user; no realm change needed. Production needs manual setup in the Admin Console (documented).
- **Database**: no schema change. Queries are read-only aggregates over `party`, `party_user`, attendance and follow history and favorites.
- **API contract**: new endpoints appear in `/q/openapi`; `docs/openspec-baseline/api-contract-matrix.md` gains an admin section.
- **Tests**: new backend tests for role enforcement and statistics; HTTP test file `api/admin.http`.
