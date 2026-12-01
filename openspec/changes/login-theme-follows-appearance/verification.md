# Verification (2026-12-01)

- `node --test scripts/tests/*.test.cjs`: 49 tests passed, including 18 appearance regressions. Covers missing/invalid/malformed/blocked cookies, LIGHT/DARK/SYSTEM, live OS changes, cache migration, server refresh, cross-tab updates, secure cookie attributes, successful saves, and HTTP/network rollback.
- `npm run test:login-theme` in `scripts/browser` (requires installed Playwright and local Keycloak on port 8000): 80 real page checks across login, register, forgot password, and inherited error pages, desktop/mobile, LIGHT/DARK/SYSTEM/absent/invalid cookies and light/dark OS. Also verifies failed-login POST, live OS changes, cross-port app-script cookie propagation, and real no-JavaScript fallback. Set CHROMIUM_PATH only when using an externally installed Chromium.
- Initial account-action styling checks used representative markup. These were subsequently supplemented by the real-flow acceptance checks below; the previously missing real account-action coverage is now complete.
- Mobile light contact sheet inspected: login, register, reset, error, and account-action fixture. No horizontal overflow; pale alert/success text now uses navy. Pink-link contrast limitation from the accepted palette remains (~4.3:1 on white).
- OpenSpec validation and JavaScript syntax checks passed. `git diff --check` passed.
- Impeccable detector reported incumbent design-system typography/radius advisories. Existing fonts and layout were preserved as required by the continuation plan.
- Attempted `./mvnw quarkus:dev`: blocked by pre-existing untracked `src/main/java/at/htl/planning/AttendanceService.java` calling `createNotification` with one argument instead of two (lines 73, 134, 137). No unrelated files were changed. This failure remains in the root checkout, but no longer blocks acceptance: the tracked-source validation copy described below verified the real settings UI → logout → Keycloak flow. Browser propagation testing serves the actual app theme script on a routed localhost:8080 fixture and then navigates to real Keycloak at localhost:8000.

## Completed real-flow acceptance

The shared realm had no SMTP configuration, and unrelated untracked planning sources prevented root app startup. To preserve both, verification used a temporary `git archive HEAD` copy of the app with only the changed `theme-boot.js` copied in. SHA-256 confirmed that the served source copy matched the current implementation. Authentication bypass was explicitly disabled.

Isolated resources:

- App: localhost:8080, isolated PostgreSQL database `partyhub_theme_acceptance_20261201`.
- Disposable Keycloak 26.5.0: localhost:8002, current repository theme mounted read-only, file-backed throwaway database.
- Disposable Mailpit: localhost:8027, test-only messages.
- One imported disposable user with a `.invalid` address. No shared users, realm/provider settings, or services were changed for these tests.

### App preference reaches login — passed for all three choices

1. Logged in through the app's real OIDC/PKCE flow to Appearance settings.
2. Selected Light using the actual radio control; confirmed the real `/api/me/settings` response, app state, and cookie all contained LIGHT.
3. Used the settings logout button and confirmation dialog, then reopened the protected settings URL. Fresh Keycloak login remained light even with the browser OS set to dark.
4. Repeated the actual settings selection, server persistence, real logout, and fresh login for DARK with a light OS.
5. Repeated for SYSTEM, then changed browser OS appearance. Login followed the change without reload.

### Remaining real Keycloak screens — 20 checks passed

Each screen below was reached through Keycloak itself and checked at 390px and 1280px in both OS appearances while SYSTEM was selected. Assertions checked resolved theme, expected page background, and no horizontal overflow.

