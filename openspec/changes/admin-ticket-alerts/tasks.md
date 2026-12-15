# Tasks

## 1. Backend
- [x] 1.1 `SupportService.attention(since, now)` and record `Attention(open, newSince, latest, checkedAt)`
- [x] 1.2 `GET /api/admin/tickets/attention` with `since` validation, `no-store`
- [x] 1.3 Java tests: counts, `since`, latest, admin-only, invalid `since`

## 2. Frontend
- [x] 2.1 `admin/ticket-alerts.js`: polling, badge, title, notice, desktop alerts, stored `since`
- [x] 2.2 Tickets module reports own changes (quiet check)
- [x] 2.3 Texts in all complete languages; `npm run i18n:generate` and `i18n:check`

## 3. Verification
- [x] 3.1 `./mvnw clean test`, `api/admin.http` (or `api/support.http`) for the endpoint
- [x] 3.2 Browser test with real logins: user opens a ticket, admin sees badge and notice, opens the ticket; desktop alert while hidden
- [x] 3.3 Docs (`docs/admin-dashboard.md`, API contract matrix)
