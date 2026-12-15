# Tasks

## 1. Database and domain

- [x] 1.1 Add the migration for `custom_amount`, `custom_unit` and the check constraints (next free number, V29 at the time of writing); verify it applies on PostgreSQL to a fresh database and to one with existing suspensions
- [x] 1.2 Add `CUSTOM` and the `SuspensionLength` type with validation, end time and label; verify with unit tests for every unit, singular and plural, the 5-year limit, overflow and missing or extra values
- [x] 1.3 Store and read the length in `UserSuspension`; verify a custom suspension survives a reload with amount and unit

## 2. API

- [x] 2.1 Accept custom lengths in suspend, change and preview; verify with tests for valid requests, every invalid case from the spec (400, nothing changed) and unchanged preset requests
- [x] 2.2 Reject changes whose new end is not in the future; verify the suspension stays unchanged and no audit entry is written
- [x] 2.3 Use the length label in the suspension details, e-mail, history and audit entry; verify "5 minutes" and "1 hour" appear in tests
- [x] 2.4 Verify with tests that a custom suspension ends by itself, cancels only parties starting before its end and leaves the Keycloak account enabled

## 3. Browser

- [x] 3.1 Add "Custom length …" with number and unit to the suspend and change forms, including input checks and the confirmation text; verify in the browser at desktop and phone width and with keyboard only
- [x] 3.2 Let the suspension page check again when the suspension ends or the page becomes visible; verify it switches to "Your account is active again" without a reload
- [x] 3.3 Bump the `?v=` versions of the changed files in `admin.html` and `suspended.html`; verify the new files are loaded

## 4. Tests and documentation

- [x] 4.1 Extend `scripts/browser/admin-dashboard.cjs` with a 1-minute suspension until it ends; verify the whole script passes with real Keycloak logins
- [x] 4.2 Update `docs/admin-dashboard.md`, the API contract matrix and `api/moderation.http`; verify the HTTP file passes against a local server
- [x] 4.3 Run `./mvnw clean test`, the Node tests and `openspec validate custom-suspension-duration --strict`; verify all pass
