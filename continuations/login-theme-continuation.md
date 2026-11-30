# Continuation: login theme follows the app appearance (issue #238)

Last update: 2026-11-30

## Goal

GitHub issue **#238 "Login-keycloak Theme in Systemdefaults"**, sub-issue of user story **#196** ("Als Partytiger möchte ich in Einstellungen meine App anpassen können"). Translated:

> When I log in, the theme should match the system theme, on **all** login windows. If no theme was chosen on the website yet, use the system default. If a theme was chosen on the website, use that one.

```
Login page opens
  └─ cookie partyhub_theme set?  ── yes ─▶ LIGHT / DARK / SYSTEM from the app
                                 └─ no  ─▶ SYSTEM (prefers-color-scheme, live)
```

## Status

- Explored only (session "login-theme", 2026-11-30). **No OpenSpec change created yet, no code written.**
- Two changes are planned, in this order. Each gets its own branch from `main` and its own PR:

| # | OpenSpec change (proposed name) | Commit type | Branch (proposal) | State |
|---|---|---|---|---|
| 1 | `merge-login-theme-tokens` | `refactor:` | `viki/login-theme-tokens` | not started |
| 2 | `login-theme-follows-appearance` | `feat:` | `viki/login-theme-appearance` | not started, depends on 1 |

## Next Steps

1. `/opsx:propose merge-login-theme-tokens`: change 1 (scope below). Implement, check visually that dark mode looks **identical** before and after, open a PR, merge.
2. `/opsx:propose login-theme-follows-appearance`: change 2 (scope below). It needs a spec delta for `openspec/specs/user-settings/spec.md`, extending "Users choose light, dark or system appearance" to the Keycloak login pages.
3. Implement change 2, do the visual pass (every login page × light and dark × with and without cookie), open a PR, merge, archive both changes.
4. Close #238 via the PR (`Closes #238`). #196 stays open if other sub-issues are added.

## Change 1: merge the duplicate `:root` (no visual change)

File: `keycloak/themes/partyhub/login/resources/css/styles.css` (731 lines).

- Two token blocks exist: the original at lines 1–13, and a second `:root` at lines **611–617** (appended in commit `6dc586d` "Unify PartyHub design"). The second one overrides `--ph-primary #151128`, `--ph-bg-secondary #211b38`, `--ph-bg-tertiary #2a2344`, `--ph-text-secondary #c6bfd7` and `--ph-border rgba(216,204,245,.14)`. **The second block's values are what you see today**, so they win in the merged block.
- Also merge the duplicate `body { background … }` (line 30 vs line 619) and the `font-family` override into one rule.
- Replace the hard-coded background colours with tokens (add new tokens where needed):
  - page/card: lines 30, 50, 350, 619, 630 (`#1a1040`, `#151128`, `#211b38`, `rgba(255,255,255,.08)`) → `--ph-bg`, `--ph-surface`
  - inputs: lines 79–80, 226–227 (`rgba(11,8,24,.45)` fill, white .14 border) → `--ph-input-bg`, `--ph-input-border`
- Acceptance: pixel-identical dark appearance. No light rules in this change.

## Change 2: light appearance + theme choice reaches Keycloak

**Mechanism (decided in exploration):**
- `theme-boot.js` (web app, on `main`) also writes a cookie `partyhub_theme=LIGHT|DARK|SYSTEM; path=/; SameSite=Lax`, next to the existing localStorage cache. Value only, no tokens, no user id (spec: the cache holds no tokens or profile data).
- Why a cookie: localStorage is per origin, and in dev the app (`localhost:8080`) and Keycloak (`localhost:8000`) are different origins. In prod both are on `it220274.cloud.htl-leonding.ac.at` (Keycloak under `/keycloak`). Cookies ignore the port, so the cookie works in both. A URL parameter on the auth request was rejected: it is lost after a failed login POST or a click on "Register".
- New `keycloak/themes/partyhub/login/resources/js/theme.js`, registered in `theme.properties` as `scripts=js/theme.js`, so it also runs on the **base-template** pages (reset password, error, info, verify email, page expired), not only on the 3 custom `.ftl`. It reads the cookie, falls back to SYSTEM, sets `<html data-theme="light|dark">` + `color-scheme`, and follows OS changes live while SYSTEM is active.
- CSS fallback without JS: `@media (prefers-color-scheme: light)` applies the light tokens when no `data-theme` is set.

