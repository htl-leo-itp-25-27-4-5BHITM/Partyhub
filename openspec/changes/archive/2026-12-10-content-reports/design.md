# Design

## Context

- Builds on `admin-foundation`: `/api/admin/**` with class-level `@RolesAllowed("admin")`, admins have **no** `users` row, `CurrentUserResolver` refuses admin tokens.
- `Notification` has `recipient_id` and `sender_id` (both `NOT NULL`, FK to `users`), an optional `party_id`, `status`, `created_at`, `message`. There is no stored type column, although `NotificationType` exists in code and the spec asks for explicit types. The browser notification list (`notifications/*.js`) keys items by sender, recipient and party.
- Visibility rules already exist: party visibility (`PartyRepository`/party visibility queries) and gallery access (`MediaResource`, party-media-gallery spec). Blocks live in `UserBlock`.
- Highest Flyway migration on `main` is `V22` (party cover photo) and `admin-foundation` adds `V23`; the next free number is `V24`. The numbers were moved up by one when `main` got its own `V22`.

## Goals / Non-Goals

**Goals:**
- One report table for all target types, simple to group by target.
- Reuse existing visibility checks for "may report" so reporting never becomes an existence oracle.
- A system-notification mechanism that `admin-moderation` can reuse for suspension and cancellation messages.

**Non-Goals:**
- Automatic actions (e.g. auto-hide after N reports).
- A retention policy for resolved reports (follow-up).
- iOS reporting UI.

## Decisions

### D1: One `content_report` table with a polymorphic target
Columns: `id`, `target_type` (`USER`/`PARTY`/`MEDIA`), `target_id`, `reporter_id` (FK `users`, `ON DELETE CASCADE`), `category`, `text` (≤ 500), `status`, snapshot columns (`snapshot_label`, `snapshot_context`), `created_at`, `review_started_at`, `review_started_by`, `resolved_at`, `resolved_by`, `resolution_note` (≤ 1000). No FK on `target_id` so a report survives deletion of its target (spec: snapshot). Indexes: `(target_type, target_id, status)` for grouping and `(reporter_id, created_at)` for the daily limit.
A partial unique index `(reporter_id, target_type, target_id) WHERE status IN ('OPEN','IN_REVIEW')` enforces "one open report per target" in the database, so parallel requests cannot create duplicates.
*Alternative:* one table per target type — rejected: triples the queue queries for no gain.

### D2: Categories as an enum with allowed target types
`ReportCategory` enum, each value carrying the set of target types it applies to; validation in the request DTO via a class-level constraint (`@ValidReportCategory`) with a `message`. Stored as text with a `CHECK` constraint listing the values. The table in the spec is the single source; a unit test asserts enum and spec stay aligned.

### D3: Admin identity stored as Keycloak subject plus username
Admins have no `users` row, so `review_started_by`/`resolved_by` store the token's `sub` and a `*_name` column stores `preferred_username` at that time. No FK. `admin-moderation`'s audit log uses the same convention.

### D4: Reporting endpoint and checks
`POST /api/reports` (`@Authenticated`, `@Transactional`, `@Valid` record body `{targetType, targetId, category, text}`). The acting user comes from `CurrentUserResolver` (so admins are refused automatically). Checks in order: target exists and is visible to the reporter (party visibility query; gallery-view check for media; for users only existence) → not own content → daily limit (count in the last 24 h) → insert. A unique-index violation is mapped to `200 {"status":"ALREADY_REPORTED"}`; success is `201`. Not found and not visible return the same `404` body. Limit exceeded is `429`.
Text uses `@TextInput(multiline = true)` and `@Size(max = 500)`; stored as plain text and rendered with `textContent` (no `@SafeText`, per AGENTS.md).

### D5: Resolution is per target, in one transaction
`POST /api/admin/reports/{targetType}/{targetId}/review` and `.../resolve` (`{outcome: DISMISSED|ACTION_TAKEN, note}`) update all matching reports with one bound-parameter `UPDATE ... WHERE status IN (...)` and create the feedback notifications in the same transaction, so a failed notification insert leaves no half-resolved target. If no rows match, return `409`.

### D6: System notifications via nullable sender and a `type` column
Migration: `ALTER TABLE notification ALTER COLUMN sender_id DROP NOT NULL; ADD COLUMN type varchar(32)` with `CHECK (type IS NULL OR type IN ('REPORT_REVIEWED'))` and a `CHECK (sender_id IS NOT NULL OR type IS NOT NULL)` so only typed system notifications can lack a sender. Existing rows keep `type = NULL` and their sender. `NotificationDto` exposes `type` and a nullable sender; the browser renders a "PartyHub" sender with the app icon and no profile link when `sender` is null, and `notificationKey` handles a null sender. Feedback notifications set no `party_id`; the target name comes from the snapshot text, so they stay valid if the party is deleted. Push and e-mail delivery are skipped for system notifications.
*Alternative:* a "PartyHub" system user row — rejected in exploration: a fake account appears in search and follows and needs filtering everywhere.

### D7: Browser
A shared `report-dialog.js` (+ CSS in `design-system.css` tokens) used by `profile`, `advancedPartyInfos` and `gallery`. The category list per target type comes from `GET /api/reports/categories` so the client never drifts from the enum. The "block too?" offer calls the existing block endpoint only after confirmation. The `/admin` page gains a "Reports" tab with the grouped queue, target detail, "Start review" and "Resolve" actions.

## Risks / Trade-offs

- [Coordinated false reports against one person] → no automatic action; admins see reporter handles and per-category counts; the daily limit and one-open-report rule bound the volume.
- [Notification list code assumes a sender] → task to audit every `sender` use in web code; iOS is checked to ignore or tolerate a missing sender (it may show a generic label until updated).
- [Report text contains personal data about third parties] → visible only to admins; retention policy noted as follow-up.
- [Partial unique index is PostgreSQL-specific; tests use H2] → verify H2 supports the filtered index; otherwise enforce in the service with a locking query in tests and keep the index in the Flyway migration only for PostgreSQL.

## Migration Plan

1. `V24__content_reports.sql`: create `content_report` with constraints and indexes; relax `notification.sender_id`; add `notification.type` with checks. Additive only, no data change.
2. Deploy backend and frontend together (the frontend must handle a null sender before the first system notification exists; none exist until an admin resolves a report).
3. Rollback: revert the deployment; the additive columns and table can stay. If the schema must be reverted, a new migration drops `content_report` and `notification.type` after deleting system notifications (needs a PR note).
