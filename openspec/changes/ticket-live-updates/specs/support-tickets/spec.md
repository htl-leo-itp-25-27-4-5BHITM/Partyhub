## ADDED Requirements

### Requirement: Open ticket conversations update themselves
While a user's ticket, a suspended user's appeal or a ticket in the admin area is shown and the page is visible, the page SHALL show new messages and status changes within 10 seconds without a reload, and again as soon as the page becomes visible. Messages already shown SHALL stay in place, a reply being typed SHALL be kept, and new messages SHALL be announced to screen readers. The page SHALL NOT ask for updates while it is hidden or no ticket is shown.

#### Scenario: The team answers while the user reads the ticket
- **WHEN** a user has a ticket open and an admin replies to it
- **THEN** within 10 seconds the user's page SHALL show the reply and the status "answered" without a reload, and text the user is typing SHALL stay

#### Scenario: The user writes while an admin has the ticket open
- **WHEN** an admin has a ticket open in the admin area and the user writes to it
- **THEN** within 10 seconds the admin area SHALL show the message without a reload, and a reply the admin is typing SHALL stay

#### Scenario: Appeal answered on the suspension page
- **WHEN** a suspended user has the suspension page open with an appeal and an admin replies
- **THEN** within 10 seconds the suspension page SHALL show the reply
