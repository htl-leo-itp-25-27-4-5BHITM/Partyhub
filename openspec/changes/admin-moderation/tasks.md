# Tasks

## 1. Database and audit log

- [ ] 1.1 Confirm `admin-foundation` and `content-reports` are merged and the next free Flyway number; write `V22__admin_moderation.sql` (`user_suspension`, `admin_action`, recreated `notification.type` check); verify with `./mvnw clean test` and a fresh `quarkus:dev` start
- [ ] 1.2 Implement the `AdminAuditLog` service writing in the caller's transaction; verify with a test that a failing audit insert rolls back the action
- [ ] 1.3 Make the content-reports review and resolve endpoints write audit entries; verify with tests
- [ ] 1.4 Implement `GET /api/admin/audit` with filters and paging ≤ 50; verify ordering and filters with tests

## 2. Suspensions

- [ ] 2.1 Add the suspension entity, durations (calendar months/years) and active-suspension query; verify with unit tests for each duration, expiry and the one-active rule
- [ ] 2.2 Implement suspend, change, lift and preview endpoints with record DTOs (`@Valid`, category per target type, size limits, messages); verify with tests incl. invalid duration, second suspension (409) and 401/403
- [ ] 2.3 Enforce suspensions in `CurrentUserResolver` with the `ACCOUNT_SUSPENDED` response and add `GET /api/account/suspension`; verify with tests that a suspended user cannot create, join, follow or upload and can read their suspension, and that the internal note is never returned
- [ ] 2.4 Close the user's SSE streams on suspension and skip push/e-mail to suspended recipients; verify with tests using `MockPushService`
- [ ] 2.5 Send the suspension e-mail after commit (best effort); verify a mail failure does not undo the suspension
- [ ] 2.6 Add `setEnabled` and `logoutSessions` to `KeycloakAccountService`, call them after commit for permanent suspensions and on lifting them, and record the result in the audit entry; verify with a real local Keycloak that a permanently suspended demo user can no longer log in and can again after lifting

## 3. Hiding and canceling

- [ ] 3.1 Add the shared "host not suspended" party predicate to the viewer-eligible set and to party detail, gallery, join and favorite paths; verify with an endpoint-enumerating test that a hidden party is absent everywhere and returns 404 directly
- [ ] 3.2 Exclude suspended users from user search, follower/following and guest lists, and return the existing "unavailable" profile response; verify with tests
- [ ] 3.3 Extract party removal into a service with notification strategies (host deletion, admin cancellation, host suspended) without changing host deletion behaviour; verify existing party deletion tests still pass
- [ ] 3.4 Cancel the host's parties on suspend and extend per design D5 and resolve their open reports; verify with tests for a running party, a party during and a party after the suspension, extension, and lifting (no restore)
- [ ] 3.5 Verify with a test that guest notifications for suspension cancellations contain no reason and that each recipient gets exactly one notification

## 4. Party cancellation and photo deletion

- [ ] 4.1 Implement admin party cancellation with preview, snapshot, report resolution and notifications to host, guests and invitees; verify with tests incl. private-party invitees and 404 for unknown parties
- [ ] 4.2 Implement admin photo deletion with snapshot, file removal, uploader notification and report resolution; verify with tests incl. a missing backing file

## 5. Browser

- [ ] 5.1 Detect `ACCOUNT_SUSPENDED` in `auth-service.js` and build `suspended/suspended.html` (duration text, reason, end date, canceled parties, logout) with `textContent`; verify with a suspended demo user
- [ ] 5.2 Render the new system notification types; verify each in the notification list
- [ ] 5.3 Admin area: suspend/change/lift dialog with preview and confirmation on the user detail view, suspension history; verify with the dev `admin` account
- [ ] 5.4 Admin area: cancel party (with preview) on the party detail view and delete photo (with image preview) including from the report detail; verify that reports are resolved afterwards
- [ ] 5.5 Admin area: audit log tab with filters; verify entries for every action

## 6. Docs, contract and verification

- [ ] 6.1 Check the iOS app's behaviour on `ACCOUNT_SUSPENDED` and missing senders; record the result and open a follow-up issue for a native suspension screen
- [ ] 6.2 Add `api/moderation.http` (all admin and suspension endpoints, 401/403/404/409 cases); verify with `./run-http-tests.sh`
- [ ] 6.3 Update `docs/openspec-baseline/api-contract-matrix.md`, check `/q/openapi`, and document the manual Keycloak re-enable step for rollback
- [ ] 6.4 Run `./mvnw clean test`, the Node tests and a real Keycloak flow: demo user reports a party, `admin` suspends the host for 7 days, guests get the neutral cancellation, the host sees the suspension page, lifting restores the hidden later party; all pass
