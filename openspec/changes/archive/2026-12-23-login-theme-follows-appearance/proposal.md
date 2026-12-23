## Why

Issue #238 requires every Keycloak authentication screen to follow the app appearance, falling back to the operating system for visitors without a preference. Today Keycloak always renders dark.

## What Changes

- Share the last app appearance via a host-only preference cookie across app and Keycloak ports/paths.
- Resolve LIGHT/DARK/SYSTEM before login rendering through the shared base template's scripts configuration.
- Add the app's light palette and readable alert, input, and password-rule styling, including a no-JavaScript system fallback.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `user-settings`: Extend appearance selection and browser theme caching to all Keycloak authentication screens.

## Impact

App `theme-boot.js`, Keycloak theme JavaScript, CSS, and theme properties. Depends on `merge-login-theme-tokens` (PR #248). No authentication or backend API changes. Production synchronization requires app and Keycloak to share a hostname, as configured today.

Email templates and the Keycloak account console are outside this change.
