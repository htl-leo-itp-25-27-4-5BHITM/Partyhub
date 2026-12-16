# Proposal

## Why

A ticket conversation only shows new messages after a reload. Users wait for the team's answer on the ticket page and admins wait for the user's reply in the admin area; both have to reload by hand to see it.

## What Changes

- The open ticket in Settings → Help & support, the appeal on the suspension page and the open ticket in the admin area's Tickets tab load again every 5 seconds while they are shown and the page is visible, and when the page becomes visible again.
- Only new messages are added; a reply being typed, its cursor and the reader's place stay. Status, progress and the reply form follow the ticket. In the admin area the queue is refreshed quietly as well.
- New messages are announced to screen readers.
- A reply that fails to send now stays in the admin's reply field.

## Capabilities

### New Capabilities
- none

### Modified Capabilities
- `support-tickets`: open ticket conversations update themselves.

## Impact

- Frontend only: new shared `ticket-live.js`; `settings/support.js`, `suspended/suspended.js`, `admin/tickets.js`. No new endpoint, no new texts.
- Load: one request per open ticket view every 5 seconds, using the existing detail endpoints.
