# Spec Delta

## ADDED Requirements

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
