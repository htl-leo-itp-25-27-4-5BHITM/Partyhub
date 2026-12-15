# admin-moderation Specification

## Purpose
Lets PartyHub admins act on harmful users and content: suspend users, cancel parties and delete photos, inform the people affected, and keep an audit log of every admin action.

## Requirements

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

### Requirement: Suspended users are hidden from others
While a user is suspended, they SHALL NOT appear in user search, follower or following lists shown to others, or party guest lists shown to others, and their profile SHALL be shown to others as unavailable without mentioning a suspension. Follows, joins and photos SHALL be kept and SHALL become visible again when the suspension ends.

#### Scenario: Someone opens a suspended user's profile
- **WHEN** another user opens the profile of a suspended user
- **THEN** the profile SHALL be shown as unavailable, the same way as for an account that cannot be shown, without the word "suspended"

### Requirement: A suspended host's parties are canceled or hidden
When a user is suspended, every party they host that has not ended and starts before the suspension ends SHALL be canceled, including parties that are running; a permanent suspension SHALL cancel all of them. Parties that start after the suspension ends SHALL be hidden from all other users until it ends and SHALL then be visible again. When a suspension is extended, the rule SHALL be applied again with the new end. When a suspension is shortened or lifted, canceled parties SHALL stay canceled. Before confirming, the admin SHALL see how many parties will be canceled and how many people will be notified.

#### Scenario: Party during the suspension
- **WHEN** a host with a party in 3 days is suspended for 7 days
- **THEN** that party SHALL be canceled and its guests and pending invitees notified

#### Scenario: Party after the suspension
- **WHEN** a host with a party in 20 days is suspended for 7 days
- **THEN** the party SHALL stay but SHALL be hidden from others until the suspension ends

#### Scenario: Suspension extended
- **WHEN** an admin extends that suspension to 1 month
- **THEN** the party in 20 days SHALL be canceled and its guests and pending invitees notified

#### Scenario: Suspension lifted after cancellations
- **WHEN** an admin lifts a suspension that had canceled parties
- **THEN** the canceled parties SHALL stay canceled and the hidden parties SHALL become visible again

### Requirement: Admins cancel parties
An admin SHALL be able to cancel any party with a category from the party report categories, an optional message of at most 500 characters to the host and guests, and an optional internal note. Canceling SHALL remove the party the same way as a host's deletion, including its gallery, after taking a snapshot for the audit log. Before confirming, the admin SHALL see how many people will be notified.

#### Scenario: Admin cancels a scam party
- **WHEN** an admin cancels a party with category "Fake or scam party"
- **THEN** the party SHALL no longer be visible or reachable, and its host, joined guests and pending invitees SHALL be notified

### Requirement: People affected by admin actions are notified by PartyHub
Admin actions SHALL send system notifications from PartyHub, not from a user:
- for a party canceled by an admin: joined guests and pending invitees SHALL receive "The party "<title>" was canceled by PartyHub." with the category and the admin's message; the host SHALL receive the same with the note that an admin canceled it;
- for a party canceled because its host was suspended: joined guests and pending invitees SHALL receive "The party "<title>" was canceled." without any reason that reveals the suspension; the host SHALL see the canceled parties on the suspension page;
- for a deleted photo: the uploader SHALL receive "An admin removed your photo in "<party title>"." with the category.
Each person SHALL be notified at most once per action. No notification SHALL contain the internal note or the admin's identity.

#### Scenario: Guest of a suspended host's party
- **WHEN** a party is canceled because its host was suspended
- **THEN** its guests SHALL receive "The party "<title>" was canceled." from PartyHub with no mention of a suspension

#### Scenario: Guest of an admin-canceled party
- **WHEN** an admin cancels a party with category "Drugs or illegal activity" and a message
- **THEN** each guest SHALL receive one notification from PartyHub naming the party, the category and the message

### Requirement: Admins delete photos
An admin SHALL be able to delete any gallery photo with a category from the photo report categories and an optional internal note. Deletion SHALL remove the media record and its stored image as in the gallery deletion rules, after taking a snapshot of the party title and uploader handle for the audit log. The admin SHALL see the photo before confirming.

#### Scenario: Privacy complaint
- **WHEN** an admin deletes a photo with category "Privacy violation"
- **THEN** the photo SHALL no longer be listed or served and the uploader SHALL be notified

### Requirement: Admin actions resolve open reports on their target
When an admin suspends a user, cancels a party or deletes a photo that has open or in-review reports, those reports SHALL be resolved as action taken in the same operation, and their reporters SHALL receive the report feedback. Reports about the parties canceled because of a host suspension SHALL be resolved the same way.

#### Scenario: Reported photo deleted
- **WHEN** an admin deletes a photo that three users reported
- **THEN** the three reports SHALL be resolved as action taken and each reporter SHALL receive feedback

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

### Requirement: The suspension page reacts when the suspension ends
While the suspension page is open, it SHALL check again when the shown end time has passed and, if the account is no longer suspended, SHALL show that the account is active again with a way back to PartyHub, without the user reloading the page.

#### Scenario: Short suspension ends while the page is open
- **WHEN** a user keeps the suspension page open until their 5-minute suspension has ended
- **THEN** the page SHALL show that the account is active again and offer the way back to PartyHub

#### Scenario: Suspension was extended in the meantime
- **WHEN** the shown end time passes but an admin has extended the suspension
- **THEN** the page SHALL show the new duration and end date
