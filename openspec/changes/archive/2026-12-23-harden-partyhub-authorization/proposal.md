## Why

First login must establish ownership before a Keycloak identity inherits an existing profile. PartyHub also needs a consistent way to distinguish API access tokens for its human users from other credentials issued by the same realm.

## What Changes

- **BREAKING** Require a verified, unique ownership match before attaching a deployed profile to a new subject. Protect concurrent first logins and preserve existing subject bindings.
- **BREAKING** Require PartyHub API audience and approved human clients for bearer access. Configure browser and iOS issuance before enforcing the new checks.
- Preserve dedicated dashboard accounts, suspension appeals, demo fixtures and existing resource ownership rules. Consolidate repeated guard logic where it affects these decisions.
- Exercise role boundaries and rejected operations with real local Keycloak sessions and automated tests. Document existing realm migration, credential rotation and rollback.

## Capabilities

### New Capabilities

- `authorization-verification` covers repeatable authorization checks and deployment readiness.

### Modified Capabilities

- `user-auth-and-identity` tightens bearer acceptance and first-login identity binding.

## Impact

Quarkus JWT configuration, user resolution and persistence, affected resource guards, both realm imports, CI, and operator documentation. Existing realms need a coordinated configuration update. No live changes, user deletion or replacement of supported sign-in flows.
