## ADDED Requirements

### Requirement: Admins are alerted about open tickets
The admin area SHALL check at least every 30 seconds while it is open how many tickets have the status "open" (waiting for the team) and SHALL show that number on the tickets section and at the start of the page title; with none, no number SHALL be shown. When a ticket became open after the previous check, including the last check in the same browser before the page was closed, the admin area SHALL show a notice naming the subject and the user's handle of the most recent one, or the number of new ones when there are several, with a way to open that ticket or the queue. The first check in a browser SHALL NOT show a notice. Tickets an admin reopened in the admin area SHALL NOT cause a notice for that admin. Admins SHALL be able to turn on desktop alerts per browser; with desktop alerts on and the page in the background, a new open ticket SHALL also produce a browser notification without message text. The check SHALL use an admin-only endpoint that returns the number of open tickets, how many became open after a given time, the most recent open ticket and the server time to use for the next check; an invalid time SHALL be refused as invalid input.

#### Scenario: A user opens a ticket while an admin works
- **WHEN** the admin area is open and a user opens a ticket
- **THEN** within 30 seconds the tickets section SHALL show the new number of open tickets and the admin area SHALL show a notice with the ticket's subject and the user's handle

#### Scenario: Several tickets arrive during a break
- **WHEN** two tickets became open after the last check in this browser and the admin opens the admin area again
- **THEN** the notice SHALL say that two tickets are new and SHALL open the queue

#### Scenario: Admin reopens a ticket
- **WHEN** an admin reopens a closed ticket in the admin area
- **THEN** the number of open tickets SHALL include it but no notice SHALL be shown for it

#### Scenario: Ordinary user asks for the ticket check
- **WHEN** a party user without the admin role requests the ticket check
- **THEN** the system SHALL refuse it as forbidden
