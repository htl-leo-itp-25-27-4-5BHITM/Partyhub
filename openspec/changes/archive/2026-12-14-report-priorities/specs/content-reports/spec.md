# Spec Delta

## MODIFIED Requirements

### Requirement: Admins review reports in a queue grouped by target
Admins SHALL see a queue of targets that have open or in-review reports, ordered by priority (high, normal, low), then by the number of such reports and then by the oldest report first, filterable by target type, status and priority, paged with at most 50 entries per page. Each entry SHALL show its priority as text, the target type, the snapshot, the number of reports per category and the time of the oldest and newest report. The detail of a target SHALL list its reports with category, text, reporter handle and time. Admin endpoints for reports SHALL follow the admin API access rules.

#### Scenario: Several users report the same party
- **WHEN** five users report the same party
- **THEN** the queue SHALL show one entry for that party with five reports

#### Scenario: Ordinary user opens the queue
- **WHEN** an authenticated party user requests the report queue
- **THEN** the system SHALL reject the request as forbidden

#### Scenario: Severe report before many harmless ones
- **WHEN** one user is reported once for "Violence or dangerous content" and another five times for "Spam or advertising"
- **THEN** the queue SHALL list the user reported for violence first

#### Scenario: Filter by priority
- **WHEN** an admin filters the queue by high priority
- **THEN** the queue SHALL show only entries whose priority is high

## ADDED Requirements

### Requirement: Queue entries have a priority
Every target with open or in-review reports SHALL have a priority. Each such report SHALL count with the priority of its category, and the target SHALL have the highest priority among them:

| Priority | Categories |
|---|---|
| High | Violence or dangerous content, Hate speech or discrimination, Harassment or bullying, Nudity or sexual content, Drugs or illegal activity, Not suitable for the age group |
| Normal | Fake profile or impersonation, Fake or scam party, Privacy violation, Other |
| Low | Spam or advertising, Wrong information |

Priorities SHALL be visible to admins only, never to reporters, reported people or other users.

#### Scenario: Most severe reason counts
- **WHEN** a party has three pending reports for "Wrong information" and one for "Drugs or illegal activity"
- **THEN** its priority SHALL be high

#### Scenario: Reporter does not learn the priority
- **WHEN** a user submits a report or receives feedback on it
- **THEN** nothing in it SHALL mention a priority

### Requirement: Admins can override a priority
An admin SHALL be able to set the priority of a target with open or in-review reports to high, normal or low, or return it to automatic. A manual priority SHALL replace the category priority of the reports pending at that moment. Reports that arrive later SHALL count with their own category, so they can raise the target but not lower it. The detail view SHALL show whether the priority was set manually. After the target is resolved, a new entry SHALL start with the automatic priority.

#### Scenario: Admin raises a spam report
- **WHEN** an admin sets the priority of a target reported for spam to high
- **THEN** the target SHALL be listed with the high-priority entries and marked as manually set

#### Scenario: Severe report after lowering
- **WHEN** an admin set a target to low and another user then reports it for "Violence or dangerous content"
- **THEN** its priority SHALL be high

#### Scenario: Back to automatic
- **WHEN** an admin returns a target reported for spam to automatic
- **THEN** its priority SHALL be low again

#### Scenario: Nothing pending
- **WHEN** an admin sets the priority of a target without open or in-review reports
- **THEN** the system SHALL reject the request and change nothing
