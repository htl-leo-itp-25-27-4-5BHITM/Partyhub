# Spec Delta

## MODIFIED Requirements

### Requirement: Users can create and manage parties
The system SHALL allow an authenticated user to create a party and SHALL allow only the party's stored host to update or delete it. An admin MAY additionally cancel any party according to the admin moderation rules. The authenticated creator SHALL become the host, and lifecycle requests SHALL NOT transfer host ownership.

#### Scenario: Host creates a party
- **WHEN** an authenticated user submits valid party data
- **THEN** the system SHALL create the party with the submitted mutable attributes and assign the authenticated user as its host

#### Scenario: Create payload supplies another host
- **WHEN** a create request includes a host identifier that differs from the authenticated user
- **THEN** the system SHALL ignore or reject that identifier and SHALL NOT assign another user as host

#### Scenario: Anonymous user attempts to create a party
- **WHEN** a request without authenticated PartyHub identity attempts to create a party
- **THEN** the system SHALL reject the request and SHALL NOT create a party

#### Scenario: Host submits party attributes
- **WHEN** a host creates or updates a party
- **THEN** the system SHALL support title, description, start and optional end time, location coordinates and address, `PUBLIC` or `PRIVATE` visibility, theme, fee, minimum and maximum age, capacity, and website according to the lifecycle validation contract

#### Scenario: Host edits a party
- **WHEN** the stored host submits a valid update for their party
- **THEN** the system SHALL persist the submitted mutable party details and preserve the stored host

#### Scenario: Non-host attempts to edit a party
- **WHEN** an authenticated user other than the stored host attempts to update the party
- **THEN** the system SHALL deny the update, preserve the existing party fields, and preserve the existing host

#### Scenario: Host deletes a party
- **WHEN** the stored host deletes their party
- **THEN** the system SHALL remove the party and trigger notification behavior according to the party notification rules

#### Scenario: Non-host attempts to delete a party
- **WHEN** an authenticated user other than the stored host attempts to delete the party
- **THEN** the system SHALL deny the deletion and preserve the party

#### Scenario: Admin cancels a party
- **WHEN** an admin cancels a party through the admin moderation actions
- **THEN** the system SHALL remove the party and notify according to the admin moderation rules instead of the host deletion notifications

#### Scenario: Lifecycle mutation targets a missing party
- **WHEN** an authenticated user attempts to update or delete a party that does not exist
- **THEN** the system SHALL report that the party is unavailable and SHALL NOT create replacement state

## ADDED Requirements

### Requirement: Parties of suspended hosts are not visible to others
While a party's host is suspended, the party SHALL be excluded from every other viewer's eligible party set, from party details, galleries and joins, as if it did not exist. The host's suspension SHALL NOT be revealed. When the suspension ends, the party SHALL become visible again under the normal visibility rules.

#### Scenario: Viewer queries parties while the host is suspended
- **WHEN** any user lists, searches or opens a party whose host is currently suspended
- **THEN** the party SHALL NOT be returned and opening it directly SHALL respond as not found

#### Scenario: Suspension ended
- **WHEN** the host's suspension ends
- **THEN** their remaining parties SHALL be visible again to the users allowed to see them
