# Continuation: login theme follows the app appearance (issue #238)

Last update: 2026-12-01

## Goal

GitHub issue **#238 "Login-keycloak Theme in Systemdefaults"**, sub-issue of user story **#196** ("Als Partytiger möchte ich in Einstellungen meine App anpassen können"). Translated:

> When I log in, the theme should match the system theme, on **all** login windows. If no theme was chosen on the website yet, use the system default. If a theme was chosen on the website, use that one.

```
Login page opens
  └─ cookie partyhub_theme set?  ── yes ─▶ LIGHT / DARK / SYSTEM from the app
                                 └─ no  ─▶ SYSTEM (prefers-color-scheme, live)
```

## Status

- Both OpenSpec changes are implemented and validated. Refactor PR #248 is open; appearance support is being prepared on `viki/login-theme-appearance`. Production follows the normal PR/check/deploy pipeline.
- Verification complete locally: 49 Node tests, 80 real Keycloak page checks, 20 further real account-action screen checks, 48 profile/email-update/logout-confirmation cases, and real app settings → backend persistence → logout → login for LIGHT/DARK/SYSTEM passed. See `openspec/changes/login-theme-follows-appearance/verification.md` for setup, exact coverage and cleanup.
- Root app startup is still blocked by unrelated untracked `AttendanceService.java` compilation errors. Acceptance was completed using a temporary tracked-source copy with the current theme script, an isolated database, and a disposable Keycloak/Mailpit instance; these test resources were removed afterward. Shared Keycloak runs independently on port 8000.
- Two changes are planned, in this order. Each gets its own branch from `main` and its own PR:

| # | OpenSpec change (proposed name) | Commit type | Branch (proposal) | State |
|---|---|---|---|---|
| 1 | `merge-login-theme-tokens` | `refactor:` | `viki/login-theme-tokens` | PR #248 open |
| 2 | `login-theme-follows-appearance` | `feat:` | `viki/login-theme-appearance` | implemented, depends on 1 |

## Next Steps

