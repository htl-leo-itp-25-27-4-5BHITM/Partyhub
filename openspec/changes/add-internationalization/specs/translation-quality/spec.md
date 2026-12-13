# Spec Delta

## Purpose

Guarantees that only complete, consistent and natural translations reach users, through an automated validator, lint rules against hard-coded text and physical CSS, a glossary and a fixed tone of address per language.

## ADDED Requirements

### Requirement: Blocking translation validator
A command-line validator SHALL run as a blocking CI step and SHALL fail when any of these holds for app catalogs:
- a file is not valid JSON;
- a key that exists in English is missing;
- a key that does not exist in English is present;
- a value's type or nesting differs from English;
- a value is empty or whitespace;
- the set of interpolation placeholders differs from English;
- a plural key lacks a CLDR category required by `Intl.PluralRules` for that locale;
- a value equals the English source and is not on the allowlist (brand names, abbreviations).

The same rules SHALL apply to Keycloak `.properties` bundles, measured against their `messages_en.properties`. Placeholders there are `{0}`-style.

#### Scenario: Placeholder dropped
- **WHEN** the German value for `party.card.guests` lacks `{{count}}`
- **THEN** the validator SHALL fail and name the file, key and missing placeholder

#### Scenario: Arabic plural incomplete
- **WHEN** an Arabic plural key defines only `one` and `other`
- **THEN** the validator SHALL fail and list the missing categories `zero`, `two`, `few` and `many`

#### Scenario: English copy
- **WHEN** the Swedish value of `settings.title` is identical to English and not allowlisted
- **THEN** the validator SHALL report it as untranslated

#### Scenario: Keycloak bundle missing a key
- **WHEN** `messages_fr.properties` of the login theme lacks `phRuleLength`
- **THEN** the validator SHALL fail

### Requirement: Completeness gate
A language SHALL be marked `complete` in the registry only when the validator reports zero findings for all of its app, Keycloak and server bundles and a documented review of its translations exists. The review checks meaning, glossary terms, form of address, plural forms and natural phrasing, and is recorded in the registry entry with reviewer and date. The validator SHALL fail whenever a `complete` language has any finding. Findings in `incomplete` languages SHALL be reported without failing CI.

#### Scenario: Complete language regresses
- **WHEN** a new English key is added and `de` is `complete` but lacks it
- **THEN** CI SHALL fail until the German translation is added

#### Scenario: Work-in-progress language
- **WHEN** `hi` is `incomplete` and has missing keys
- **THEN** CI SHALL pass and report the findings for `hi`

### Requirement: No placeholder translations
Translation values SHALL NOT contain `TODO`, `FIXME`, `TBD`, `XXX`, lorem ipsum, untranslated English copies or machine markers as finished translations. The validator SHALL detect these markers.

#### Scenario: TODO value
- **WHEN** a value is `TODO translate`
- **THEN** the validator SHALL fail for a complete language and report it for an incomplete one

### Requirement: Lint against hard-coded UI text
CI SHALL fail when app JavaScript passes literal user-facing strings to text sinks: `textContent`, `innerText`, template HTML, `alert`/`confirm`, toast helpers, or text attributes such as `aria-label`, `title`, `placeholder` and `alt`. It SHALL also fail when an app HTML page contains literal text nodes or literal text attributes that are not bound to translation keys. Technical strings (selectors, event names, CSS classes, URLs, keys) SHALL be exempt via documented rules, not per-line suppressions.

#### Scenario: Literal toast text
- **WHEN** a script calls the toast helper with `"Could not save"`
- **THEN** the lint step SHALL fail and point to the line

#### Scenario: Literal HTML text
- **WHEN** an HTML page contains `<h1>Settings</h1>` without a translation binding
- **THEN** the lint step SHALL fail

### Requirement: Logical CSS lint
CI SHALL fail when app or Keycloak theme stylesheets use physical directional properties or values (`margin-left/right`, `padding-left/right`, `left`/`right` offsets, `text-align: left/right`, `float: left/right`, `border-left/right`) where a logical equivalent exists. Intentional exceptions SHALL be documented inline with a reason.

#### Scenario: New margin-left
- **WHEN** a stylesheet adds `margin-left: 8px`
- **THEN** the CSS lint SHALL fail and suggest `margin-inline-start`

### Requirement: Glossary and tone of address
The repository SHALL contain a glossary of core domain terms (e.g. party, host, guest, bring-along list, follow, invitation, inbox) with the approved translation per language, and a style guide fixing the form of address per language. Translations of complete languages SHALL use the glossary terms and the fixed form of address consistently.

#### Scenario: Glossary term in German
- **WHEN** the glossary fixes one German term for the "host" role
- **THEN** every German string referring to the host role SHALL use exactly that term

#### Scenario: German form of address
- **WHEN** a German string addresses the user
- **THEN** it SHALL use the informal "du" form, never "Sie"
