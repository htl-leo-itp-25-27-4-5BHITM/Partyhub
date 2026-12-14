# Spec Delta

## MODIFIED Requirements

### Requirement: Admins suspend users for a fixed duration
An admin SHALL be able to suspend a party user for one of the preset durations 7 days, 1 month, 6 months or 1 year, for a custom duration, or permanently, measured from the moment of the suspension (calendar months and years). A custom duration SHALL consist of a whole number of at least 1 and one of the units minutes, hours, days or months, and SHALL NOT be longer than 5 years. The admin area SHALL offer the custom duration as a number field and a unit next to the presets and SHALL show the entered duration in the confirmation. A custom duration SHALL be shown as entered, for example "5 minutes" or "1 hour", wherever a preset duration is shown. A suspension SHALL require a category from the user report categories and MAY contain a message to the user of at most 500 characters and an internal note of at most 1000 characters. A user SHALL have at most one active suspension. Every suspension, change and lift SHALL be kept in the user's suspension history, which admins see in the user detail view. Moderation endpoints SHALL follow the admin API access rules; admin accounts are not party users and therefore SHALL NOT be suspendable.

#### Scenario: Admin suspends a user for 7 days
- **WHEN** an admin suspends a user for 7 days with category "Harassment or bullying"
- **THEN** the user SHALL be suspended until exactly 7 days later and the suspension SHALL appear in their history

#### Scenario: Admin suspends a user for a custom duration
- **WHEN** an admin enters 5 and selects minutes as the duration of a suspension
- **THEN** the user SHALL be suspended until exactly 5 minutes later and the suspension page, the e-mail and the history SHALL show "5 minutes"

#### Scenario: Unsupported duration
- **WHEN** an admin requests a custom suspension of 0 minutes, of a negative or fractional number, without a number or unit, with an unknown unit, or of more than 5 years
- **THEN** the system SHALL reject the request as invalid and change nothing

#### Scenario: User already suspended
- **WHEN** an admin tries to create a second suspension for a user who is currently suspended
- **THEN** the system SHALL reject it and point to changing the existing suspension

### Requirement: Admins change or lift a suspension
An admin SHALL be able to change the duration of an active suspension to any supported duration, including a custom one, counted from the original start, and to lift it early. A change whose new end is not in the future SHALL be rejected with a hint to lift the suspension instead. Lifting SHALL end the suspension immediately. A suspension whose end has passed SHALL count as ended without any admin action.

#### Scenario: Suspension ends by itself
- **WHEN** the end time of a 7-day suspension has passed
- **THEN** the user SHALL be able to use PartyHub normally again

#### Scenario: Admin lifts a suspension early
- **WHEN** an admin lifts an active suspension
- **THEN** the user SHALL be able to use PartyHub normally again immediately

#### Scenario: Admin changes to a custom duration
- **WHEN** an admin changes a 7-day suspension that started 1 day ago to 3 days
- **THEN** the suspension SHALL end exactly 3 days after its original start

#### Scenario: New duration is already over
- **WHEN** an admin changes a suspension that started 2 hours ago to 5 minutes
- **THEN** the system SHALL reject the change, keep the suspension as it was and point to lifting it

## ADDED Requirements

### Requirement: The suspension page reacts when the suspension ends
While the suspension page is open, it SHALL check again when the shown end time has passed and, if the account is no longer suspended, SHALL show that the account is active again with a way back to PartyHub, without the user reloading the page.

#### Scenario: Short suspension ends while the page is open
- **WHEN** a user keeps the suspension page open until their 5-minute suspension has ended
- **THEN** the page SHALL show that the account is active again and offer the way back to PartyHub

#### Scenario: Suspension was extended in the meantime
- **WHEN** the shown end time passes but an admin has extended the suspension
- **THEN** the page SHALL show the new duration and end date
