# Spec Delta

## MODIFIED Requirements

### Requirement: Settings area is reached from the own profile
The browser SHALL offer a settings area made of an overview page with one entry per section (Appearance, Language, Edit profile, E-mail, Password, Notifications, Privacy, Blocked accounts, Share profile, Dashboard, Logout) and one sub-page per section. Every sub-page SHALL have a back control that returns to the overview, and the overview SHALL have a back control that returns to the own profile. The own profile SHALL show a gear icon at the top inline-end corner that opens the overview; another user's profile SHALL NOT show it. The settings pages SHALL be reachable only with a valid login, except the Language sub-page. Visitors without a login SHALL reach that sub-page from the app's login and register pages, and its back control SHALL return them to the page they came from. The app's start page SHALL NOT show a language link; guests get the detected language there.

#### Scenario: User opens settings from their profile
- **WHEN** a logged-in user opens their own profile and presses the gear icon
- **THEN** the browser SHALL show the settings overview

#### Scenario: User views another profile
- **WHEN** a logged-in user opens another user's profile
- **THEN** the profile SHALL NOT show the gear icon

#### Scenario: Logged-out visitor opens a settings URL
- **WHEN** a visitor without a valid login opens any settings page other than Language directly
- **THEN** the browser SHALL send them to login and return them to that settings page after a successful login

#### Scenario: Guest opens Language
- **WHEN** a visitor without a login follows the language link on the app's login page
- **THEN** the browser SHALL show the Language sub-page without asking for login, and its back control SHALL return to the login page

#### Scenario: User navigates back from a sub-page
- **WHEN** a logged-in user presses the back control on a settings sub-page
- **THEN** the browser SHALL show the settings overview

### Requirement: Account preferences are stored on the account
PartyHub SHALL store each account preference server-side for the authenticated user: theme, language, formatting region, date format, time format, number format, first day of week, notification preferences and account privacy. A stored value SHALL stay unchanged until that user changes it; logout, login, reload, a new deployment or another browser SHALL NOT reset it. A default SHALL apply only while the user has never changed that preference. For language and regional formats the default is "not set", which means detection and Automatic apply. Only the authenticated user SHALL read or change their own preferences.

#### Scenario: Preference survives logout and another browser
- **WHEN** a user selects the light theme and the language Italiano, logs out and logs in again in a different browser
- **THEN** the app SHALL show the light theme in Italian and the settings pages SHALL show "Light" and "Italiano" as selected

#### Scenario: User has never changed a preference
- **WHEN** a user who never changed their theme or language opens the app
- **THEN** the system SHALL use the default "System" theme and the detected language with Automatic formats

#### Scenario: User targets another user's preferences
- **WHEN** an authenticated user attempts to read or change another user's preferences
- **THEN** the system SHALL reject the request without disclosing or changing them

#### Scenario: Preference update is invalid
- **WHEN** a user submits an unsupported preference value
- **THEN** the system SHALL reject the update and keep the previously stored value

### Requirement: Browser caches preferences per account but trusts the server
The browser SHALL cache the theme, language and regional format preferences of the last logged-in account so the first paint already uses them, and SHALL replace the cached values with the server values once the account's preferences are loaded. Cached values SHALL be kept per account; when a different account logs in, the browser SHALL apply that account's server values and SHALL NOT show the previous account's preferences after they are loaded. The cache SHALL NOT contain tokens or profile data.

#### Scenario: Server value differs from the cache
- **WHEN** the cached theme is dark and the cached language is English, but the account stores light and German
- **THEN** the browser SHALL switch to light and German as soon as the stored preferences are loaded and update the cache

#### Scenario: Two accounts with different themes use the same browser
- **WHEN** account A with the dark theme logs out and account B with the light theme logs in on the same browser
- **THEN** the app SHALL show the light theme for B once B's preferences are loaded
- **AND** when A logs in again the app SHALL show the dark theme

#### Scenario: Preference reaches login on the same hostname
- **WHEN** an app page applies its cached or server appearance or successfully saves a new choice
- **THEN** it SHALL share only LIGHT, DARK, or SYSTEM in a host-only partyhub_theme cookie with Path=/ and SameSite=Lax
- **AND** a failed appearance save SHALL restore the previous appearance and cookie

## ADDED Requirements

### Requirement: Language settings category
The settings overview SHALL contain a "Language" entry in the App section, showing the current language's endonym as its hint. Its sub-page SHALL offer the application language as a single dropdown, styled like the language dropdown of the PartyHub login theme: a toggle showing the current language's flag and endonym, opening a list with "Automatic" (naming the detected language) and every complete registry language. Each option SHALL show a decorative SVG flag hidden from assistive technology and the always-visible endonym marked with that language's `lang`. The current option SHALL be visibly highlighted and exposed as current to assistive technology. The sub-page SHALL offer no other controls; regional formats follow the language and the detected region automatically. It SHALL be fully keyboard operable (Enter/Space opens, arrow keys move, Escape closes and returns focus to the toggle), announce the selection to screen readers and work on all supported widths. Selecting an option SHALL apply immediately without a reload and SHALL be saved: to the account when signed in, to browser storage for guests. A failed account save SHALL roll back the selection and show a translated error.

#### Scenario: Keyboard user selects Svenska
- **WHEN** a keyboard user opens the language dropdown, moves to "Svenska" with the arrow keys and selects it
- **THEN** the page SHALL switch to Swedish immediately, "Svenska" SHALL be announced as selected, and the choice SHALL be saved

#### Scenario: Save fails
- **WHEN** saving the language to the account fails
- **THEN** the previous language SHALL be restored and a translated error toast SHALL be shown

#### Scenario: Only complete languages listed
- **WHEN** the registry marks `hi` as incomplete
- **THEN** the list SHALL NOT contain हिन्दी
