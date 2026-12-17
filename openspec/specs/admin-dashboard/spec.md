# admin-dashboard Specification

## Purpose
Gives the people who run PartyHub a separate, protected admin area with read-only platform statistics, rankings and search, as the base for later reporting and moderation features.

## Requirements

### Requirement: Admin accounts are separate from party users
An admin account SHALL be a Keycloak account that holds the realm role `admin`. An admin account SHALL be a dedicated account for managing the platform and SHALL NOT act as a party user: it SHALL have no PartyHub profile, SHALL NOT host, join, favorite or follow, and SHALL NOT appear in user search, profiles, follower lists, rankings or statistics. The role SHALL only be given to dedicated accounts, never to an account someone already uses as a party user.

#### Scenario: Admin signs in
- **WHEN** an admin account completes the Keycloak login in the browser
- **THEN** the browser SHALL take the admin to the admin area instead of the normal app

#### Scenario: Admin is not counted
- **WHEN** an admin requests user statistics, rankings or user search results
- **THEN** no admin account SHALL appear in or be counted by them

### Requirement: Admin API requires the admin role
Every admin endpoint SHALL require a validated access token that carries the realm role `admin`. A caller without a valid token SHALL be rejected as unauthenticated; an authenticated caller without the role SHALL be rejected as forbidden and SHALL receive no admin data. The dev-only `X-User-Id` header SHALL NOT grant the admin role. Admin endpoints in this capability SHALL be read-only and SHALL NOT change any stored state.

#### Scenario: Anonymous caller requests admin data
- **WHEN** a caller without a valid access token calls an admin endpoint
- **THEN** the system SHALL reject the request as unauthenticated

#### Scenario: Ordinary user requests admin data
- **WHEN** an authenticated party user without the `admin` role calls an admin endpoint
- **THEN** the system SHALL reject the request as forbidden without any admin data

#### Scenario: Dev header used to reach the admin API
- **WHEN** a caller in a dev environment sends only an `X-User-Id` header to an admin endpoint
- **THEN** the system SHALL NOT treat the caller as an admin

### Requirement: Admin area in the browser is only available to admins
The browser app SHALL provide an admin area that shows its content only after it has confirmed that the signed-in account holds the `admin` role. Ordinary users SHALL see no navigation entry to it; an ordinary user who opens it directly SHALL be sent to the normal app without seeing admin content. The admin area SHALL offer the admin a logout.

#### Scenario: Ordinary user opens the admin area
- **WHEN** a signed-in party user opens the admin area's address directly
- **THEN** the browser SHALL redirect them to the normal app without showing admin content

#### Scenario: Anonymous visitor opens the admin area
- **WHEN** a visitor who is not signed in opens the admin area
- **THEN** the browser SHALL start the Keycloak login and show the admin area only if the account holds the `admin` role

### Requirement: Admin statistics overview
The admin area SHALL show platform totals: the number of party users, the number of parties (split into public and private) and, for parties that are not over, the number of different guests and the number of sign-ups, and the number of support tickets waiting for the team's answer (status open), which SHALL be the same number as on the tickets section and SHALL follow it while the admin area is open. A party without an end time SHALL count as over 12 hours after its start. For a selected time range it SHALL show the parties created and the joins recorded in that range, as a series over time whose legend SHALL show the range's totals, the same numbers as the figures for that range. The time ranges SHALL be the host dashboard's presets (7 days, 30 days, 3 months, 6 months) with the same start rules and the same daily or weekly grouping; 30 days SHALL be the default and any other range SHALL be rejected as invalid input. Joins SHALL be counted from recorded join history, counting each guest at most once per party and range. All figures and rankings of the overview SHALL describe the same moment, which the overview SHALL show. The overview SHALL say that deleted and canceled parties are not included. A figure that is missing SHALL be shown as unknown, never as zero.

#### Scenario: Admin opens the overview
- **WHEN** an admin opens the overview without choosing a range
- **THEN** the system SHALL return the totals and the 30-day series of parties created and joins

#### Scenario: Unsupported range
- **WHEN** an admin requests the overview with a range outside the four presets
- **THEN** the system SHALL reject the request with a validation error

#### Scenario: One person joins several parties
- **WHEN** one user is a guest of two upcoming parties and of one party that is over
- **THEN** the overview SHALL count one guest and two sign-ups

#### Scenario: Data changes while the overview loads
- **WHEN** a party is created while an admin loads the overview
- **THEN** the totals, the series and the rankings SHALL all include it or all leave it out

#### Scenario: No data
- **WHEN** nothing happened in the selected range
- **THEN** the overview SHALL show 0 and a series of zeros for every day or week of the range

#### Scenario: Missing figure
- **WHEN** the browser does not receive a figure
- **THEN** it SHALL show "–" instead of 0

