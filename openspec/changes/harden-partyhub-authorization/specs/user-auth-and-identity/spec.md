## MODIFIED Requirements

### Requirement: Backend validates Keycloak bearer tokens
The Quarkus backend SHALL validate Keycloak-issued bearer access tokens for protected endpoints using the `partyhub` realm issuer and JWKS endpoint. All bearer authentication, including optional and admin routes, SHALL require an unexpired access token with a nonblank subject, audience containing `partyhub-api` and authorized party `frontend` or `partyhub-ios`. Service identities SHALL NOT act as human users or dashboard administrators.

#### Scenario: Valid token is presented
- **WHEN** a protected endpoint receives a bearer token meeting these requirements issued by the configured `partyhub` realm and signed by a current realm key
- **THEN** Quarkus SHALL authenticate the request

#### Scenario: Invalid token is presented
- **WHEN** a protected endpoint receives a missing, expired, malformed, or wrong-issuer token
- **THEN** Quarkus SHALL reject the request

#### Scenario: Token outside the human API boundary
- **WHEN** a token lacks the API audience or subject, comes from an unrelated client, or represents a service identity
- **THEN** the backend SHALL refuse human access before user resolution or role-based operations

#### Scenario: Realm role is present
- **WHEN** a Keycloak access token contains realm roles under `realm_access.roles`
- **THEN** the backend SHALL make those roles available for role-based authorization

### Requirement: PartyHub users link to Keycloak identities
The backend SHALL link authenticated Keycloak subjects to PartyHub user records. Every successful first login SHALL end with the subject linked to exactly one PartyHub user, and the backend SHALL NOT choose among several candidate records by guessing. A token that carries the realm role `admin` SHALL NOT be linked to, matched with or provisioned as a PartyHub user.

#### Scenario: Linked user exists
- **WHEN** a valid Keycloak token has a `sub` value that matches a PartyHub user's stored Keycloak ID
- **THEN** the backend SHALL use that PartyHub user as the acting user

#### Scenario: Existing user matches token claims
- **WHEN** a valid Keycloak token has no existing Keycloak-ID link but exactly one unlinked profile matches across username, handle and email and its email matches the verified token email
- **THEN** the backend SHALL link that PartyHub user to the token subject and use it as the acting user

#### Scenario: No matching PartyHub user exists
- **WHEN** a valid Keycloak token has no existing link and no matching PartyHub user
- **THEN** the backend SHALL create a minimal PartyHub user from token claims, link it to the token subject and use it as the acting user; profile details MAY be completed afterwards

#### Scenario: Several unlinked users match token claims
- **WHEN** a valid Keycloak token has no existing link and its username or email matches more than one unlinked PartyHub user
- **THEN** the backend SHALL NOT link any of those users, SHALL create a minimal PartyHub user from token claims, link it to the token subject and use it as the acting user

#### Scenario: Seeded test users stay unlinked data
- **WHEN** PartyHub test or seed data is loaded
- **THEN** its user records carry no Keycloak ID and gain one only when a login matches exactly one of them through the unique-match rule. Explicit local dev/test fixtures MAY use a unique name match only outside NORMAL launch mode

#### Scenario: Admin token is never provisioned
- **WHEN** a valid Keycloak token that carries the realm role `admin` reaches an endpoint that needs an acting PartyHub user
- **THEN** the backend SHALL reject the request as forbidden and SHALL NOT link, match or create any PartyHub user

#### Scenario: Unproven profile ownership
- **WHEN** a deployed first login matches only a name or lacks verified email proof
- **THEN** it SHALL leave all prior profiles untouched and follow independent provisioning rules

#### Scenario: Concurrent binding
- **WHEN** competing first logins attempt to bind the same record
- **THEN** at most one subject SHALL acquire the binding and subsequent requests SHALL preserve it
- **AND** retries SHALL NOT create duplicate identities or duplicate welcome notifications
