# Proposal

## Why

Admins only learn about a new support ticket, an appeal or a user's reply when they happen to open the Tickets tab. Users then wait longer than necessary, and appeals of suspended users can go unnoticed.

## What Changes

- The admin area checks every 30 seconds whether tickets wait for the team's first answer or for an answer to the user's last message (status "open").
- The Tickets tab shows the number of open tickets as a badge, and the browser tab title starts with that number.
- When an open ticket arrives or a user writes again after the last visit or the last check, the admin area shows a notice ("New in Tickets: …") with a button that opens the ticket, or the queue when several are new.
- Admins can turn on desktop alerts for this browser; then a new ticket also shows a browser notification while the admin area is in the background. The choice is stored per browser.
- New admin endpoint `GET /api/admin/tickets/attention?since=…` with the number of open tickets, how many of them became open after `since`, the most recent one and the server time to use as the next `since`.

## Capabilities

### New Capabilities
- none

### Modified Capabilities
- `support-tickets`: admins are alerted about open tickets in the admin area.

## Impact

- Backend: `SupportService.attention`, `AdminSupportResource` endpoint; no schema change (uses `support_ticket.status` and `waiting_since` with the existing queue index).
- Frontend: new `admin/ticket-alerts.js`, badge and notice in `admin.html`, styles in `admin.css`; `tickets.js` reports its own changes so an admin is not alerted about tickets they just reopened.
- i18n: a few new `admin.ticketAlerts.*` texts in all complete languages.
