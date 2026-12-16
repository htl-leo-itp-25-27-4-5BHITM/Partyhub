## MODIFIED Requirements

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
