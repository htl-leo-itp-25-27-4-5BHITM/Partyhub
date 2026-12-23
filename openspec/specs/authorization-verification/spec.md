# authorization-verification Specification

## Purpose
Defines how PartyHub verifies its authorization rules against real Keycloak sessions and application decisions, and how operators bring an existing realm up to the required configuration.

## Requirements

### Requirement: Authorization checks cover real sessions and application decisions
CI SHALL exercise a disposable Keycloak realm and the backend with real user tokens, plus automated permission tests independent of deployment credentials.

#### Scenario: Client and role separation
- **WHEN** the authentication checks run
- **THEN** they SHALL verify API audience issuance for supported clients, successful human access, ordinary-user refusal from dashboard operations and dashboard-user refusal from party operations
- **AND** automated tests SHALL cover service identity rejection and missing or incorrect audience

#### Scenario: Object authority and suspensions
- **WHEN** callers lack host, owner, member or recipient authority or have an active suspension
- **THEN** tests SHALL verify refusal without business mutations or notifications and successful authorized counterparts including own appeals

### Requirement: Operators can upgrade an existing realm
The release guide SHALL distinguish fresh imports from existing realms and document supported clients, role checks, credential rotation and rollback.

#### Scenario: Existing installation
- **WHEN** an operator prepares enforcement
- **THEN** the guide SHALL verify issuance and refresh before enforcement and preserve existing accounts and credentials that do not need rotation
