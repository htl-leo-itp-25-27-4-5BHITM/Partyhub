# Tasks

## 1. Database

- [ ] 1.1 Confirm `admin-foundation` is merged and the next free Flyway number; write `V23__content_reports.sql` (table `content_report`, checks, indexes incl. the partial unique index, nullable `notification.sender_id`, `notification.type` with checks); verify with `./mvnw clean test` and a fresh `quarkus:dev` start
- [ ] 1.2 Check that the partial unique index works in the H2 test database; if not, add the service-side fallback from design D1/Risks and verify a duplicate-report test passes on both

## 2. Reporting (users)

- [ ] 2.1 Add `ReportCategory` and `ReportTargetType` enums with allowed target types and a test that the enum matches the spec table
- [ ] 2.2 Add the request record with `@Valid`, `@TextInput(multiline = true)`, `@Size(max = 500)` and a class-level category/"Other" constraint, each with a `message`; verify with validation tests (wrong category, "Other" without text, 501 characters)
- [ ] 2.3 Implement `POST /api/reports` with visibility, own-content, daily-limit and duplicate handling and the snapshot; verify with tests for: party not visible (404 like non-existing), own content (400), duplicate (`ALREADY_REPORTED`, no new row), 21st report in 24 h (429), reporting a user who blocked the reporter (201)
- [ ] 2.4 Implement `GET /api/reports/categories`; verify it returns the categories per target type
- [ ] 2.5 Verify with a test that an admin token on `POST /api/reports` is rejected and that no endpoint used by the reported user exposes report data

## 3. Admin review

- [ ] 3.1 Implement `GET /api/admin/reports` (grouped queue with filters, ordering and paging ≤ 50) and `GET /api/admin/reports/{targetType}/{targetId}` (reports, snapshot, target still exists); verify ordering and grouping with tests
- [ ] 3.2 Implement `POST .../review` and `POST .../resolve` per design D5, storing admin `sub` and username; verify with tests for the state transitions, `409` on an already resolved target, and that a new report after resolution opens a new entry
- [ ] 3.3 Verify with a test that every `/api/admin/reports` endpoint returns 401 anonymously and 403 for ordinary users

## 4. System notifications

- [ ] 4.1 Allow `Notification` without sender and with `type`; expose `type` and nullable sender in `NotificationDto`; skip push and e-mail for system notifications; verify with tests that existing notifications are unchanged
- [ ] 4.2 Create one `REPORT_REVIEWED` notification per resolved report with the outcome wording, no `party_id` and no internal note; verify with tests for both outcomes and for a deleted target
- [ ] 4.3 Audit every use of `sender` in the browser notification code; render "PartyHub" without a profile link when it is null; verify in the browser with a resolved report
- [ ] 4.4 Check that the iOS notification list tolerates a missing sender; record the result (and any follow-up issue) in the PR

## 5. Browser

- [ ] 5.1 Build the shared report dialog (categories from the API, required text for "Other", character counter, success / already-reported states) using design-system tokens and `textContent`; verify manually
- [ ] 5.2 Add "Report" to other users' profiles, party details of parties not hosted by the user, and gallery photos not uploaded by the user; verify it is hidden on own content
- [ ] 5.3 After reporting a user, offer "Block too?" and call the existing block endpoint only on confirmation; verify both choices in the browser
- [ ] 5.4 Add the "Reports" tab to `/admin` with queue, filters, target detail, "Start review" and "Resolve" with note; verify with the dev `admin` account

## 6. Docs, contract and verification

- [ ] 6.1 Add `api/reports.http` (user and admin endpoints, incl. 401/403/404/409/429 cases); verify with `./run-http-tests.sh`
- [ ] 6.2 Update `docs/openspec-baseline/api-contract-matrix.md` and check `/q/openapi`
- [ ] 6.3 Run `./mvnw clean test`, the Node tests and a real Keycloak flow: demo user reports, `admin` resolves, reporter sees the PartyHub notification; all pass
