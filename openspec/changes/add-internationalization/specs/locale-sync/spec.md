# Spec Delta

## Purpose

Persists the language and regional preferences for guests and accounts and keeps app, backend and Keycloak consistent with one source of truth and documented write directions.

## ADDED Requirements

### Requirement: Guest language persistence
For visitors without a session, the app SHALL apply the detected language without storing it. The app SHALL store a language or format preference in browser storage only after the visitor explicitly selects it. The stored value SHALL contain only the preference.

#### Scenario: First visit
- **WHEN** a guest with a German browser opens the app for the first time
- **THEN** the app SHALL be German and nothing SHALL be stored

#### Scenario: Guest selects Spanish
- **WHEN** the guest explicitly selects Spanish and reloads
- **THEN** the app SHALL stay Spanish regardless of the browser language

### Requirement: Account profile is the single source of truth
For signed-in users the language and regional preferences stored in the PartyHub account (`user_settings`) SHALL be authoritative. The Keycloak user attribute `locale` SHALL be a mirror of the account language, written only by the backend. The documented write directions SHALL be the only ones: (a) the app writes the account through the settings API; (b) the backend mirrors the account language to Keycloak after each change and during post-login reconciliation when they differ; (c) Keycloak stores the page language as the attribute when a user registers; (d) the backend copies a Keycloak or guest language into the account only while the account has no stored language.

#### Scenario: Preferences follow the user to another device
- **WHEN** a user saved `fr` and signs in on a new device whose browser is English
- **THEN** the app SHALL be French after login

#### Scenario: No ping-pong
- **WHEN** the account language is `fr` and the token carries `locale=de` from a login-page selection
- **THEN** the app SHALL use `fr`, the backend SHALL set the Keycloak attribute to `fr` once, and no further writes SHALL follow

### Requirement: Language API for the own account
The backend SHALL let only the authenticated user read and update their own language and regional preferences. Every value SHALL be validated against the registry (complete languages only) and the allowed format options. Invalid input SHALL be rejected with a stable error code and SHALL leave stored values unchanged. A rejected update SHALL NOT write to Keycloak. A Keycloak mirror failure SHALL NOT roll back the account value and SHALL be retried at the next reconciliation.

#### Scenario: Unsupported locale
- **WHEN** a user submits the locale `xx` or an incomplete language
- **THEN** the API SHALL respond 400 with a stable code and keep the previous value

#### Scenario: Keycloak unavailable during save
- **WHEN** a user saves `it` while the Keycloak admin API is down
- **THEN** the account SHALL store `it` and the next login reconciliation SHALL mirror it

### Requirement: App hands the language to Keycloak
Every login, re-authentication and registration redirect started by the app SHALL include the active app language as `ui_locales`, using the Keycloak code from the registry. The redirect URI, `state`, `nonce` and PKCE parameters SHALL remain unchanged.

#### Scenario: Login redirect in Portuguese
- **WHEN** a guest using `pt-PT` clicks "Sign in"
- **THEN** the authorization request SHALL contain `ui_locales=pt` and the unchanged OIDC and PKCE parameters

### Requirement: Post-login reconciliation
After every successful login the app SHALL ask the backend to reconcile the language. The backend SHALL resolve the account language in this order: stored account language; otherwise the token's `locale` claim when it is a complete language; otherwise the guest's explicit local choice sent by the app; otherwise none. The app SHALL then apply the account language when one exists, or else keep the detected language. A guest choice SHALL be copied into the account only when the account has no language yet.

#### Scenario: A – German browser end to end
- **WHEN** a user with a German browser and no stored language opens the app, signs in and returns
- **THEN** the login page SHALL be German and the app SHALL be German after login

#### Scenario: B – Language chosen on the login page
- **WHEN** a user with an English browser and no stored language selects Deutsch on the login page and signs in
- **THEN** the remaining Keycloak pages of that flow SHALL be German, the Keycloak attribute SHALL stay unchanged, the app SHALL keep its detected language after login and the account SHALL store no language

#### Scenario: B2 – Language chosen on the registration page
- **WHEN** a visitor with an English browser and no guest choice opens registration, selects Deutsch on the page and registers
- **THEN** Keycloak SHALL store `de` as the new user's attribute, the account SHALL store `de` and the app SHALL be German after the first login

#### Scenario: B' – Login-page choice with stored language
- **WHEN** a user whose account stores `it` selects Deutsch on the login page and signs in
- **THEN** the app SHALL be Italian after login and the Keycloak attribute SHALL remain `it`

#### Scenario: C – Stored French, English browser
- **WHEN** a user whose account stores `fr` signs in again from an English browser
- **THEN** Keycloak SHALL show French as soon as the user is identified (or immediately if the app already passes `fr`) and the app SHALL be French after login

#### Scenario: D – Change in app reaches the next device
- **WHEN** a user changes the language in the app from German to French and later signs in on another device
- **THEN** the Keycloak pages SHALL be French once the user is identified and the app SHALL be French after login

#### Scenario: Guest choice adopted
- **WHEN** a guest explicitly chose `es` and then signs in to an account without a stored language
- **THEN** the account SHALL store `es`

#### Scenario: Guest choice ignored
- **WHEN** a guest explicitly chose `es` and then signs in to an account that stores `de`
- **THEN** the app SHALL switch to German and the account SHALL keep `de`

### Requirement: Logout and account switch
After logout the app SHALL keep the last applied language only as a per-account cache to avoid flicker and SHALL NOT turn it into a guest choice. When another account signs in, that account's stored language SHALL apply.

#### Scenario: Two accounts on one browser
- **WHEN** account A (`de`) logs out and account B (`fr`) logs in on the same browser
- **THEN** the app SHALL be French for B once B's preferences are loaded
