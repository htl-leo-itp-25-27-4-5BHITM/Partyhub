## 1. Consolidate dark theme

- [x] 1.1 Merge root tokens and winning body declarations.
- [x] 1.2 Tokenize page, opaque card, translucent info, and input backgrounds/borders.

## 2. Verify preservation

- [x] 2.1 Compare computed styles and screenshots before/after at desktop and mobile widths using representative login markup.
- [x] 2.2 Review the diff and validate OpenSpec artifacts.

## Verification evidence

- Headless Chromium: 16 before/after cases, desktop (1280px) and mobile (390px), login/register/update-password/base-page representative markup, with and without `login-pf`. Every computed standard CSS property (including pseudo-elements) and PNG screenshot matched exactly. Fonts and logo were embedded from repository assets.
- This comparison used isolated representative markup, not a running Keycloak instance. A live authentication-flow pass has not been run.
- `openspec validate merge-login-theme-tokens`: passed.
- `git diff --check`: passed.
