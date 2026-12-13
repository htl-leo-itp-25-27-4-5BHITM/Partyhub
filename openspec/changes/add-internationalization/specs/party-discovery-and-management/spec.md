# Spec Delta

## ADDED Requirements

### Requirement: Party fees carry a host-selected currency
A party fee SHALL be stored together with an ISO 4217 currency code chosen by the host. The browser create and edit flows SHALL offer a currency selector next to the fee. Currency names SHALL be shown in the viewer's language, and common currencies SHALL be listed first. A new party SHALL preselect `EUR`. Editing SHALL preselect the stored currency. Party drafts SHALL keep the selected currency. The backend SHALL accept only active ISO 4217 codes and SHALL reject a fee with more fraction digits than the currency allows (e.g. any fraction for `JPY`), with a field-specific stable error code. A create request without a currency SHALL store `EUR`. An update request without a currency SHALL keep the stored currency. Existing parties SHALL keep their fees with currency `EUR`. Every place that shows a fee (home map cards, party list, party details, profile party cards, invitations, notifications, drafts, dashboard and admin views) SHALL format it with the party's currency, in the viewer's locale. A fee that is missing or zero SHALL count as free regardless of its currency.

#### Scenario: Host creates a party in Swiss francs
- **WHEN** a host enters a fee of 15 and selects `CHF` while creating a party
- **THEN** the party SHALL be stored with fee 15 and currency `CHF`, and a German viewer in region `AT` SHALL see the fee formatted as Swiss francs (e.g. `CHF 15,00`)

#### Scenario: Host edits the currency
- **WHEN** the host opens an existing `EUR` party for editing and changes the currency to `USD`
- **THEN** the edit form SHALL first show `EUR` selected and, after saving, the party SHALL show the fee in US dollars everywhere

#### Scenario: Draft keeps the currency
- **WHEN** a host selects `GBP` in a party draft and reopens the draft later
- **THEN** `GBP` SHALL still be selected

#### Scenario: Invalid currency
- **WHEN** a create or update request contains the currency `XYZ` or `eur1`
- **THEN** the system SHALL reject the mutation with a field-specific stable error code and preserve existing state

#### Scenario: Fraction digits exceed the currency
- **WHEN** a host submits a fee of 500.5 with currency `JPY`
- **THEN** the system SHALL reject the mutation with a field-specific stable error code

#### Scenario: Client without currency support
- **WHEN** a client that does not send a currency creates a party with a fee, or updates a `CHF` party
- **THEN** the created party SHALL use `EUR` and the updated party SHALL keep `CHF`

#### Scenario: Existing parties after the migration
- **WHEN** the currency migration runs on a database with parties that have fees
- **THEN** every existing party SHALL have currency `EUR` and an unchanged fee

#### Scenario: Free filter with foreign currency
- **WHEN** the free filter is active and a party has fee 0 in `USD`
- **THEN** the party SHALL be treated as free