- **Password update:** opened Change password from the real app settings, authenticated, reached UPDATE_PASSWORD, filled matching valid passwords, verified navy success-rule text with green checkmarks in light mode, and successfully changed the disposable account's password.
- **Re-authentication:** initiated Change password again with UPDATE_PASSWORD max_auth_age=0 in the disposable realm; tested the fresh credential challenge preceding the action. This realm renders the full username/password form for that challenge.
- **Email verification:** enabled VERIFY_EMAIL only in the disposable realm and added it to the disposable user; authenticated to reach the actual Email verification screen. Followed its real Mailpit verification link and confirmed `emailVerified=true` through that realm's Admin API.
- **Information:** reused the verification link after completion to reach the real “Email address verified / Your email address has been verified already” information page.
- **Expired page:** created an active browser authentication session and requested a stale execution without a session code, reaching Keycloak's real “Page has expired” screen. A separately shortened disposable-realm timeout also exercised the genuine login-timeout warning.

These checks used the shared browser tools, with native appearance emulation and actual user controls. One background-tab animation-frame evaluation timed out; its direct computed-style retry passed. No implementation failures were found.

Light/dark login, registration, forgot-password, and generic error coverage, preference precedence, absent/invalid cookies, failed-login POST, and no-JavaScript fallback are covered by the earlier 80 real-page browser checks and the visible browser pass.

### Acceptance against #238

- No website choice → operating-system appearance: **passed**.
- Existing website choice → same appearance on login: **passed through the real app, backend, logout, and Keycloak** for LIGHT, DARK and SYSTEM.
- All authentication windows in the agreed scope → matching appearance: **passed on real login, registration, reset, update-password, re-authentication, verify-email, info, error and expired pages**.

The original issue's local acceptance gaps are closed. Production deployment is outside this verification run. The accepted existing pink-link contrast tradeoff (~4.3:1 on white) remains unchanged.

## Cleanup

The disposable app, Keycloak, Mailpit and test database are stopped/removed after verification. Shared services and other agents' work remain untouched. The implementation is committed on `viki/login-theme-appearance` for its PR. The token refactor is tracked separately in PR #248.


## Refreshed-main PR validation

The corrected continuation was first available locally after fetching current main during PR preparation. It specifies pale inputs/nested surfaces, removal of unused tokens, and three additional base-template screens. These were reconciled before merging:

- Removed unused primary/secondary/blue aliases and the duplicate card-surface alias, consolidated card rules/shadow, and named the nested surface `--ph-surface-nested`.
- Retained `--ph-bg-tertiary` while the current Google provider hover consumes it. Light input and nested-surface fills use #f6f4fb, matching the corrected plan.
- Re-ran the dark-refactor comparison against refreshed main: 16 cases, identical computed styles and PNG output.
- `node --test scripts/tests/*.test.cjs src/test/js/*.test.cjs`: 59 tests passed.
- Re-ran `login-theme.cjs` against disposable Keycloak 26.5.0 with current main's Google provider template: 80 real-page checks passed.
- Added `login-theme-actions.cjs`: 48 real profile-update, email-update and authenticated logout-confirmation checks passed at 390px/1280px, cookies LIGHT/DARK/SYSTEM/absent, OS light/dark, and live SYSTEM changes. It also checked the Google provider hover in both appearances. A local callback fixture receives the OIDC redirect for the logout-only test; profile/email forms are real Keycloak required actions and are not submitted. This does not replace the earlier full app/backend logout tests.
- Inspected the light mobile screenshots for all three additional screens; text, inputs and controls remain readable, with no horizontal overflow.

To reproduce the additional action checks, use a **disposable** local realm with the `frontend` client allowing http://localhost:8080/*, an enabled test Google provider (no external login is performed), and users `theme-profile-audit`, `theme-email-audit`, and `theme-logout-audit`, password `ThemeAudit-2026-Verify!`. The first two users require UPDATE_PROFILE and UPDATE_EMAIL respectively, with those actions enabled. The logout user has no required actions. Set `PARTYHUB_THEME_AUDIT_DISPOSABLE=1` and `KEYCLOAK_URL` to that realm's local server, then run `npm run test:login-theme-actions` from `scripts/browser`.

The initial attempt to check logout without an authenticated session immediately redirected to the callback rather than showing confirmation. The test was corrected to authenticate its disposable user first; the complete 48-case run then passed.
