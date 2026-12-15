# Tasks

## 1. Backend

- [x] 1.1 Add the migration for the manual priority and the audit action; verify it applies on PostgreSQL
- [x] 1.2 Give every report category a priority; verify with a test against the spec table
- [x] 1.3 Sort and filter the queue by priority; verify order, filters and the combination with the status filter
- [x] 1.4 Add the endpoint for setting and resetting the priority with an audit entry; verify role checks, invalid input, nothing pending and later severe reports

## 2. Browser

- [x] 2.1 Show the priority in the queue and detail, add the filter and the selection; verify in the browser
- [x] 2.2 Show priority changes in the audit log and add the action filter; verify in the browser
- [x] 2.3 Ignore outdated answers when the filter changes quickly; verify with a delayed response

## 3. Tests and documentation

- [x] 3.1 Extend `scripts/browser/admin-dashboard.cjs`; verify the whole script passes with real Keycloak logins
- [x] 3.2 Update `docs/admin-dashboard.md`, the API contract matrix and `api/reports.http`; verify the HTTP file passes
- [x] 3.3 Run `./mvnw clean test`, the Node tests, `i18n:check` and `openspec validate report-priorities --strict`; verify all pass
