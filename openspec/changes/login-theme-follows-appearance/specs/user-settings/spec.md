## MODIFIED Requirements

### Requirement: Browser caches preferences per account but trusts the server
The browser SHALL cache the theme of the last logged-in account so the first paint already uses it, and SHALL replace the cached value with the server value once the account's preferences are loaded. Cached values SHALL be kept per account; when a different account logs in, the browser SHALL apply that account's server values and SHALL NOT show the previous account's preferences after they are loaded. The cache SHALL NOT contain tokens or profile data. The browser SHALL also share the validated appearance enum in a host-only preference cookie readable by Keycloak on the same hostname, including across ports and paths. The cookie SHALL persist for one year and SHALL NOT be cleared on logout. Failed appearance saves SHALL restore the previous cookie value.

#### Scenario: Server value differs from the cache
- **WHEN** the cached theme is dark but the account's stored theme is light
- **THEN** the browser SHALL switch to light as soon as the stored preferences are loaded and update the cache

#### Scenario: Two accounts with different themes use the same browser
- **WHEN** account A with the dark theme logs out and account B with the light theme logs in on the same browser
- **THEN** the app SHALL show the light theme for B once B's preferences are loaded
- **AND** when A logs in again the app SHALL show the dark theme

#### Scenario: Preference reaches login on the same hostname
- **WHEN** an app page applies its cached or server appearance or successfully saves a new choice
- **THEN** it SHALL share only LIGHT, DARK, or SYSTEM in a host-only partyhub_theme cookie with Path=/ and SameSite=Lax
- **AND** a failed appearance save SHALL restore the previous appearance and cookie


### Requirement: Users choose light, dark or system appearance
The appearance sub-page SHALL offer Light, Dark and System. The selection SHALL apply immediately on all open app pages without a reload. System SHALL follow the operating-system colour scheme and react live when it changes. Every app page SHALL be usable and readable in both light and dark appearance, and pages SHALL NOT first render in the wrong appearance when the cached value is known. These appearance rules SHALL extend to every Keycloak authentication screen using the preference cookie; absent, invalid, or inaccessible cookies SHALL select System. Without JavaScript, Keycloak SHALL follow the OS through CSS.

#### Scenario: User selects dark
- **WHEN** a user selects Dark on the appearance sub-page
- **THEN** the page SHALL switch to the dark appearance without a reload and the choice SHALL be stored on the account

#### Scenario: Operating system changes while System is selected
- **WHEN** the user's appearance is System and the operating system switches from light to dark
- **THEN** the open app pages SHALL switch to dark without user action

#### Scenario: App starts with a cached theme
- **WHEN** a user whose cached theme is light opens any app page
- **THEN** the first rendered frame SHALL use the light appearance

#### Scenario: Authentication screens use the app choice
- **WHEN** any Keycloak authentication screen opens with a valid LIGHT or DARK preference cookie
- **THEN** login, registration, password reset/update, re-authentication, profile update, email update/verification, logout confirmation, info, error, and expired-page screens SHALL use that appearance regardless of the operating system
- **AND** the preference SHALL survive navigation, reload, and failed login submissions

#### Scenario: Login follows system by default
- **WHEN** the cookie is SYSTEM, absent, invalid, or unavailable
- **THEN** authentication screens SHALL use the operating-system appearance and follow changes live
- **AND** without JavaScript the stylesheet SHALL follow the operating-system appearance
