# Spec Delta

## MODIFIED Requirements

### Requirement: Every admin action is recorded in an audit log
Every admin write action — suspend, change suspension, lift suspension, cancel party, delete photo, start report review, set report priority, resolve reports — SHALL be recorded in the same transaction as the action, with the admin's account identity and username, the action, the target type and ID, a snapshot of the target's display data, the category, the message to the user, the internal note, the affected objects (for example the canceled party IDs) and the time. An action whose audit entry cannot be written SHALL NOT take effect. Admins SHALL be able to browse the log newest first, filtered by action, target or admin, paged with at most 50 entries. The app SHALL offer no way to change or delete audit entries.

#### Scenario: Admin suspends a user
- **WHEN** an admin suspends a user and two of their parties are canceled
- **THEN** the audit log SHALL contain the suspension with the user snapshot and the two canceled parties

#### Scenario: Browsing the log for one user
- **WHEN** an admin filters the audit log by a user
- **THEN** the log SHALL list every admin action on that user newest first

#### Scenario: Admin changes a report priority
- **WHEN** an admin changes the priority of a reported party from low to high
- **THEN** the audit log SHALL contain the party with the old and the new priority
