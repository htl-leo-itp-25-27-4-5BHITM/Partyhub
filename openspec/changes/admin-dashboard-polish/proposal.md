# Proposal

## Why

The admin area should be easy to read and its numbers easy to follow. Two numbers about tickets disagreed (the tile counted open and in-progress tickets, the tab badge only open ones, and the tile did not update), the chart could not be compared with the tiles, and empty lists, paging and spacing were inconsistent; on phones the detail of a chosen entry stayed out of view.

## What Changes

- "Tickets waiting" counts tickets waiting for the team's answer (status open), the same number as the Tickets tab badge, and follows it while the page is open.
- The chart legend shows the range's totals (parties created, joins), the same numbers as the tiles; days without activity show no bar.
- Empty lists show their message in the list; paging appears only with more than one page.
- Audit log entries: action and target on one line, time, admin and reason below.
- Consistent spacing under the tabs and around the overview note; on phones the detail scrolls into view after choosing an entry and the search field keeps its margin.

## Capabilities

### Modified Capabilities
- `admin-dashboard`: the tickets figure means waiting for the team's answer and matches the tickets section; the series legend shows the range totals.

## Impact

- Backend: `AdminService.totals()` counts status OPEN only (`totals.waitingTickets`).
- Frontend: `admin.js`, `admin.css`, `admin.html`, `tickets.js`, `ticket-alerts.js`; hint text `admin.tiles.waitingTicketsHint` in all complete languages.
