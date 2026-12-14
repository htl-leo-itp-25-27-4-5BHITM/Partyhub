# Tasks

## 1. Backend

- [x] 1.1 Add session and authenticator calls to `KeycloakAccountService`; verify against the local Keycloak
- [x] 1.2 Add the endpoints under `/api/admin/account`; verify role checks, own-account checks, current session, last device, recent sign-in and an unavailable Keycloak with tests

## 2. Browser

- [x] 2.1 Hand Keycloak's action result to admin pages in `auth-service.js`; verify with a Node test
- [x] 2.2 Add the Settings tab with sessions, authenticator devices and password; verify on desktop and phone width

## 3. Tests and documentation

- [x] 3.1 Add `scripts/browser/admin-devices.cjs` with two authenticators on one throwaway account; verify it passes and deletes the account
- [x] 3.2 Update `docs/admin-dashboard.md`, the API contract matrix and `api/admin.http`; verify the HTTP file passes
- [x] 3.3 Run `./mvnw clean test`, the Node tests, `i18n:check`, the dashboard browser test and `openspec validate admin-account-devices --strict`; verify all pass