1. Review the two local changes and the completed verification notes. The original issue’s local acceptance checks are complete; root backend compilation failures remain unrelated.
2. Merge #248 after checks; coordinate the Google sign-in #247 merge, then integrate combined main into the appearance PR and verify the combined button styling.
3. Merge through PRs (appearance PR closes #238), then archive both OpenSpec changes. #196 stays open if other sub-issues remain.

## Change 1: one dark token set (no visual change)

File: `keycloak/themes/partyhub/login/resources/css/styles.css` (731 lines, 27 `!important`, 34 hard-coded colour values outside the token blocks).

- There are two token blocks: the original at lines 1–13 and a second `:root` at lines **612–618** (appended in commit `6dc586d` "Unify PartyHub design"). Later rules win, so **the second block's values and the hard-coded rules at lines 619 and 629–633 are what renders today**. Merge everything into one `:root` at the top.
- **Delete unused tokens** (user decision): `--ph-primary`, `--ph-secondary`, `--ph-accent-blue`. The newer provider-button hover consumes `--ph-bg-tertiary`, so retain that token. Tokens actually used: accent-pink ×14, text-primary ×13, text-muted ×8, text-secondary ×7, border ×7, bg-secondary ×1 (line 652), shadow ×1 (line 56), accent-green ×1 (line 710).
- Merge the duplicate `body` rules (the rule starting at line 27 with font and background `#1a1040`, vs the one-line rule at 619) and the duplicate card rules (`#kc-form, #kc-register-form` at lines 48–56 vs 629–633: background `#211b38` and shadow `0 8px 24px rgba(8,5,20,.16)` win).
- Replace the hard-coded backgrounds with tokens:
  - page: lines 30/619 → `--ph-bg` (`#151128`)
  - card: lines 50/630 → `--ph-surface` (`#211b38`). Line 652 (`#kc-attempted-username`) uses `--ph-bg-secondary` with the same value: **keep only one of the two names**.
  - nested box `#kc-info-wrapper` (line 350, `rgba(255,255,255,.08)` on the card) → its **own** token `--ph-surface-nested`. Don't map it to the card colour, or dark mode changes.
  - inputs: lines 79–80, 226–227 (`rgba(11,8,24,.45)` fill, `rgba(255,255,255,.14)` border) → `--ph-input-bg`, `--ph-input-border`
  - card shadow: `--ph-shadow` takes the value that renders (line 632), not the old token value `0 12px 32px rgba(0,0,0,.24)`.
- Acceptance: pixel-identical dark appearance. No light rules in this change.

## Change 2: light appearance + the theme choice reaches Keycloak

**Mechanism (decided):**
- `theme-boot.js` (web app) writes a cookie `partyhub_theme=LIGHT|DARK|SYSTEM; path=/; Max-Age=31536000; SameSite=Lax` (+ `Secure` on https). It holds the value only: no tokens, no user id.
  - Write it inside `writeCache()` (theme-boot.js:22), which covers both `save()` (line 100) and `syncFromServer()` (line 80).
  - At boot, also write it once from an existing localStorage cache, so users who are logged out get it too.
  - **Logout does not clear it** (user decision, same as the localStorage cache; `auth-service.js:72–74` doesn't clear `partyhub_theme` either). Lifetime 1 year (user decision).
- Why a cookie: localStorage is per origin, and in dev the app (`localhost:8080`) and Keycloak (`localhost:8000`) are different origins. Cookies ignore the port, and in prod both are on `it220274.cloud.htl-leonding.ac.at` (Keycloak under `/keycloak`, the cookie has `path=/`). A URL parameter on the auth request was rejected: it is lost after a failed login POST or a click on "Register".
- New `keycloak/themes/partyhub/login/resources/js/theme.js`, registered in `theme.properties` as `scripts=js/theme.js`. Verified: the base `template.ftl` puts it into `<head>` as a synchronous `<script>` on **every** login-theme page (error, info and page expired too), so it runs before the first paint. No realm sets `browserSecurityHeaders`, and the default CSP has no `script-src`, so nothing blocks it. It reads the cookie, falls back to SYSTEM, sets `<html data-theme="light|dark">` + `color-scheme`, and follows OS changes live while SYSTEM is active.
- CSS fallback without JS: `@media (prefers-color-scheme: light)` applies the light tokens when no `data-theme` is set.

**Light tokens:** the same values as `design-system.css:346–372` (`:root[data-theme="light"]`), so there is no colour jump between app and login. All of them are already used there, so they fit the palette rule.

| token (after change 1) | dark | light |
|---|---|---|
| `--ph-bg` | `#151128` | `#f6f4fb` |
| `--ph-surface` (card) | `#211b38` | `#ffffff` |
| `--ph-surface-nested` (`#kc-info-wrapper`) | `rgba(255,255,255,.08)` | `#f6f4fb` (nested in a card = `--bg-primary`, see theme-light.css rules) |
| `--ph-input-bg` | `rgba(11,8,24,.45)` | `#f6f4fb` |
| `--ph-input-border` | `rgba(255,255,255,.14)` | `rgba(26,16,64,.14)` |
| `--ph-text-primary` | `#ffffff` | `#1a1040` |
| `--ph-text-secondary` | `#c6bfd7` | `#4a4166` |
| `--ph-text-muted` | `rgba(255,255,255,.58)` | `#6b6385` |
| `--ph-border` | `rgba(216,204,245,.14)` | `rgba(26,16,64,.14)` |
| `--ph-accent-pink` | `#ff2e63` | `#e72561` (also the primary button fill: **user decision, like the app**) |
| `--ph-accent-green` | `#56f27c` | `#56f27c` (fill only, never text on light, see below) |
| `--ph-shadow` | `0 8px 24px rgba(8,5,20,.16)` | `0 8px 24px rgba(26,16,64,.08)` |

**Light overrides still needed beyond the tokens (light mode only):**
- Alerts (lines 135–143, 312–336, 587–589): pale text `#ffd2dc` (141), `#ffd2e1` (314), `#b8fcc9` (325), `#cfeeff` (336), `#fff0c2` (589) is unreadable on white → text `#1a1040`; the tinted fill/border stays.
- Pink links `#ff8baa` / `#ff6b8a` (lines 365, 377, 597) → `#e72561`.
- `.ph-rule-ok` (line 710, password rules) uses green as text = 1.5:1 on white → `li` text navy, plus a **separate** `.ph-rule-ok::before { color: … }` rule for the green ✓ (`::before` inherits the `li` colour otherwise).
- Pink focus glow and button shadow (lines 75, 91, 247, 277): fine in both modes, keep.
- `color: white` at line 263 is a named colour (not in the count of 34): check it on light.
- A light override of a property set with `!important` needs `!important` as well.
- Logo `logo-transparent.png` works on light, no change.

**Spec deltas (both in `openspec/specs/user-settings/spec.md`):**
1. MODIFIED "Users choose light, dark or system appearance": the Keycloak login pages follow the stored choice; with no choice they follow the OS.
2. MODIFIED "Browser caches preferences per account…" (spec.md:61–62): a second store, the cookie, is sent with every request to the host. Value only, 1 year, not cleared on logout.

## Verification

Every **login-theme** page (user decision: all of them): `login.ftl`, `register.ftl`, `login-update-password.ftl`, re-authentication (`login.ftl` with a known user), `login-reset-password`, `login-verify-email`, `login-update-profile`, `update-email`, `logout-confirm` (shown without `id_token_hint`), `error`, `info`, `login-page-expired`.
× light/dark × cookie LIGHT/DARK/SYSTEM/absent, plus an OS switch while on SYSTEM. Run a contrast check like the earlier Playwright audit (scratchpad, Playwright 1.63). Locally `start-dev` (docker-compose.yaml:44) already disables theme caching, and the theme folder is mounted read-only, so a reload shows CSS changes.

**Out of scope (say so in the proposal):** e-mail templates (`keycloak/themes/partyhub/email`, already light, hard-coded) and the Keycloak account console (there is no partyhub account theme).

## Decisions (don't re-ask)

- The duplicate `:root` merge is its own change and PR **before** the light mode.
- Unused tokens are deleted in change 1. Keep `--ph-bg-tertiary`: newer Google sign-in CSS now consumes it for the provider-button hover.
- Cookie: 1 year, not cleared on logout. It carries the theme of the last account on this browser, so on a shared device the next person's login screen shows that theme. Accepted, same as the app's first-paint cache in the user-settings spec.
- Light primary button and pink text = `#e72561`, like the app.
- All login-theme pages are in scope and get tested.
- Spec deltas go into `user-settings`, not a new capability.
- Only the predefined palette (see `add-settings-page-continuation.md`, "Light Mode"): never invent darker shades; keep the palette colour as fill/border and switch text to `#1a1040` or `#fff`.
- Open from the settings work, **not decided, don't change without asking**: pink text links `#e72561` are 3.6–4.3:1 on light backgrounds, just under WCAG AA 4.5:1. The login page inherits this.

## Where Things Are

- Login theme: `keycloak/themes/partyhub/login/` (`theme.properties`: `parent=base`, `styles=css/styles.css`; custom `login.ftl`, `register.ftl`, `login-update-password.ftl`; `resources/js/password-rules.js` is only loaded by `login-update-password.ftl`).
- App appearance: `src/main/resources/META-INF/resources/theme-boot.js` (localStorage key `partyhub_theme`, `/api/me/settings`), `design-system.css` light tokens, `theme-light.css`.
- Spec: `openspec/specs/user-settings/spec.md`.
- Deployment: `Dockerfile.keycloak` (Keycloak 26.5.0) copies the theme into the image. `push.yaml` builds `partyhub-keycloak` and `deploy.yml` rolls it out on merge to `main`, so **theme changes reach prod automatically**. Only realm JSON changes need the Admin Console.
- **AGENTS.md is out of date** for the theme (it mentions `login.css`, `footer.ftl`, Montserrat and `import=common/keycloak`, none of which exist anymore). Trust `.claude/rules/rules.md` and the files themselves.

## Guardrails

- Rules in `.claude/rules/rules.md`. Theme CSS only in `styles.css`, reuse `--ph-*` tokens, no hard-coded colours.
- A push to `main` deploys to production; work on a branch and merge through a PR. Conventional Commits. Commit only when asked.
- Ask before `./deploy-local.sh`. `./sync-import.sh` only with `--local-only`.
- CI: the browser test "Historical unsafe links are suppressed by the browser" failed once on a docs-only PR (#239) and passed on re-run, so it's flaky.