#### Scenario: Tickets waiting
- **WHEN** two tickets are open, one is in progress and one is answered
- **THEN** the overview SHALL show 2 tickets waiting for the team, the same number as on the tickets section

#### Scenario: Series and figures agree
- **WHEN** an admin looks at the series for a range
- **THEN** its legend SHALL show the parties created and the joins of that range, the same numbers as the figures above it

### Requirement: Admin rankings
The admin area SHALL show these rankings for the selected time range, each limited to the top 10 by default and to at most 50: users by number of parties they created in the range; parties created in the range by joined guests, ties broken by favorites and then by the more recent creation time; and users by current number of accepted followers. Rankings SHALL include private parties, private accounts and, in the party ranking, parties without a host, and SHALL show for each user only the handle, display name and the ranked figure, and for each party only its title, visibility, host handle, start time and the ranked figures.

#### Scenario: Top hosts
- **WHEN** an admin requests the host ranking for 30 days
- **THEN** the system SHALL list the users with the most parties created in that range, most first, with handle, display name and party count

#### Scenario: Ties in the party ranking
- **WHEN** two parties in the range have the same number of joined guests
- **THEN** the party with more favorites SHALL rank higher, and with equal favorites the more recently created one

#### Scenario: Limit out of bounds
- **WHEN** an admin requests a ranking with a limit below 1 or above 50
- **THEN** the system SHALL reject the request with a validation error

#### Scenario: Party without a host
- **WHEN** a party created in the range has no host
- **THEN** the party ranking SHALL list it and say that it has no host

### Requirement: Admin search and detail views
Admins SHALL be able to search party users by handle or display name and parties by title, including private accounts and private parties, with paged results of at most 50 entries per page. Blocks between users SHALL NOT hide results from an admin. A user detail view SHALL show handle, display name, e-mail, whether the account is private, the numbers of parties hosted, parties joined, followers and following, and the user's hosted parties. A party detail view SHALL show title, visibility, host, start and end time, creation time, capacity, number of joined guests and number of favorites. Detail views SHALL NOT show guest lists, invitations, locations of users, phone numbers, birth dates or media.

#### Scenario: Search finds a private account
- **WHEN** an admin searches for the handle of a private account
- **THEN** the result SHALL include that account

#### Scenario: Detail view of a user
- **WHEN** an admin opens a user's detail view
- **THEN** the system SHALL show the listed profile fields and counts and SHALL NOT show the user's phone number or birth date

#### Scenario: Unknown user or party
- **WHEN** an admin requests the detail view of an ID that does not exist
- **THEN** the system SHALL respond with not found

### Requirement: Admins manage the signed-in devices of their account
The admin area SHALL list the active sessions of the signed-in admin account with device, browser, IP address, sign-in time and last activity, and SHALL mark the current one. An admin SHALL be able to sign out any other session and all other sessions at once. The current session SHALL only be ended through "Log out". Only sessions of the admin's own account SHALL be visible or affected.

#### Scenario: Sign out a forgotten device
- **WHEN** an admin signs out another session of the account
- **THEN** that session SHALL end, SHALL leave the list, and the device SHALL lose access once its current access token expires

#### Scenario: Sign out all other devices
- **WHEN** an admin signs out all other devices
- **THEN** only the current session SHALL remain

#### Scenario: Session of another account
- **WHEN** an admin requests to end a session that does not belong to their account
- **THEN** the system SHALL answer that it was not found and change nothing

### Requirement: Admins manage the allowed authenticator devices
The admin area SHALL list the authenticator devices registered for the signed-in admin account with name and registration time, without any secret. An admin SHALL be able to add a device through Keycloak after signing in again, and to remove a device if they signed in within the last 5 minutes. The last authenticator device SHALL NOT be removable. Several people MAY register their own device for a shared account.

#### Scenario: Second person gets access
- **WHEN** an admin adds a device and a second person scans the code with their phone
- **THEN** both devices SHALL be listed and each SHALL be accepted as second factor

#### Scenario: Removed device
- **WHEN** an admin removes one of two devices
- **THEN** codes of the removed device SHALL no longer be accepted at sign-in

#### Scenario: Last device
- **WHEN** an admin tries to remove the only registered device
- **THEN** the system SHALL refuse and keep it

#### Scenario: Sign-in too long ago
- **WHEN** an admin who signed in more than 5 minutes ago removes a device
- **THEN** the system SHALL require signing in again before removing it

### Requirement: Admins change their password from the admin area
The admin area SHALL start Keycloak's password change for the signed-in admin account and SHALL show whether it succeeded or was canceled.

#### Scenario: Password changed
- **WHEN** an admin changes the password and returns from Keycloak
- **THEN** the settings SHALL confirm the change
