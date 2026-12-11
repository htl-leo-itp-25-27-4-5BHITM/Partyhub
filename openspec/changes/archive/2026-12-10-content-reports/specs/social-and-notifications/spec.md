# Spec Delta

## ADDED Requirements

### Requirement: PartyHub sends system notifications
Besides notifications caused by another user, the system SHALL be able to send system notifications that have no user as sender and are shown as coming from "PartyHub". Every system notification SHALL carry an explicit type; the first type is "report reviewed". System notifications SHALL follow the same recipient scoping, ordering, read and delete rules as other notifications, SHALL have no follow, profile or invitation actions, and SHALL be delivered in the app only, independent of the user's push and e-mail notification settings. Existing notifications SHALL keep their current sender and behaviour.

#### Scenario: Reporter sees a system notification
- **WHEN** a reporter opens their notifications after their report was resolved
- **THEN** the list SHALL show the feedback with "PartyHub" as sender and without a link to any user profile

#### Scenario: Recipient deletes a system notification
- **WHEN** the recipient deletes a system notification
- **THEN** the system SHALL remove it without changing the report

#### Scenario: Older notifications after the change
- **WHEN** a user opens notifications that were created before system notifications existed
- **THEN** they SHALL show the same sender and actions as before
