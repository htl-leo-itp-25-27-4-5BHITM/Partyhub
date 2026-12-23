## Why

The Keycloak stylesheet defines its palette twice, making the upcoming appearance support in #238 harder to maintain. Consolidate the effective dark palette first, as agreed in the login-theme continuation.

## What Changes

- Merge root tokens, preserving the later declarations that currently win.
- Consolidate body font and background declarations.
- Tokenize page, card, translucent info surface, and input backgrounds and borders without changing rendering.
- Keep light appearance and cookie synchronization for a separate change.

## Capabilities

### New Capabilities
- `login-theme-tokens`: Define the theme's consolidated dark palette and preserve its existing rendered appearance.

### Modified Capabilities
None. This is an implementation-only refactor; existing behavior remains unchanged.

## Impact

Only `keycloak/themes/partyhub/login/resources/css/styles.css` changes at runtime. No API, authentication, template, or dependency changes.
