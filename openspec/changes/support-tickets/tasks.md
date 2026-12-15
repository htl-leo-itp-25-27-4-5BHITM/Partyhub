# Tasks

## 1. Backend

- [x] 1.1 Add migration V33 (tickets, messages, audit and notification constraints); verify it applies on PostgreSQL
- [x] 1.2 Introduce `AuditTarget` for the audit log; verify the existing moderation and report tests pass
- [x] 1.3 Add ticket entities, status rules and the service with limits; verify transitions and limits with tests
- [x] 1.4 Add the user endpoints including the appeal; verify ownership, suspension rules and validation with tests
- [x] 1.5 Add the admin endpoints with audit entries and notifications; verify role checks, queue order and filters
- [x] 1.6 Count waiting tickets in the dashboard snapshot and delete tickets with the account; verify with tests

## 2. Browser

- [x] 2.1 Add the support page and the settings entry; verify in the browser with a real login
- [x] 2.2 Add the appeal to the suspension page; verify with a suspended account
- [x] 2.3 Add the tickets tab, the overview tile and the audit filters; verify in the browser
- [x] 2.4 Show ticket notifications with a link; verify in the browser
- [x] 2.5 Add all texts to the catalogs; verify `i18n:generate` and `i18n:check`

## 3. Tests and documentation

- [x] 3.1 Add `api/support.http` and the browser test `scripts/browser/support-tickets.cjs`; verify both pass with real Keycloak logins
- [x] 3.2 Update `docs/admin-dashboard.md` and the API contract matrix
- [x] 3.3 Run `./mvnw clean test`, the Node tests and `openspec validate support-tickets --strict`; verify all pass
