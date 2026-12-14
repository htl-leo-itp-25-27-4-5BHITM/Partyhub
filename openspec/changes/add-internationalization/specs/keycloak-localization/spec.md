# Spec Delta

## Purpose

Localizes every Keycloak authentication screen and e-mail of the existing PartyHub theme with Keycloak's native internationalization, including a language switcher that keeps the authentication flow intact.

## ADDED Requirements

### Requirement: Realm internationalization from the registry
The `partyhub` realm SHALL have internationalization enabled, `defaultLocale` `en` and `supportedLocales` equal to the Keycloak codes of all `complete` registry languages. This configuration SHALL be stored in the repository's realm configuration paths (local realm import, image realm import, and the idempotent configuration script for existing realms) and SHALL be generated from the registry, not edited by hand.

#### Scenario: New complete language
- **WHEN** `fr` is switched to `complete` in the registry and the generator runs
- **THEN** `fr` SHALL appear in the supported locales of every realm configuration file and in the configuration script

#### Scenario: Existing production realm
- **WHEN** the configuration script runs against an existing realm
- **THEN** it SHALL only set the internationalization fields and SHALL NOT delete or reset users, clients or other realm settings

### Requirement: Localized login theme
The existing `partyhub` login theme SHALL provide a message bundle for every registered language, using the Keycloak locale code. All theme-specific texts SHALL come from message keys. The bundle SHALL also translate every built-in key that the used templates render and that Keycloak's own bundle for that language does not translate. No second login theme SHALL be introduced. All pages the theme renders SHALL be localized: login, registration, forgot password, password reset, e-mail verification, account verification, required actions (update password, update profile, OTP setup), logout confirmation, error and info pages, and every other template Keycloak serves.

#### Scenario: German login page
- **WHEN** a visitor opens the login page with locale `de`
- **THEN** every label, button, link, placeholder, error and the page title SHALL be German

#### Scenario: Required action in Ukrainian
- **WHEN** a Ukrainian user must update their password after login
- **THEN** the update-password page including the password rules SHALL be Ukrainian

### Requirement: Localized e-mails
The `partyhub` e-mail theme SHALL render verification, password-reset and password-changed e-mails (subject, HTML and plain text) in the recipient's Keycloak locale, falling back to English. The e-mail `lang` and `dir` SHALL match that locale.

#### Scenario: Reset mail in Spanish
- **WHEN** a user whose Keycloak locale is `es` requests a password reset
- **THEN** the subject and both bodies of the reset e-mail SHALL be Spanish

### Requirement: Native language switcher on every auth page
Every page of the login theme SHALL show a language switcher at the top inline-end corner. It SHALL list all supported locales, each with an SVG flag (decorative, hidden from assistive technology) and the endonym from the registry in that language's `lang`. It SHALL mark the current language and SHALL use only the locale URLs that Keycloak generates for the page. It SHALL be operable by keyboard (open, move, select, close with Escape) and announce the current language to screen readers. It SHALL work on all supported viewport widths and SHALL remain usable without JavaScript.

#### Scenario: Keyboard selection
- **WHEN** a keyboard user opens the switcher, moves to "Français" and presses Enter
- **THEN** the page SHALL reload in French through Keycloak's own locale URL

#### Scenario: Screen reader
- **WHEN** a screen reader focuses the switcher on a German page
- **THEN** it SHALL announce a translated label and "Deutsch" as the current language

#### Scenario: No custom redirect
- **WHEN** the switcher markup is inspected
- **THEN** every option link SHALL be the URL supplied by Keycloak for that locale

### Requirement: Switching language keeps the flow
Changing the language on an auth page SHALL re-render the same step in the new language without leaving the flow. Authentication session, execution, client, redirect URI, state, nonce, PKCE and other flow parameters SHALL be preserved. Non-sensitive values already entered (username, e-mail, first name, last name) SHALL be restored after the switch and their temporary copy SHALL be deleted immediately after restoring. Passwords, OTP codes and other secrets SHALL never be stored.

#### Scenario: Switch during registration
- **WHEN** a visitor has typed name, e-mail and password on the registration page and switches to Italian
- **THEN** the registration page SHALL be Italian, name and e-mail SHALL be refilled, the password fields SHALL be empty, and completing registration SHALL return to the app with a valid login

### Requirement: Keycloak locale priority
Keycloak SHALL choose the auth page language natively in this order: (1) a language the visitor selects on the page (`kc_locale`), (2) the known user's `locale` attribute, (3) the locale requested by the app (`ui_locales`), (4) the browser's `Accept-Language`, (5) `en`. Only supported locales SHALL be used.

#### Scenario: Known user with stored French
- **WHEN** a user with Keycloak attribute `locale=fr` is identified during login while the browser prefers English
- **THEN** the subsequent auth pages SHALL be French

#### Scenario: App hands over German
- **WHEN** an unknown visitor arrives with `ui_locales=de` and an English browser
- **THEN** the login page SHALL be German

### Requirement: RTL in the Keycloak theme
For `rtl` locales the theme SHALL set `lang` and `dir="rtl"` on `<html>`, mirror its layout with logical CSS properties, mirror directional icons and isolate usernames, e-mail addresses and codes.

#### Scenario: Arabic login
- **WHEN** the login page renders in `ar`
- **THEN** the document SHALL have `dir="rtl"`, inputs and labels SHALL align to the right, and the switcher SHALL sit at the top left
