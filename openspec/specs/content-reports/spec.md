# content-reports Specification

## Purpose
Lets users report users, parties and photos to the PartyHub admins, gives admins a grouped review queue, and tells reporters when their report was reviewed, while keeping reporters anonymous to the reported person.

## Requirements

### Requirement: Users can report users, parties and photos
An authenticated party user SHALL be able to report another user, a party or a gallery photo. A report SHALL contain the target, one category and optional free text. The categories SHALL depend on the target type:

| Category | User | Party | Photo |
|---|:-:|:-:|:-:|
| Spam or advertising | ✓ | ✓ | ✓ |
| Harassment or bullying | ✓ | ✓ | ✓ |
| Hate speech or discrimination | ✓ | ✓ | ✓ |
| Nudity or sexual content | ✓ | ✓ | ✓ |
| Violence or dangerous content | ✓ | ✓ | ✓ |
| Drugs or illegal activity | | ✓ | ✓ |
| Fake profile or impersonation | ✓ | | |
| Fake or scam party | | ✓ | |
| Not suitable for the age group | | ✓ | |
| Wrong information | | ✓ | |
| Privacy violation | | | ✓ |
| Other | ✓ | ✓ | ✓ |

The free text SHALL be at most 500 characters, SHALL be required for "Other" and SHALL follow the project's text-input rules. A category that does not belong to the target type SHALL be rejected. An invalid report SHALL NOT be stored.

#### Scenario: User reports a party
- **WHEN** an authenticated user reports a party they can see with category "Fake or scam party" and no text
- **THEN** the system SHALL store an open report for that party and confirm it

#### Scenario: Category does not fit the target
- **WHEN** a user reports a photo with category "Fake profile or impersonation"
- **THEN** the system SHALL reject the report as invalid and store nothing

#### Scenario: "Other" without text
- **WHEN** a user reports a user with category "Other" and empty text
- **THEN** the system SHALL reject the report as invalid

#### Scenario: Text too long
- **WHEN** the free text is longer than 500 characters
- **THEN** the system SHALL reject the report as invalid

### Requirement: Reports are limited to visible content and protected against abuse
A user SHALL only report a party they are allowed to see and a photo in a gallery they are allowed to view; a refused report for such content SHALL NOT reveal whether it exists. A user SHALL be able to report any other existing user, including one they blocked or who blocked them. A user SHALL NOT report themselves, their own parties or their own photos. A reporter SHALL have at most one open or in-review report per target; a further report on the same target SHALL be answered as already reported without creating a new report. A reporter SHALL create at most 20 reports within 24 hours; further reports SHALL be rejected as too many requests. Admin accounts SHALL NOT create reports and SHALL NOT be reportable.

#### Scenario: Reporting a private party without access
- **WHEN** a user reports a private party they may not see
- **THEN** the system SHALL refuse the report the same way as for a party that does not exist

#### Scenario: Reporting oneself
- **WHEN** a user reports their own account, their own party or their own photo
- **THEN** the system SHALL reject the report

#### Scenario: Reporting the same target twice
- **WHEN** a user reports a target for which they already have an open or in-review report
- **THEN** the system SHALL answer that it was already reported and SHALL NOT create another report

#### Scenario: Daily limit reached
- **WHEN** a user who created 20 reports in the last 24 hours submits another
- **THEN** the system SHALL reject it as too many requests

### Requirement: Reporters stay anonymous to the reported person
The reported user, the host of a reported party and the uploader of a reported photo SHALL NOT be told that a report exists, by whom, or with which category or text, through any endpoint, notification or projection. Only admins SHALL see reports and their reporters.

#### Scenario: Reported user reads their own data
- **WHEN** a reported user reads their profile, notifications or any other of their own data
- **THEN** nothing in it SHALL indicate the report or the reporter

### Requirement: Reports keep a snapshot of the target
When a report is stored, the system SHALL record a snapshot of the target's display data at that moment: for a user the handle and display name, for a party the title and host handle, for a photo the party title and uploader handle. Admins SHALL see the snapshot even when the target was changed or deleted later, together with whether the target still exists.

#### Scenario: Photo deleted after the report
- **WHEN** the uploader deletes a reported photo before an admin reviews the report
- **THEN** the admin SHALL still see the report with its snapshot and the note that the photo no longer exists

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

### Requirement: Report review states
A report SHALL be in one of the states OPEN, IN_REVIEW, DISMISSED or ACTION_TAKEN. An admin SHALL be able to mark a target as in review, which moves all its open reports to IN_REVIEW and records which admin took it. An admin SHALL resolve a target as DISMISSED (no violation) or ACTION_TAKEN, with an optional internal note of at most 1000 characters; this SHALL move all of the target's open and in-review reports to that state and record the admin and the time. Resolved reports SHALL NOT change state again. Reports that arrive after a resolution SHALL start a new OPEN entry for the target.

#### Scenario: Admin dismisses a target
- **WHEN** an admin resolves a party with three open reports as DISMISSED
- **THEN** all three reports SHALL be DISMISSED with the admin and time recorded, and the party SHALL leave the queue

#### Scenario: Report after resolution
- **WHEN** a user reports a party whose earlier reports were already resolved
- **THEN** the party SHALL appear in the queue again with only the new report open

#### Scenario: Resolving twice
- **WHEN** an admin tries to resolve a target that has no open or in-review reports
- **THEN** the system SHALL reject the request without changing any report

### Requirement: Reporters receive feedback
When a report is resolved, its reporter SHALL receive one system notification per resolved report from PartyHub. It SHALL name the target as reported (from the snapshot), say that the report was reviewed, and say either that action was taken or that no violation was found. It SHALL NOT contain the admin's internal note, the kind of action, other reporters or anything about the reported person beyond the snapshot name.

#### Scenario: Action taken
- **WHEN** an admin resolves a reported photo as ACTION_TAKEN
- **THEN** each reporter of that photo SHALL receive a notification from PartyHub that their report was reviewed and action was taken

#### Scenario: No violation
- **WHEN** an admin resolves a reported user as DISMISSED
- **THEN** each reporter SHALL receive a notification that their report was reviewed and no violation was found, without the internal note

### Requirement: Browser offers reporting where the content is shown
The browser app SHALL offer "Report" on other users' profiles, on party detail pages of parties the user does not host and on gallery photos the user did not upload. The report dialog SHALL show only the categories that fit the target, SHALL require text for "Other", SHALL show the remaining characters and SHALL confirm success or "already reported". After reporting a user whom the reporter has not blocked, the browser SHALL offer to block that user as well; blocking SHALL only happen when the reporter confirms.

#### Scenario: Report from a profile
- **WHEN** a user reports another user from their profile and the report succeeds
- **THEN** the browser SHALL confirm the report and offer to block the user

#### Scenario: No report on own content
- **WHEN** a user views their own profile, a party they host or a photo they uploaded
- **THEN** the browser SHALL NOT show a "Report" action for it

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
