# Spec Delta

## MODIFIED Requirements

### Requirement: Suspended users see why and can do nothing else
While a user is suspended, the backend SHALL refuse every request that needs an acting party user with a forbidden response that identifies the suspension and contains its end (or that it is permanent), its category and the message to the user, but not the internal note or the admin's identity. The suspended user SHALL be able to read their own suspension details and to send, read and continue their appeal as described in the support-tickets capability; every other ticket request SHALL be refused with the suspension response. The browser SHALL show a suspension page instead of the app with the text "An admin suspended your account for <duration>", the reason, the end date, the appeal and a logout. Push and e-mail notifications other than the suspension notice SHALL NOT be sent to a suspended user. When a suspension starts, the user SHALL receive an e-mail with the same information; a failure to send it SHALL NOT undo the suspension. A permanent suspension SHALL also disable the account in Keycloak and end its sessions; lifting a permanent suspension SHALL enable it again.

#### Scenario: Suspended user opens the app
- **WHEN** a user who is suspended for 7 days signs in and opens PartyHub
- **THEN** the browser SHALL show the suspension page with the duration, reason and end date and no app content

#### Scenario: Suspended user calls the API
- **WHEN** a suspended user tries to create a party, join a party, follow someone or upload a photo
- **THEN** the system SHALL refuse with the suspension response and change nothing

#### Scenario: Permanent suspension
- **WHEN** an admin suspends a user permanently
- **THEN** the Keycloak account SHALL be disabled, its sessions ended, and the user SHALL receive the suspension e-mail

### Requirement: Every admin action is recorded in an audit log
Every admin write action — suspend, change suspension, lift suspension, cancel party, delete photo, start report review, set report priority, resolve reports, reply to a ticket, change a ticket's status — SHALL be recorded in the same transaction as the action, with the admin's account identity and username, the action, the target type (user, party, photo or ticket) and ID, a snapshot of the target's display data, the category, the message to the user, the internal note, the affected objects (for example the canceled party IDs) and the time. An action whose audit entry cannot be written SHALL NOT take effect. Admins SHALL be able to browse the log newest first, filtered by action, target or admin, paged with at most 50 entries. The app SHALL offer no way to change or delete audit entries.

#### Scenario: Admin suspends a user
- **WHEN** an admin suspends a user and two of their parties are canceled
- **THEN** the audit log SHALL contain the suspension with the user snapshot and the two canceled parties

#### Scenario: Browsing the log for one user
- **WHEN** an admin filters the audit log by a user
- **THEN** the log SHALL list every admin action on that user newest first

#### Scenario: Admin changes a report priority
- **WHEN** an admin changes the priority of a reported party from low to high
- **THEN** the audit log SHALL contain the party with the old and the new priority

#### Scenario: Admin closes a ticket
- **WHEN** an admin closes a user's ticket
- **THEN** the audit log SHALL contain the ticket with its subject, the user's handle and the old and the new status
