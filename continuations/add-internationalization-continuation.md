# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-14 (after task group 7)

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (draft PR #270). Continue with `/opsx:apply add-internationalization` at task group 8. Follow `.claude/rules/rules.md`.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (27 languages), language detection, a "Language & Region" settings category with regional formats, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text.

## Status

- **43 of 62 tasks done** (groups 1–7 complete). Next: group 8 (app text migration page by page, flatpickr decision in 8.3, RTL/logical CSS for the app in 8.6, lint switch to error in 8.7).
- Branch `carla/feat`, pushed. **Draft PR #270** against `main` (do not merge; a merge to `main` deploys). CI was green up to `4032f50`. For the group 7 pushes (up to `5f6aa8c`) CodeQL passed and the `test` job was still pending when this note was written: check `gh pr checks 270` first and fix any failure before starting group 8.
- Only `en` is `complete` in the registry, so the app still looks English everywhere. Real translations come with groups 8–9.

### Group 8 at a glance

- 8.1 extract all English UI text into `en` catalogs per namespace (key convention in `docs/i18n.md`).
- 8.2 shared files (`nav.js`, `settings-common.js`, `report-dialog.js`, …), 8.3 home/list/party details (flatpickr decision), 8.4 profile/followers/gallery/notifications (render by `message_key`, drop the German regex), 8.5 settings/login/editProfile and all `<title>`/meta/`aria-label`/`alt`/`placeholder`.
- 8.6 app CSS to logical properties: extend the `lint:css` glob in `package.json` to the app CSS. 8.7 switch `lint:i18n` to error and make `lint:i18n`/`lint:css` blocking CI steps.
- The 41 `lint:i18n` warnings (direct `Intl`/`toLocale*`) are migrated to `format.js` during 8.2–8.5.

### Commits on the branch

| Commit | Content |
|---|---|
| `5c2f9d7` | Group 1–3: tooling, registry, generator, validator, CI, boot/runtime on all 32 pages, `format.js`, lint rule |
| `5310925` | Fix: plural categories in CLDR order (Node 22 vs 25) |
| `1b84a11` | 4.1–4.5: V26, `/api/me/settings/language-region` (+ `/sync`), Keycloak `locale` mirror |
| `fe3ad75` | 4.6, 4.9: `{error, code, message}` + `fields[{field, code}]`, contract matrix, `api/language-region.http` |
| `40881ca` | 4.7: V27, notifications stored as `notifications.*` key + params |
| `05dee92` | 4.8: e-mails and push in the recipient's language (`ServerMessages`) |
| `bc6ee01` | 5.1–5.3, 5.7: V28 `party.fee_currency`, `@ValidCurrency`, `@FeeFitsCurrency` |
| `4032f50` | 5.4–5.6: currency selector in addParty, drafts, fee displays via `format.js` |
| `aa0fa23` | Group 6: Language & Region page, guest language links, `ui_locales`, post-login sync |
| `5adbe60` | 7.1–7.3: verified Keycloak 26.5 behaviour, `zh-Hans` as Keycloak code, `register.ftl` sends `locale`, spec scenario B/B2 |
| `0bebebb` | 7.4: `template.ftl` override with `<details>` language switcher + `locale-switcher.js` |
| `47a1a3f` | 7.5: `locale-form-keep.js` |
| `6481a9e` | 7.6: all theme/e-mail texts as keys, `required-base-keys.json`, `i18n:keycloak-keys`, literal-text test |
| `1965004` | 7.7: logical CSS in the theme, `lint:css`, bidi isolation of usernames/e-mails/codes |
| `1fc0577` | 7.8: `scripts/keycloak-configure-i18n.sh` |
| `77bffb9` | 7.9: switcher/bundle/form-keep unit tests |
| `5f6aa8c` | Continuation note after group 7 |

## Decisions confirmed by the user (2026-12-13)

1. `settings/language.html` is public (no `data-auth-required`), linked from the guest start and the login/register pages. **Note:** `register_login/start.html` is only a redirect to `/index.html`, so the guest link belongs on `index.html`.
2. German uses "du", never "Sie".
3. Currency is host-selectable (done in group 5).
4. iOS is not touched. Backend changes stay backward compatible (additive fields, optional inputs, `error` keeps its old value).
5. Claude translates and reviews every language; recorded in the registry as `review: {by, date}`.
6. (2026-12-14) A language picked on the Keycloak **login** page stays on the auth pages of that flow (Keycloak 26.5 does not store it); the app keeps its language. A language picked on the **registration** page reaches the new account (`locale` attribute → token claim → sync). Spec locale-sync scenarios B and B2.

## Deviations from the original design (all recorded in `design.md`)

- **Boot bundle:** the generator concatenates the registry, `resolve.js` and `boot.js` into `i18n/boot.generated.js` (one blocking request) and stamps `?v=` content hashes into every page for `boot.generated.js`, `i18n.js`, `i18next.min.js` and `format.js`. Pages declare extra namespaces via `<html data-i18n-ns="…">`.
- **Escaping (D12):** i18next is initialized with `escapeValue: true`, but `partyhubI18n.t()` (text sinks only) turns it off per call, otherwise names like `Tom & Jerry` would show `&amp;`.
- **Hide rule:** `boot.js` injects `html.i18n-pending body{visibility:hidden}` itself (three pages have no `global.css`).
- **Errors (D9):** `ApiError.legacy/of`; field codes are the constraint name in snake case (`not_blank`, `supported_locale`, `valid_currency`, `fee_fits_currency`); no `ValidationMessages.properties` move. Field *names* now appear in 400 bodies (values never) – flag in security review.
- **Notifications (D9):** `message_params` is `text` with a JPA converter, not `jsonb` (Quarkus refuses JSON columns while the REST `ObjectMapper` is customized).
- **Server texts (D9):** plain bundles `src/main/resources/i18n/server/messages_<code>.properties` (app codes, named `{placeholders}`) read by `ServerMessages`, not Qute `@MessageBundle`. Templates use `{t.get('key')}`. Checked by `i18n:check`.
- **Stored incomplete language:** `GET /language-region` reports a stored language that is no longer `complete` as `null` (Automatic), so a later PUT is never rejected.
- **Formatting region:** the browser region is used only when its language matches the app language.
- **Keycloak bundle names:** the Keycloak code with `_` (`messages_zh_Hans.properties`, `messages_pt.properties`, `messages_no.properties`); server bundles use the app code (`messages_zh-Hans.properties`).
- **Write direction (c):** Keycloak writes the `locale` attribute only on registration (hidden `locale` field in `register.ftl`), never for a login-page `kc_locale` choice.
- **Required built-in keys:** `keycloak/i18n/required-base-keys.json` holds *all* base login/e-mail keys plus per-language gaps (not a template scan, which misses Java-emitted texts); JSON instead of `.txt`.
- **E-mail `dir`:** from the generated `partyhubRtl` property (Keycloak's `ltr` flag says `ltr` for Arabic); password-changed mails set `<#setting locale=…>` so the HTML date is localized.

## Facts found while implementing

- Keycloak 26.5 silently drops the `locale` user attribute unless the realm has `internationalizationEnabled`. The local realm has it on with `en` only (set by `scripts/keycloak-configure-i18n.sh --local`). Production needs that script run manually by a maintainer (not done, never from CI).
- Verified Keycloak 26.5.0 facts (shipped locales, partial bundles, selection order, token claim) are in `docs/i18n.md` → "Verified Keycloak 26.5.0 behaviour".
- The browser checks `login-theme-locale.cjs` / `login-theme-form-keep.cjs` enable extra locales on the local realm for the run and restore the previous list; `form-keep` registers and deletes a throwaway user. `login-theme-actions.cjs` needs a disposable realm (`PARTYHUB_THEME_AUDIT_DISPOSABLE=1`) and was not run.
- Keycloak labels for incomplete languages: with a test locale enabled but no PartyHub bundle, Keycloak's own label shows (e.g. "Englisch (English)") and our keys fall back to English; complete languages always have bundles with the generated `locale_*` endonyms.
- Local Docker Desktop was stopped at the start of this session; it was started and the existing `partyhub-*` containers restarted with `docker start` (no data reset).
- `kcadm get users/<id> --fields attributes` hides `locale`; read the full representation instead.
- **Local demo logins do not work:** the local Keycloak rejects both `viki_vej` and the `realm-dev.json` passwords (`Demo-<user>-2026!`). Ask the user for a working account, or ask before resetting a local password. Group 6/10 verifications need a real login.
- `PushNotificationService.notifyParticipants` is not called anywhere yet.
- `templates/emails/invitation|cancellation|update|digest.*` are unused (left untouched).
- Fees are only shown on the home map cards and profile party details; list, details, drafts, dashboard, admin, ICS and e-mails show none.
- `EmailChangeService` still formats `requestedAt`/`changedAt`/device in English.
- Local database: V26–V28 applied by the running `quarkus:dev`.

## Tooling cheat sheet

| Command | Purpose |
|---|---|
| `npm ci` (root, Node 22) | i18n tooling |
| `npm run vendor -- --check`, `npm run i18n:generate -- --check`, `npm run i18n:check` | CI gates |
| `npm run lint:i18n` | report-mode lint (41 warnings left: direct `Intl`/`toLocale*` calls, to be migrated in group 8) |
| `node --test $(ls scripts/tests/*.test.cjs src/test/js/*.test.cjs)` | 160 Node tests (also run with `npx -y node@22`) |
| `node scripts/browser/i18n-boot.cjs` | flicker-free boot on real pages (static server, no backend) |
| `node scripts/browser/language-settings.cjs` | Language & Region page, guest/account persistence (static server, stubbed session) |
| `node scripts/browser/party-currency.cjs` | currency UI against local `quarkus:dev` (auth stubbed with `X-User-Id`; not an auth proof) |
| `npm run lint:css` | logical CSS in the Keycloak theme (app CSS joins in 8.6) |
| `npm run i18n:keycloak-keys [-- --check]` | re-extract Keycloak base keys after an upgrade (needs the local Keycloak container) |
| `node scripts/browser/login-theme-locale.cjs` | Keycloak switcher: keyboard Français 390/1280, Keycloak-only links, screen reader, Arabic RTL, no-JS |
| `node scripts/browser/login-theme-form-keep.cjs` | switch to Italian during registration, Mailpit verification, `locale=it` in token |
| `scripts/keycloak-configure-i18n.sh --local [--dry-run]` | realm i18n fields on the local Keycloak (never the cluster) |
| `./mvnw clean test` | 618 tests, coverage gate |
| `cd api && npx httpyac <file>.http --all` | API checks against the running dev server (`language-region.http`, `party-currency.http`) |

## Open verification items

- Group 6: the post-login language sync is not yet confirmed with a real Keycloak login (part of 10.1; needs a working local demo login).
- flatpickr locale vs native date input: decide in task 8.3.
- Group 9 must also fill Keycloak's gaps per language (`i18n:check` lists them as "missing key (Keycloak has no translation)"): all login+e-mail base keys for `bg`, `he`, `hi`, e-mail for `ko`, and partial gaps (e.g. `no` 302 login keys). Messages go through `MessageFormat`: `''` for apostrophes.
- `data-i18n` bindings must only use keys that exist in an `en` catalog; otherwise `translate()` replaces the text with the key. Only `common.languageLink.*` and `settings.overview.languageRegion`/`settings.language.*` exist so far; 8.1 extends these files.

## Rules and pitfalls

- `./mvnw clean test` before claiming backend work done; endpoint changes also need the relevant `api/*.http` (CI runs all of them).
- Never use `X-User-Id` as auth proof. E2E (10.1) needs real Keycloak logins.
- Never run `./sync-import.sh` without `--local-only`. Ask before `./deploy-local.sh`. Never run `scripts/keycloak-configure-i18n.sh` against the cluster.
- Keycloak imports a realm only if it does not exist; `realm-staging.json` changes do not reach production.
- Theme CSS only in `keycloak/themes/partyhub/login/resources/css/` with `--ph-*` tokens; predefined palette only.
- Every request body `@Valid`, DTO records with `message` on every constraint, writes `@Authenticated` + `@Transactional`, no string-built SQL.
- PR description already notes V26/V27/V28 (additive only, no DROP/row deletion). Keep it updated.
- Conventional Commits; commit messages end with the Co-Authored-By line from the system reminder.
