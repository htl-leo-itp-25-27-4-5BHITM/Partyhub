# Design

## Context

Reports (`at.htl.report`) and moderation (`at.htl.moderation`) already give the admins a queue, an audit log and PartyHub system notifications. Suspended users are refused by `CurrentUserResolver.requireCurrentUser()`; only `/api/account/suspension` uses `requireCurrentUserEvenIfSuspended()`. Everybody shares one admin account, so tickets need no assignment to a person.

## Goals / Non-Goals

**Goals:** a simple two-sided conversation per ticket, appeals for suspended users, a queue that shows what waits longest, audit entries and notifications like the other admin actions.

**Non-Goals:** e-mail notifications, attachments, assigning tickets to individual admins, guest (not signed in) tickets, appeals for permanently suspended accounts (they cannot sign in, as before).

## Decisions

### D1 Data model (migration V33)
- `support_ticket`: `id`, `user_id` (FK, cascade), `category` (`QUESTION`, `PROBLEM`, `ACCOUNT`, `OTHER`, `APPEAL`), `subject` varchar(120) (null only for appeals), `status` (`OPEN`, `IN_PROGRESS`, `ANSWERED`, `CLOSED`), `suspension_id` (FK `user_suspension`, `ON DELETE SET NULL`, unique where not null: one appeal per suspension), `message_count`, `created_at`, `last_activity_at`, `waiting_since` (time the ticket last started waiting for the team; null while answered or closed), `closed_at`.
- `support_message`: `id`, `ticket_id` (FK, cascade), `author` (`USER`, `TEAM`), `admin_sub`, `admin_username` (team messages only), `body` varchar(2000), `created_at`.
- Check constraints mirror the enums; `subject IS NOT NULL OR category = 'APPEAL'`; `(category = 'APPEAL') = (suspension_id IS NOT NULL)` is not enforced in the database because `ON DELETE SET NULL` may clear the link; the application keeps it.
- Indexes: `(user_id, status)`, `(user_id, created_at)` for the limits, `(status, waiting_since)` for the queue, `(ticket_id, id)` for messages.

### D2 Status rules in one place
`SupportTicket` owns the transitions (`userWrote`, `teamReplied`, `markInProgress`, `close`, `reopen`); an impossible transition throws a conflict with code `ticket_status_conflict`, a message on a closed ticket `ticket_closed`. `waiting_since` is set when the ticket becomes open from answered/closed or is created, kept on user messages while waiting, and cleared on answered/closed.

### D3 Limits are checked under a lock
Like reports, the service locks the user row (`PESSIMISTIC_WRITE`) before counting open tickets (5, `too_many_open_tickets`, 409) and tickets created in 24 hours (10, `too_many_tickets`, 429). Messages lock the ticket row and use `message_count` (100, `ticket_full`, 409). One appeal per suspension is enforced by the lock, a check (`appeal_exists`, 409) and the unique index.

### D4 Endpoints
User (`@Authenticated`, writes `@Transactional`):
- `GET /api/support/tickets` own tickets; `POST /api/support/tickets` `{category, subject, message}`;
- `GET /api/support/tickets/{id}`; `POST /api/support/tickets/{id}/messages` `{message}`; `POST /api/support/tickets/{id}/close`;
- `GET /api/support/appeal` the appeal of the active suspension (`{suspended, appeal}`); `POST /api/support/appeal` `{message}`.

Ticket reads and writes resolve the user with `requireCurrentUserEvenIfSuspended()`; if the user is suspended and the ticket is not an appeal, the suspension response is thrown (the same 403 as everywhere). Listing and creating normal tickets use `requireCurrentUser()`. Admin callers have no user row and are refused by the resolver, as for reports.

Admin (`@RolesAllowed("admin")` under `/api/admin/tickets`): `GET` queue (`status`, `category`, `page`, `size` ≤ 50), `GET /{id}`, `POST /{id}/messages`, `POST /{id}/status` `{status: IN_PROGRESS | CLOSED | OPEN}`.

Text in responses is HTML-encoded like the other admin and moderation output; the browser decodes it and inserts it only as text.

### D5 Audit target becomes its own enum
`AdminAction.targetType` used `ReportTargetType`. Adding `TICKET` there would make tickets a reportable target. A new `moderation.AuditTarget` (`USER`, `PARTY`, `MEDIA`, `TICKET`) with `AuditTarget.of(ReportTargetType)` keeps the stored values; the migration extends `admin_action_target_type_check` and `admin_action_action_check` (`REPLY_TICKET`, `CHANGE_TICKET_STATUS`). The audit snapshot holds the subject (or "Appeal") and the user's handle; `affected` holds the old and new status. Reply texts are not copied into the audit log (they stay in the ticket).

### D6 Notifications
New system types `SUPPORT_TICKET_IN_PROGRESS`, `SUPPORT_TICKET_ANSWERED` and `SUPPORT_TICKET_CLOSED` with message keys `notifications.system.support.inProgress|answered|closed[Appeal]` and params `subject`, `ticket`. The notifications page shows an "Open ticket" button for them that leads to `/settings/support.html?ticket=<id>`.

### D7 Browser
- `settings/support.html` + `support.js`: list, "New ticket" form, detail with conversation, reply and close; linked from the settings overview ("More" section). Polling is not needed; the page reloads the ticket after each action.
- Suspension page: appeal form or the appeal conversation with a reply box.
- Admin area: new tab "Tickets" in `admin/tickets.js` (factory like `account-settings.js`), action and target filters for the audit log, tile "Tickets waiting" in the overview from `totals.waitingTickets` (counted inside the dashboard snapshot).

## Risks / Trade-offs

- A user could write many messages into their own tickets → capped at 100 per ticket and 5 open tickets.
- Shared admin account: replies show the username `partyhub-admin` to admins only; users only see "PartyHub team".
- Changing the audit enum type touches several call sites → covered by the existing moderation and report tests.
