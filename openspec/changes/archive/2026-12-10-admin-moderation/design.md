# Design

## Context

- From `admin-foundation`: `/api/admin/**` with class-level `@RolesAllowed("admin")`; admins have no `users` row; `CurrentUserResolver` refuses admin tokens.
- From `content-reports`: `content_report` table, per-target resolution with reporter feedback; nullable `notification.sender_id` and `notification.type` with a check constraint; admin identity stored as Keycloak `sub` + username.
- Party deletion (`PartyRepository.removeParty`) already notifies joined guests and (for private parties) invitees with a snapshot message and **no party reference**, deletes notifications that point to the party, then removes the party. So cancellation notifications survive deletion without a "canceled" party state.
- Gallery deletion removes the media record and stored file (`MediaResource`/`MediaRepository`).
- `KeycloakAccountService` calls the Keycloak admin REST API with the `partyhub-backend-admin` service account, which has `manage-users` and `view-users`.
- Visible-party queries are spread over several JPQL queries in `PartyRepository` (and party detail, gallery and join paths); live updates go through `SseHub`.

## Goals / Non-Goals

**Goals:**
- One check point for "is this user suspended" (resolver) and one shared predicate for "is this party hidden" so no read path is forgotten.
- Reuse the existing party and media deletion flows instead of a second removal path.
- Every admin write is atomic with its audit entry.

**Non-Goals:**
- A "canceled" party status (see D3).
- Appeals, bulk actions, scheduled jobs for expiry.

## Decisions

### D1: `user_suspension` history table, active = not lifted and not expired
Columns: `id`, `user_id` (FK `users`), `starts_at`, `ends_at` (null = permanent), `duration` (`DAYS_7`, `MONTH_1`, `MONTHS_6`, `YEAR_1`, `PERMANENT`), `category`, `user_message`, `internal_note`, `lifted_at`, admin `sub`/username for creation and lift. A suspension is active when `lifted_at IS NULL AND (ends_at IS NULL OR ends_at > now())`. A partial unique index on `user_id WHERE lifted_at IS NULL AND ends_at IS NULL`, plus a service-side check under a row lock on the user, keeps one active suspension.
Expiry is evaluated at read time, so no scheduler is needed and parties hidden by D4 reappear automatically.
*Alternative:* a `suspended_until` column on `users` — rejected: loses history and the data the suspension page shows.

### D2: Suspension enforcement in `CurrentUserResolver`
After resolving the acting user, the resolver checks for an active suspension and throws `AccountSuspendedException`, mapped to `403 {"error":"ACCOUNT_SUSPENDED","permanent":…, "endsAt":…, "duration":…, "category":…, "message":…}`. One exception: `GET /api/account/suspension` uses a resolver variant that returns the user even if suspended, and returns the details plus the list of parties canceled by this suspension (from the audit entry). `auth-service.js` `apiCall` detects `ACCOUNT_SUSPENDED` and redirects to `/suspended/suspended.html`; that page never calls other APIs. Open SSE streams of the user are closed via `SseHub` when the suspension starts. Push/e-mail senders skip suspended recipients.
Permanent: `KeycloakAccountService.setEnabled(sub, false)` and `logoutSessions(sub)` are called **after** the database commit (transaction observer). If Keycloak fails, the backend enforcement still applies; the failure is logged and shown to the admin as a warning with "retry" (the audit entry records the Keycloak result).

### D3: Admin cancellation reuses party deletion
`PartyRemoval` is extracted from `removeParty` into a service with a strategy for the notification text (host deletion vs admin cancellation vs host suspension) and the sender (host vs PartyHub/null). Admin cancellation takes the audit snapshot (title, host handle, start time, visibility, guest count), resolves open reports, removes the party with its media files and notifies. 
*Alternative (proposed during exploration):* a `CANCELED_BY_ADMIN` party status — rejected after reading the code: the existing deletion already keeps cancellation notifications through snapshot text, and a status would require every party query in the app to filter it. The audit snapshot keeps the evidence.

### D4: Hidden parties via one shared predicate
A `PartyVisibility.notHiddenBySuspension(alias)` JPQL fragment (`NOT EXISTS active suspension of p.host_user`) is added to the shared viewer-eligible candidate set and to party detail, gallery, join and favorite paths. Hidden parties respond like missing ones (404). Suspended users are excluded from user search, follower/following lists and guest lists with the same kind of fragment on users, and profile reads return the "unavailable" response that blocked profiles already use.
A test helper enumerates party read endpoints and asserts a hidden party is absent from each.

