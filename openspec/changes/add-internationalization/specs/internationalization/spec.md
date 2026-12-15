# Spec Delta

## Purpose

Makes every user-facing text of the PartyHub browser app and backend-generated messages translatable through one i18n system, driven by a single locale registry, with deterministic language detection, RTL support and safe handling of locale input.

## ADDED Requirements

### Requirement: Exactly one i18n system
The browser app SHALL use exactly one i18n system for all translated text, interpolation, pluralization and context variants. No page, script or component SHALL ship its own translation table, language switch or ad-hoc string map.

#### Scenario: A page needs a translated string
- **WHEN** any app page or script renders user-facing text
- **THEN** the text SHALL be obtained from the shared i18n system by translation key

#### Scenario: A second translation mechanism is introduced
- **WHEN** a change adds a language-specific string table or language conditional outside the shared i18n system
- **THEN** the CI quality gates SHALL fail

### Requirement: Central locale registry
A single registry file SHALL define every supported language with: BCP-47 code, endonym, flag reference (ISO 3166-1 alpha-2), writing direction (`ltr`/`rtl`), Keycloak locale code where it differs, and status (`complete` or `incomplete`). Every other language list (app switcher, detection, backend whitelist, validator, Keycloak theme, realm configuration) SHALL be derived from this registry; hand-maintained copies SHALL NOT exist. The registry SHALL contain `en`, `de`, `fr`, `es`, `it`, `pt-PT`, `nl`, `pl`, `cs`, `sk`, `hu`, `ro`, `bg`, `el`, `tr`, `uk`, `ru`, `ar`, `he`, `zh-Hans`, `ja`, `ko`, `hi`, `sv`, `da`, `nb`, `fi`, `sl` and `hr`, with `ar` and `he` as `rtl` and all others `ltr`.

#### Scenario: Language added to the registry
- **WHEN** a maintainer adds a registry entry and the matching translation files and the validator passes
- **THEN** the language SHALL become available in the app and Keycloak without changes to component or page logic

#### Scenario: Derived list drifts from the registry
- **WHEN** a generated Keycloak or realm language list no longer matches the registry
- **THEN** the CI drift check SHALL fail

#### Scenario: Keycloak uses a different code
- **WHEN** the registry entry `nb` declares Keycloak code `no`
- **THEN** every Keycloak-facing value for Norwegian SHALL use `no`, and every app-facing value SHALL use `nb`

### Requirement: Only complete languages are selectable
A language SHALL be offered in any language switcher, accepted as an explicit selection, or passed to Keycloak only when its registry status is `complete`. English SHALL always be `complete`. Registering a language alone SHALL NOT make it selectable.

#### Scenario: Incomplete language
- **WHEN** `ko` is registered with status `incomplete`
- **THEN** `ko` SHALL NOT appear in the app or Keycloak switcher and SHALL NOT be chosen by detection

### Requirement: Translation catalogs and key convention
Translations SHALL be stored as UTF-8 JSON files, one directory per locale and one file per namespace. Keys SHALL follow the documented convention `<area>.<component>.<element>` in lower camelCase segments and SHALL NOT be English sentences. The catalogs SHALL support interpolation placeholders, CLDR plural categories as defined by `Intl.PluralRules` for the locale, and context variants (e.g. short/long form, grammatical gender).

#### Scenario: Plural in Arabic
- **WHEN** a pluralized message is rendered in `ar` for counts 0, 1, 2, 5, 11 and 100
- **THEN** the system SHALL select the `zero`, `one`, `two`, `few`, `many` and `other` forms respectively

#### Scenario: Interpolated value
- **WHEN** the message `party.card.guests` with `{{count}}` is rendered with count 3
- **THEN** the output SHALL contain the formatted number 3 in the active locale

### Requirement: Lazy loading and English fallback
The app SHALL load only the catalogs of the active language plus English. A key missing in the active language SHALL fall back to English. In development builds a missing key SHALL be logged with key, namespace and locale. In production a missing key SHALL never render as an empty string.

#### Scenario: Key missing in German
- **WHEN** German is active and `settings.language.searchHint` exists only in English
- **THEN** the English text SHALL be shown and, in development, a missing-key warning SHALL be logged

#### Scenario: Unused languages are not downloaded
- **WHEN** a user browses in French
- **THEN** the browser SHALL request only French and English catalogs

### Requirement: Language detection priority
The initial app language SHALL be determined in this order, using only `complete` languages: (1) a language the user explicitly selected and saved, (2) the language stored in the signed-in account's profile, (3) the explicit choice stored locally for a guest, (4) the browser preferences `navigator.languages` in order, falling back to `navigator.language`, (5) `en`. A manual selection SHALL never be overridden by the browser language.

#### Scenario: Saved selection beats browser
- **WHEN** the stored explicit selection is `it` and the browser prefers `de`
- **THEN** the app SHALL be Italian

#### Scenario: No preference at all
- **WHEN** no selection, profile language or browser preference matches
- **THEN** the app SHALL be English

### Requirement: Browser preference matching
Each browser preference SHALL be checked in order. For each one the system SHALL first try an exact registry match, then the base language (e.g. `de-AT`→`de`, `en-GB`→`en`, `pt-BR`→`pt-PT`, `zh-CN`→`zh-Hans`, `no`/`nn`→`nb`), before moving to the next preference. If none matches, `en` SHALL be used. The browser's regional variant (e.g. `de-AT`) SHALL be kept as the default formatting region even when the translation language is the base language.

#### Scenario: Austrian German browser
- **WHEN** the browser reports `de-AT` and `de` is complete
- **THEN** the app SHALL be German and the default formatting region SHALL be `AT`

