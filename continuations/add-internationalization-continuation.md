# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-13

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Check out branch `carla/feat` (planning already committed there) and start implementing with `/opsx:apply add-internationalization`, beginning at task group 1. Follow `.claude/rules/rules.md`.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, central locale registry (27 languages), language detection, a "Language & Region" settings category with regional formats, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), host-selectable party currency, and CI gates (validator + lint) against missing translations and hard-coded text.

## Status

- **Planning complete, nothing implemented.** `openspec validate add-internationalization --strict` passes; 4/4 artifacts done.
- Planning artifacts and this continuation are committed on branch `carla/feat` (not pushed). A push to `main` deploys to production. Work only on `carla/feat`, merge via PR.
- `tasks.md`: 10 groups, 62 tasks, each with its own verification step.

| Group | Content |
|---|---|
| 1 | Root `package.json`, vendored i18next + flag-icons, `i18n/registry.json`, generator (`--check`), validator `i18n:check`, CI wiring, `docs/i18n.md` |
| 2 | Browser runtime: `i18n/resolve.js` (mandatory detection unit tests), `boot.js`, `i18n.js`, no-flicker |
| 3 | `format.js` (Intl only, cached), lint rule against `toLocale*`/`new Intl.*` |
| 4 | Backend: V26 `user_settings` language/format columns, `/api/me/settings/language-region` (+ `/sync`), Keycloak locale mirror, error codes, V27 notification keys, Qute e-mail/push bundles |
| 5 | Party currency: V28 `party.fee_currency` (default `EUR`), DTO validation, addParty selector (create + edit), drafts, all fee displays |
| 6 | Settings "Language & Region" sub-page (public), per-account cache, `ui_locales` + post-login sync in `auth-service.js` |
| 7 | Keycloak: verify 26.5.0 behaviour first (7.1–7.3), then `template.ftl` override, switcher, form-keep, bundles, e-mail templates, logical CSS, realm fields, `scripts/keycloak-configure-i18n.sh` |
| 8 | Migrate all 32 HTML pages / ~13.8k lines JS to keys, RTL + logical CSS, then lint to blocking |
| 9 | Glossary + style guide, translate **and review all 26 languages** (Claude reviews), mark `complete` |
| 10 | E2E scenarios A–D (real Keycloak login), full test suite, security review, production cutover note |

## Decisions confirmed by the user (2026-12-13)

1. **Language can be changed before login**: `settings/language.html` is public (no `data-auth-required`), linked from start/login/register pages. Not a new settings page or menu.
2. **German uses "du"**, never "Sie".
3. **Currency is host-selectable** on add party, edit party, drafts and everywhere a fee is shown (D13, delta spec `party-discovery-and-management`).
4. **iOS is not touched.** Backend must stay backward compatible: keep `error`/`message` JSON fields, `feeCurrency` optional on input (create → `EUR`, update without it → keep stored), only additive response fields.
5. **Claude translates and reviews every language**; review recorded in the registry as `review: {by, date}`. All 26 languages are done in this change, not deferred.

## Key architecture (see `design.md` for rationale)

- No framework, no bundler: vanilla-JS multi-page app in `src/main/resources/META-INF/resources/`. Library: **i18next core**, vendored (not CDN), own whitelist loader (no http-backend).
- HTML binding: `data-i18n` / `data-i18n-attr`, no literal text in HTML; `textContent` only, `escapeValue: true`.
- **Single source of truth = PartyHub account (`user_settings`)**. Keycloak attribute `locale` is a backend-written mirror. Write-direction table in design D7. The reconcile order is profile, then token `locale` claim, then guest choice. Adoption happens only while the profile locale is NULL.
- Keycloak 26.5.0, classic FreeMarker theme `keycloak/themes/partyhub/` (`parent=base`). Use native `locale.supported` URLs only, no custom SPI. Keycloak's native order puts `kc_locale` above the user attribute (documented deviation, D8).
- Registry `src/main/resources/META-INF/resources/i18n/registry.json` is read by browser (generated JS), backend (classpath), validator and generator. Keycloak codes: `nb`→`no`, `zh-Hans`→`zh-CN` (verify in 7.1).
- Next free Flyway numbers: **V26, V27, V28** (latest on main: `V25__admin_moderation.sql`).

## Open verification items (not decided, verify early)

- Docker was unavailable during planning. The following are **unverified**: which languages Keycloak 26.5.0 ships, the properties encoding, the locale selector order, whether `kc_locale` updates the user attribute, and whether the `locale` claim is present in the access token. Tasks 7.1–7.3 cover these. If the results differ from design D8, update design and specs **before** continuing.
- flatpickr locale vs native date input: decide in task 8.3.

## Rules and pitfalls

- `./mvnw clean test` before claiming backend work done; endpoint changes also need `./run-http-tests.sh` / `api/*.http`.
- Never use `X-User-Id` as auth proof. E2E uses real Keycloak logins (demo users: password = username).
- Never run `./sync-import.sh` without `--local-only`. Ask before `./deploy-local.sh` (wipes volumes). Do **not** run `scripts/keycloak-configure-i18n.sh` against the cluster. Production is a manual maintainer step.
- Keycloak only imports a realm that does not exist yet, so changes to `realm-staging.json` don't reach production.
- Theme CSS only in `keycloak/themes/partyhub/login/resources/css/` with `--ph-*` tokens; use only the predefined palette.
- Every request body `@Valid`, DTOs are records with `message` on every constraint, writes `@Authenticated` + `@Transactional`, no string-built SQL.
- PR description must note V26/V27/V28 (no DROP, no row deletion; V28 adds a non-null column with default).
- Conventional Commits (`feat:`, `fix:`, `docs:`, `ci:`, `test:`, `refactor:`).
