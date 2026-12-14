# Spec Delta

## MODIFIED Requirements

### Requirement: Admin statistics overview
The admin area SHALL show platform totals: the number of party users, the number of parties (split into public and private) and, for parties that are not over, the number of different guests and the number of sign-ups. A party without an end time SHALL count as over 12 hours after its start. For a selected time range it SHALL show the parties created and the joins recorded in that range, as a series over time. The time ranges SHALL be the host dashboard's presets (7 days, 30 days, 3 months, 6 months) with the same start rules and the same daily or weekly grouping; 30 days SHALL be the default and any other range SHALL be rejected as invalid input. Joins SHALL be counted from recorded join history, counting each guest at most once per party and range. All figures and rankings of the overview SHALL describe the same moment, which the overview SHALL show. The overview SHALL say that deleted and canceled parties are not included. A figure that is missing SHALL be shown as unknown, never as zero.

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