#### Scenario: French browser
- **WHEN** the browser reports `fr-FR` and `fr` is complete
- **THEN** the app SHALL be French

#### Scenario: Second preference applies
- **WHEN** the browser reports `ja-JP, fr` and `ja` is not complete but `fr` is
- **THEN** the app SHALL be French

#### Scenario: Nothing matches
- **WHEN** the browser reports only `ja-JP` and `ja` is not complete
- **THEN** the app SHALL be English

### Requirement: Flicker-free language boot
Every app page SHALL resolve the language and set `<html lang>` and `<html dir>` synchronously before the body is painted, SHALL load the initial catalogs before revealing translated content, and SHALL NOT paint text in a different language first. If catalogs cannot be loaded within a bounded time, the page SHALL reveal itself using English.

#### Scenario: Hebrew user opens a page
- **WHEN** a user with the language `he` opens any app page
- **THEN** the first painted frame SHALL already have `lang="he"` and `dir="rtl"` and SHALL NOT show English text

### Requirement: Instant language switch
Changing the language SHALL take effect on the current page without a reload: all visible and assistive texts, document title, `lang`/`dir` and all formatted values SHALL update, and already rendered dynamic content (lists, dialogs, toasts) SHALL re-render in the new language.

#### Scenario: Switch while a dialog is open
- **WHEN** a user switches from English to German in settings while another tab of the app shows the party list
- **THEN** the settings page SHALL update immediately and the other tab SHALL show German at its next render or navigation

### Requirement: Complete UI coverage
All user-facing text of the browser app SHALL come from translation keys. This includes the landing page, dashboard, header, navigation, footer, settings, profile, the app's start/login/register/logout pages, forms, buttons, dialogs, tables (headers, paging, sorting), filters, search, tooltips, toasts, validation and error messages, empty states, loading states, onboarding, and system messages. It also includes `aria-label`, `alt`, `title`, `placeholder`, `<title>`, and meta descriptions. Status values and enums SHALL be displayed through keys and never as raw enum values. User-generated content SHALL NOT be translated.

#### Scenario: Screen reader label
- **WHEN** a screen reader focuses the bottom navigation "Inbox" button in German
- **THEN** the accessible name SHALL be the German translation

#### Scenario: Party status enum
- **WHEN** a party status `CANCELLED` is shown
- **THEN** the UI SHALL show the translated label for that status, not `CANCELLED`

#### Scenario: Party title stays original
- **WHEN** a party titled "Sommerfest" is shown to an English user
- **THEN** the title SHALL be shown unchanged

### Requirement: Backend errors are translatable codes
Every API error response SHALL contain a stable machine-readable `code` (and, where needed, safe `params`) in addition to the existing `error` and English `message` fields. Bean-validation field errors SHALL expose the constraint's stable code per field. The app SHALL display errors by translating the code and SHALL fall back to a generic translated error for unknown codes. Error responses SHALL NOT echo rejected values.

#### Scenario: Validation error in Polish
- **WHEN** a Polish user submits a party without a name
- **THEN** the API SHALL return a field error with a stable code, and the app SHALL show the Polish text for that code

#### Scenario: Unknown error code
- **WHEN** the API returns a code the app does not know
- **THEN** the app SHALL show the translated generic error message

### Requirement: Notifications are rendered in the reader's language
New notifications SHALL be stored as a message key with parameters (actor display name, party title, etc.) instead of finished text, and SHALL be rendered in the reader's current language. Push notifications and server e-mails SHALL be composed in the recipient's stored language, falling back to English. Notifications stored before this change SHALL keep showing their stored text.

#### Scenario: Follower notification
- **WHEN** user A follows user B and B reads the inbox in Spanish
- **THEN** the notification SHALL read in Spanish with A's display name inserted unchanged

#### Scenario: Invitation e-mail
- **WHEN** a host invites a user whose profile language is `fr`
- **THEN** the invitation e-mail subject and body SHALL be French

### Requirement: Right-to-left layout
When the active language has direction `rtl`, the app SHALL set `dir="rtl"` on `<html>` and mirror its layout: navigation, sidebars, forms, alignment, and icons with directional meaning such as back arrows and chevrons. Layout SHALL use logical CSS properties so that LTR and RTL share one stylesheet. Numbers, phone numbers, e-mail addresses, usernames, URLs, code and user-generated mixed-direction text SHALL be bidi-isolated so they are never visually reordered.

#### Scenario: Back arrow in Arabic
- **WHEN** an Arabic user opens a settings sub-page
- **THEN** the back button SHALL be at the inline start (right) and its arrow SHALL point right

#### Scenario: Username in Hebrew sentence
- **WHEN** a Hebrew notification contains the username `@max_99`
- **THEN** the username SHALL render as `@max_99` without reordering

### Requirement: Locale values are validated
Every locale value from storage, URL, token, browser or API SHALL be validated against the registry whitelist before use. Unknown values SHALL be ignored, as if absent. Locale values SHALL never be inserted unvalidated into HTML, file paths, URLs or file names. Catalog URLs SHALL come only from registry entries. Translations SHALL be inserted as text. Where markup is needed, only the i18n system's escaping mechanisms with escaping enabled SHALL be used. The language preference SHALL contain no personal data, and no locale handling SHALL add tokens or personal data to `localStorage`, cookies or URLs.

#### Scenario: Path traversal in stored locale
- **WHEN** `localStorage` contains the locale `../../admin`
- **THEN** the app SHALL ignore it and fall back to detection without making a request derived from that value

#### Scenario: Markup in a translation
- **WHEN** a translation value contains `<img src=x onerror=alert(1)>`
- **THEN** the app SHALL render it as literal text and no script SHALL execute
