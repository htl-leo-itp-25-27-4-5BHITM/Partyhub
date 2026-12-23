## 1. Identity ownership

- [x] 1.1 Share required and optional subject resolution and enforce unique verified ownership with isolated fixture behavior.
- [x] 1.2 Make binding atomic and cover ambiguous, unverified, previously linked, deleted and concurrent identities, including duplicate effects.

## 2. Token and object authorization

- [x] 2.1 Configure API audience issuance for browser and iOS in both imports while preserving demo users, admin separation and the test client removal.
- [x] 2.2 Enforce the human access token contract across required, optional and admin routes. Cover rejected tokens and preserve the dev/test boundary.
- [x] 2.3 Consolidate repeated checks in affected paths and verify owner, host, member, recipient, admin and suspension rules including appeals and side effects.

## 3. Integration and rollout

- [x] 3.1 Add repeatable local Keycloak session checks to CI for supported clients and role separation using disposable fixtures.
- [x] 3.2 Document existing realm migration, role verification, credential rotation and rollback without changing live systems.
- [x] 3.3 Run strict OpenSpec validation, Maven, Node and local browser checks. Record any environment limitations and remaining verification.

## Verification

The clean Maven run passed 678 tests and the coverage gate. All 180 Node tests passed. Local Chromium passed three real Keycloak authorization groups and 13 application checks with the header bypass disabled. The iOS client used a PKCE callback in Chromium. A native device and the deployed realm remain outside this local verification. Follow [the rollout guide](../../../docs/authorization-rollout.md) before deployment.
