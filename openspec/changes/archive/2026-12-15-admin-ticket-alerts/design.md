# Design

## Context

All admins share one Keycloak account (`partyhub-admin`) and have no party profile, so the existing in-app notifications (stored per user) do not fit. The admin area is a single page that stays open while admins work.

## Decisions

- **Polling, not push.** The page asks `GET /api/admin/tickets/attention` every 30 seconds and when it becomes visible again. One count and one indexed lookup per call; no WebSocket or server state.
- **What counts.** Status `OPEN` only: new tickets and appeals, reopened ones and answered ones the user wrote to again. `IN_PROGRESS` tickets already have an admin.
- **"New" is decided by the server clock.** The response carries `checkedAt`; the page sends it back as `since`. A ticket is new when its `waitingSince` is after `since`. The last `checkedAt` is kept in `localStorage`, so after a break the admin sees what arrived meanwhile. The first visit in a browser only sets the badge.
- **Own actions are not alerts.** After a reply or status change in the Tickets tab, the page checks again quietly and moves `since` forward.
- **Desktop alerts are opt-in** (button with `aria-pressed`), use the browser Notification API, appear only while the page is hidden, and never include message text, only the subject and handle the queue shows anyway.
- **Endpoint.** `since` is an ISO local date-time like the API's other times; an unparsable value is `400 invalid_input`. Admin-only like every `/api/admin` resource; `Cache-Control: no-store`.

## Risks

- Browsers slow timers in background tabs to about once a minute; alerts can then arrive up to a minute late.
- `localStorage` is per browser: two admins on different computers each get their own alerts, which is intended.