### D5: Which parties are canceled
On suspend and on extend, inside the same transaction: select parties of the host with `(time_end IS NULL OR time_end > now)` — for parties without an end, `time_start > now - 12h` counts as not ended — and (`ends_at IS NULL OR time_start < ends_at`); remove each with the "host suspended" strategy (neutral guest text, no notification to the host, report resolution). Shorten/lift cancels nothing and restores nothing.
The admin's preview (`GET /api/admin/users/{id}/suspension-preview?duration=`) runs the same selection and counts distinct recipients.

### D6: New notification types
Extend the `notification.type` check with `PARTY_CANCELED_BY_ADMIN`, `PARTY_CANCELED_HOST_UNAVAILABLE`, `MEDIA_REMOVED_BY_ADMIN`. The browser renders them like other PartyHub system notifications. Party title and category label are put into the bounded message text at creation (snapshot), with no `party_id`.

### D7: `admin_action` audit table
Columns: `id`, `admin_sub`, `admin_username`, `action`, `target_type`, `target_id`, `snapshot` (jsonb), `category`, `user_message`, `internal_note`, `affected` (jsonb, e.g. canceled party IDs, Keycloak result), `created_at`. Written by an `AdminAuditLog` service in the same transaction as the action; the content-reports review/resolve endpoints are changed to write entries too. No update or delete statement exists for this table in the code; the admin API only reads it. The H2 test profile uses `json`-compatible text columns if `jsonb` is unsupported.

### D8: Endpoints
- `POST /api/admin/users/{id}/suspensions` `{duration, category, userMessage, internalNote}`; `PATCH /api/admin/users/{id}/suspensions/active` `{duration}`; `POST /api/admin/users/{id}/suspensions/active/lift` `{internalNote}`; `GET .../suspension-preview`.
- `DELETE /api/admin/parties/{id}` with body `{category, userMessage, internalNote}` (POST `.../cancel` if a body on DELETE is a problem for clients); `GET /api/admin/parties/{id}/cancel-preview`.
- `DELETE /api/admin/media/{id}` with `{category, internalNote}`.
- `GET /api/admin/audit?action=&targetType=&targetId=&admin=&page=&size=`.
- `GET /api/account/suspension` (suspended user).
All request DTOs are records with `@Valid`, `@TextInput`, `@Size` and messages; categories validated against the target type (reuse `ReportCategory`).

## Implementation notes

Decided while implementing; the specs are unchanged.

- **Audit JSON as text (D7):** `snapshot` and `affected` are `text` columns holding JSON written by the audit log itself.
  Quarkus refuses Hibernate JSON columns here because the app customises its REST `ObjectMapper`.
- **Keycloak inside the transaction (D2):** the Keycloak call is the last step of the action, not an after-commit hook, so
  its result (`DISABLED`, `ENABLED`, `FAILED`, `NO_ACCOUNT`) can be stored in the audit entry and shown to the admin. A
  Keycloak failure never rolls back the suspension. Only the suspension e-mail is sent after commit.
- **Endpoints (D8):** party cancellation and photo removal are `POST …/cancel` and `POST …/remove` with a body, as allowed
  by D8. Admins see photos through `GET /api/admin/parties/{id}/media` and `GET /api/admin/media/{id}/image`.
- **Notification text length:** `notification.message` is widened to 1000 characters in `V25`, since moderation notices
  carry the party title, the reason and the admin's message.
- **Live updates:** a suspension sends the user's open streams a `suspended` event and closes them; the browser then
  reloads, gets `ACCOUNT_SUSPENDED` and shows the suspension page.

## Risks / Trade-offs

- [A party read path is missed and shows a hidden party] → shared predicate plus an endpoint-enumerating test (D4).
- [Long transaction when a host with many parties and guests is suspended] → bounded by the host's not-ended parties; notifications are inserted in batch; push delivery is already asynchronous.
- [Keycloak unavailable during a permanent suspension] → backend enforcement holds regardless; admin sees a warning and can retry; audit records the result.
- [Hard deletion loses guest photos as evidence] → snapshot in the audit log keeps text evidence; admins should review photos before canceling (preview shows the gallery count).
- [Changing the notification check constraint] → drop and recreate in `V25`; noted in the PR.
- [iOS shows a generic error for `ACCOUNT_SUSPENDED`] → acceptable for now; follow-up issue for a native suspension screen.

## Migration Plan

1. `V25__admin_moderation.sql`: create `user_suspension` and `admin_action` with indexes; drop and recreate the `notification.type` check with the new values. No existing data changes.
2. Deploy backend and frontend together (the suspension redirect must exist before the first suspension).
3. Rollback: revert deployment. Active suspensions are no longer enforced after rollback; permanent ones stay disabled in Keycloak and must be re-enabled by hand if needed (documented).
