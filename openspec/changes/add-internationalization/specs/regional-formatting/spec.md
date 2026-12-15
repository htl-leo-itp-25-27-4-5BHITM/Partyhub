# Spec Delta

## Purpose

Formats dates, times, numbers, currencies, relative times and lists consistently through native Intl APIs, with defaults from the active locale and region and explicit user overrides.

## ADDED Requirements

### Requirement: Central Intl-based formatting
All dates, times, numbers, percentages, currency amounts, relative times and lists shown by the app SHALL be produced by the shared formatting utilities, which SHALL use only native `Intl` APIs (`DateTimeFormat`, `NumberFormat`, `RelativeTimeFormat`, `PluralRules`, `ListFormat`). Formatter instances SHALL be cached per locale and options. Pages and scripts SHALL NOT call `toLocaleString`, `toLocaleDateString`, `toLocaleTimeString` or construct `Intl` formatters directly. Hard-coded locales such as `de-AT`, `de-DE`, `en-GB` or `en-US` SHALL NOT appear in formatting code.

#### Scenario: Party date in the list
- **WHEN** a party starting 2027-03-05 20:00 is shown to a user with language `en` and region `US`
- **THEN** the date SHALL be formatted with US conventions (e.g. `3/5/2027`, `8:00 PM`)

#### Scenario: Same party for an Austrian user
- **WHEN** the same party is shown to a user with language `de` and region `AT`
- **THEN** it SHALL be formatted as `05.03.2027` and `20:00`

### Requirement: Regional preferences with locale defaults
The stored preferences SHALL be: formatting region, date format (Automatic, `DD.MM.YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD` ISO), time format (Automatic, 12-hour, 24-hour), number format (Automatic by region or an explicit region's decimal and grouping separators) and first day of week (Automatic, Monday, Saturday, Sunday). Every preference SHALL default to Automatic, derived from the active language and the detected region. The Language & Region page SHALL NOT offer controls for them (only the language dropdown); an explicit value stored through the API SHALL still override the derived default without changing the language.

#### Scenario: 24-hour override in English
- **WHEN** a user with language `en`, region `US` has the 24-hour time format stored
- **THEN** times SHALL be shown as `20:00` while the texts remain English

#### Scenario: ISO date override
- **WHEN** a German user has `YYYY-MM-DD` stored
- **THEN** numeric dates SHALL be shown as `2027-03-05`, while dates with spelled-out month names stay German

#### Scenario: Automatic follows language change
- **WHEN** a user with all format preferences on Automatic switches from `en` to `fr`
- **THEN** formatting SHALL follow French conventions immediately

### Requirement: Currency comes from the data
A currency amount SHALL be formatted with the currency code supplied by the data. The active locale SHALL determine only symbol placement, separators and digits, never the currency.

#### Scenario: CHF fee for a German user
- **WHEN** a party fee of 15 with currency `CHF` is shown to a user with language `de` and region `AT`
- **THEN** the amount SHALL be shown in Swiss francs with Austrian separators (e.g. `CHF 15,00`)

#### Scenario: EUR fee for a US user
- **WHEN** a party fee of 5 with currency `EUR` is shown to a user with region `US`
- **THEN** the amount SHALL be shown as euros (e.g. `€5.00`), not dollars

### Requirement: Relative times and lists are localized
Relative times ("in 2 hours", "yesterday") and enumerations ("Anna, Ben and Cem") SHALL be produced with the locale's relative-time and list conventions and plural rules.

#### Scenario: Relative party time in Czech
- **WHEN** a party starts in 3 days and the language is `cs`
- **THEN** the relative label SHALL use the Czech form for 3 days
