## ADDED Requirements

### Requirement: Weekly recommendation email is opt-in
PartyHub SHALL offer a weekly recommendation email that every user, including existing users, receives only after opting in under the notification settings. Delivery SHALL also require the master notification switch, the email channel, the global email switch and an unsuspended account. The job SHALL run on Thursdays at 10:00 Europe/Vienna, rank visible public parties starting within the next 14 days with the same rules as the recommendation list but without device coordinates, exclude parties the user hosts, has joined or was already sent, and send up to five parties that have a specific reason (friends, theme, host or popularity). An empty selection SHALL send no email. The system SHALL record the last send date and the sent party IDs per recipient.

#### Scenario: User has not opted in
- **WHEN** the weekly job runs for a user who has not enabled recommended parties
- **THEN** the user SHALL receive no recommendation email

#### Scenario: No party with a specific reason
- **WHEN** an opted-in user has no eligible party with a friends, theme, host or popularity reason
- **THEN** the system SHALL send no email to that user

#### Scenario: Party already sent
- **WHEN** a party was included in an earlier recommendation email to a user
- **THEN** it SHALL NOT be sent to that user again

### Requirement: Recommendation email can be unsubscribed safely
Each recommendation email SHALL contain an opaque unsubscribe link and one-click unsubscribe headers. Opening the link SHALL show a confirmation page and SHALL NOT unsubscribe by itself, so mail scanners cannot unsubscribe a user. A one-click POST with the token SHALL disable only the recommendation email. Disabling the email or changing the email address SHALL invalidate earlier tokens.

#### Scenario: Mail scanner fetches the link
- **WHEN** an automated scanner fetches the unsubscribe link with GET
- **THEN** the subscription SHALL stay active

#### Scenario: One-click unsubscribe
- **WHEN** the mail client sends the one-click unsubscribe POST with a valid token
- **THEN** only the recommendation email SHALL be disabled

#### Scenario: Stale token
- **WHEN** an unsubscribe request uses a token from before the user disabled the email or changed their address
- **THEN** the system SHALL NOT change any setting
