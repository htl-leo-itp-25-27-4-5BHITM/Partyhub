# Proposal

## Why

People who use PartyHub have no way to ask the team a question, report a bug or ask for help with their account, and a suspended user cannot object to a suspension. The admins only learn about problems through content reports, which are about other people's content, not about the user's own concern.

## What Changes

- New "Help & support" page in the settings: users open a support ticket with a category (question, problem, account, other), a subject and a message, see their own tickets with status, write replies and close a ticket.
- Suspended users can send one appeal per suspension from the suspension page and exchange messages about it there. Nothing else becomes available to them.
- New "Tickets" tab in the admin area: queue with status and category filters, oldest waiting first; detail with the conversation and the user; admins reply, mark a ticket as in progress, close it and reopen it. The overview shows the number of tickets waiting for an answer.
- A user receives an in-app notification from PartyHub when an admin starts working on, answers or closes their ticket, and sees the ticket's progress (sent → in progress → answered → closed).
- Every admin ticket action is written to the audit log, which gains the target type "ticket".
- Limits against misuse: at most 5 tickets that are not closed per user, at most 10 new tickets per 24 hours, at most 100 messages per ticket, length limits, no HTML; every user only ever sees their own tickets.
- Deleting an account deletes its tickets.

## Capabilities

### New Capabilities
- `support-tickets`: users' support tickets and appeals, the conversation with the admins, the admins' ticket queue, notifications and limits.

### Modified Capabilities
- `admin-moderation`: suspended users may read and write their appeal; the audit log covers ticket actions; PartyHub notifies users about answered and closed tickets.
- `admin-dashboard`: the overview shows the number of tickets waiting for an answer.

## Impact

- Database: migration V33 with the tables `support_ticket` and `support_message`, plus the extended check constraints for the audit log (`action`, `target_type`) and the notification types.
- Backend: new package `at.htl.support` (entities, service, user and admin resources); the audit log's target type becomes its own enum `AuditTarget` (same stored values plus `TICKET`); account deletion removes tickets; the admin dashboard snapshot counts waiting tickets.
- API: `/api/support/tickets…`, `/api/support/appeal`, `/api/admin/tickets…`; `GET /api/admin/stats/dashboard` gains `totals.waitingTickets`.
- Browser: `settings/support.html`, the suspension page, the admin area (`admin/tickets.js`), the notifications page and the i18n catalogs.
- Docs and tests: `docs/admin-dashboard.md`, the API contract matrix, new `api/support.http`, Java tests, the browser test.