**Light tokens:** reuse the values of `design-system.css` `:root[data-theme="light"]`, so there is no colour jump between app and login.

| token | dark (after change 1) | light |
|---|---|---|
| `--ph-bg` | `#151128` | `#f6f4fb` |
| `--ph-surface` (card) | `#211b38` | `#ffffff` |
| `--ph-bg-tertiary` | `#2a2344` | `#ece8f6` |
| `--ph-text-primary` | `#ffffff` | `#1a1040` |
| `--ph-text-secondary` | `#c6bfd7` | `#4a4166` |
| `--ph-text-muted` | `rgba(255,255,255,.58)` | `#6b6385` |
| `--ph-border` | `rgba(216,204,245,.14)` | `rgba(26,16,64,.14)` |
| `--ph-accent-pink` | `#ff2e63` | `#e72561` |
| `--ph-shadow` | … | `0 8px 24px rgba(26,16,64,.08)` |

**Light overrides still needed beyond the tokens (light mode only):**
- Alerts (lines 135–143, 312–336, 587–589): pale text `#ffd2dc`, `#b8fcc9`, `#cfeeff`, `#fff0c2` is unreadable on white → text `#1a1040`; the tinted fill/border stays.
- Pink links `#ff8baa` / `#ff6b8a` (lines 365, 377, 597) → `#e72561`.
- `.ph-rule-ok` (password rules) uses green `#56f27c` as text = 1.5:1 on white → text navy, keep the green ✓ only.
- Pink focus glow/button shadow (lines 75, 91, 247, 277): fine in both modes, keep.
- 27 `!important` in the file: a light override of such a property needs `!important` as well.
- Logo `logo-transparent.png` works on light, no change.

**Verification:** visual pass of every login page (login, register, update password, re-authentication, forgot password, verify e-mail, error/page expired, info) × light/dark × cookie LIGHT/DARK/SYSTEM/absent, plus OS switch while on SYSTEM. Contrast check like the earlier Playwright audit (scratchpad, Playwright 1.63). Local CSS changes show after a page reload (theme folder is mounted read-only in `docker-compose.yaml`; disable Keycloak theme caching if reloads don't show changes).

## Decisions (don't re-ask)

- The duplicate `:root` merge is its own change and PR **before** the light mode (user decision).
- The cookie carries the theme of the last account on this browser. On a shared device, the next person's login screen shows that theme. Accepted, same as the app's first-paint cache in the user-settings spec.
- Only the predefined palette (see `add-settings-page-continuation.md`, "Light Mode"): never invent darker shades; keep the palette colour as fill/border and switch text to `#1a1040` or `#fff`.
- Open from the settings work, **not decided, don't change without asking**: pink text links `#e72561` are ~4.3:1 on white, just under WCAG AA. The login page inherits this.

## Where Things Are

- Login theme: `keycloak/themes/partyhub/login/` (`theme.properties`: `parent=base`, `styles=css/styles.css`; custom `login.ftl`, `register.ftl`, `login-update-password.ftl`; `resources/js/password-rules.js` is only loaded by `login-update-password.ftl`).
- App appearance: `src/main/resources/META-INF/resources/theme-boot.js` (localStorage key `partyhub_theme`, `/api/me/settings`), `design-system.css` light tokens, `theme-light.css`.
- Spec: `openspec/specs/user-settings/spec.md` (requirements "Users choose light, dark or system appearance" and the browser cache requirement).
- Deployment: `Dockerfile.keycloak` copies the theme into the image. `push.yaml` builds `partyhub-keycloak` and `deploy.yml` rolls it out on merge to `main`, so **theme changes reach prod automatically**. Only realm JSON changes need the Admin Console.

## Guardrails

- Rules in `.claude/rules/rules.md`. Theme CSS only in `styles.css`, reuse `--ph-*` tokens, no hard-coded colours.
- A push to `main` deploys to production; work on a branch and merge through a PR. Conventional Commits. Commit only when asked.
- Ask before `./deploy-local.sh`. `./sync-import.sh` only with `--local-only`.
