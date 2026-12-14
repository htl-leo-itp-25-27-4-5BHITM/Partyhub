# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-14 (after task group 6)

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (draft PR #270). Continue with `/opsx:apply add-internationalization` at task group 7. Follow `.claude/rules/rules.md`.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (27 languages), language detection, a "Language & Region" settings category with regional formats, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text.

## Status

- **34 of 62 tasks done** (groups 1–6 complete). Next: group 7 (Keycloak theme and realm; 7.1–7.3 are verifications against the local Keycloak 26.5.0).
- Branch `carla/feat`, pushed. **Draft PR #270** against `main` (do not merge; a merge to `main` deploys). CI was green for every push up to `4032f50`; check later pushes with `gh pr checks 270`.
- Only `en` is `complete` in the registry, so the app still looks English everywhere. Real translations come with groups 8–9.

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

## Group 6 work (committed after `4032f50`)


| Area | Change |
|---|---|
| `settings/language.html` + `language.js` (new, public) | Automatic + complete languages as `.choice-list` radios (flag `aria-hidden`, endonym with `lang`), search by endonym/English name/localized name/code with live count, Enter picks a single match, five format `.party-select`s, preview line, optimistic save with rollback + toast, `?return=` back link (same-origin check) |
| `settings/index.html`/`index.js` | "Language & Region" row in App section, hint = endonym with `lang`; page loads `settings` namespace |
| `index.html`, `register_login/login/login.html`, `index.css` | `a[data-language-link]` "Language: <endonym>" link |
| `i18n/i18n.js` | `selection()`, `save()`, `syncFromServer()` (once per page on DOMContentLoaded, not on `/auth/`), language-link binding, storage listener accepts `locale: null` |
| `i18n/boot.js` | with an account cache for the signed-in user the guest choice is ignored; prefs come from the account cache, else guest prefs |
| `auth-service.js` | `ui_locales` (registry Keycloak code, complete only) in login/re-auth/register (both URL branches); `syncLanguage()` in `handleCallback()` after the suspension check → `POST /language-region/sync {guestLocale}` → writes `partyhub_locale_cache`; failures never block login. Cache version bumped on all 28 pages (`?v=20261213-ui-locales`) |
| `format.js` | `regions(codes)`, `regionNumber(value, region)` |
| `scripts/i18n/generate.mjs` | browser registry now includes `englishName` (boot bundle regenerated, hashes restamped) |
| Catalogs (new) | `i18n/locales/en/common.json` (`common.languageLink.label`), `en/settings.json` (`settings.overview.*`, `settings.language.*`); first real catalogs, so pages now fetch `en/common.json` |
| `settings/settings.css` | language list, flags, search input styling, single chevron on selects (logical properties) |
| Tests | `scripts/tests/i18n-runtime.test.cjs` (+6: links, guest save/Automatic, account sync/save/rollback), `src/test/js/auth-service.test.cjs` (`ui_locales=no` for `nb`, unchanged OIDC/PKCE params, re-auth, incomplete language, callback sync + failing sync; fake `fetch` now uses `body.get?.`) |
| Browser | new `scripts/browser/language-settings.cjs` (`npm --prefix scripts/browser run test:language-settings`): keyboard Svenska at 390/1280 px + aria snapshot, guest Español persists, nothing stored before a choice, safe back link, overview row, account save, failed-save rollback, two accounts on one browser. Static server, registry patched (de/es/fr/sv complete, stub catalogs); signed-in cases use a **stubbed session**, not an auth proof |
| Docs | `docs/i18n.md` runtime section; `design.md` D6 "as built" note (link on `index.html` + login only, because `start.html` redirects and `register.html` is empty) |

Verified: `node --test` 141/141, `auth-service.test.cjs` PASS, `i18n-boot.cjs` 11 checks, `language-settings.cjs` PASS, `i18n:generate --check`, `i18n:check`, `vendor --check`, `lint:i18n` unchanged at 41 warnings. Not run: `./mvnw clean test` (no backend change).

Open for group 6: real-login confirmation of the sync (part of 10.1, needs a working local demo login).

## Decisions confirmed by the user (2026-12-13)

1. `settings/language.html` is public (no `data-auth-required`), linked from the guest start and the login/register pages. **Note:** `register_login/start.html` is only a redirect to `/index.html`, so the guest link belongs on `index.html`.
2. German uses "du", never "Sie".
3. Currency is host-selectable (done in group 5).
4. iOS is not touched. Backend changes stay backward compatible (additive fields, optional inputs, `error` keeps its old value).
5. Claude translates and reviews every language; recorded in the registry as `review: {by, date}`.

## Deviations from the original design (all recorded in `design.md`)

- **Boot bundle:** the generator concatenates the registry, `resolve.js` and `boot.js` into `i18n/boot.generated.js` (one blocking request) and stamps `?v=` content hashes into every page for `boot.generated.js`, `i18n.js`, `i18next.min.js` and `format.js`. Pages declare extra namespaces via `<html data-i18n-ns="…">`.
- **Escaping (D12):** i18next is initialized with `escapeValue: true`, but `partyhubI18n.t()` (text sinks only) turns it off per call, otherwise names like `Tom & Jerry` would show `&amp;`.
- **Hide rule:** `boot.js` injects `html.i18n-pending body{visibility:hidden}` itself (three pages have no `global.css`).
- **Errors (D9):** `ApiError.legacy/of`; field codes are the constraint name in snake case (`not_blank`, `supported_locale`, `valid_currency`, `fee_fits_currency`); no `ValidationMessages.properties` move. Field *names* now appear in 400 bodies (values never) – flag in security review.
- **Notifications (D9):** `message_params` is `text` with a JPA converter, not `jsonb` (Quarkus refuses JSON columns while the REST `ObjectMapper` is customized).
- **Server texts (D9):** plain bundles `src/main/resources/i18n/server/messages_<code>.properties` (app codes, named `{placeholders}`) read by `ServerMessages`, not Qute `@MessageBundle`. Templates use `{t.get('key')}`. Checked by `i18n:check`.
- **Stored incomplete language:** `GET /language-region` reports a stored language that is no longer `complete` as `null` (Automatic), so a later PUT is never rejected.
- **Formatting region:** the browser region is used only when its language matches the app language.
- **Keycloak bundle names:** `messages_zh_CN.properties` (Java naming with the Keycloak code); server bundles use the app code (`messages_zh-Hans.properties`).

## Facts found while implementing

- Keycloak 26.5 silently drops the `locale` user attribute unless the realm has `internationalizationEnabled`. **The local realm now has it on** (`en` only, matching `realm-dev.json`, set via `kcadm`). Production needs `scripts/keycloak-configure-i18n.sh` (task 7.8) – until then the mirror is repaired by the post-login sync.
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
| `node --test $(ls scripts/tests/*.test.cjs src/test/js/*.test.cjs)` | 141 Node tests (also run with `npx -y node@22`) |
| `node scripts/browser/i18n-boot.cjs` | flicker-free boot on real pages (static server, no backend) |
| `node scripts/browser/language-settings.cjs` | Language & Region page, guest/account persistence (static server, stubbed session) |
| `node scripts/browser/party-currency.cjs` | currency UI against local `quarkus:dev` (auth stubbed with `X-User-Id`; not an auth proof) |
| `./mvnw clean test` | 618 tests, coverage gate |
| `cd api && npx httpyac <file>.http --all` | API checks against the running dev server (`language-region.http`, `party-currency.http`) |

## Open verification items

- Keycloak 26.5.0 shipped languages, properties encoding (UTF-8 assumed: `messages_en.properties` already contains non-ASCII endonyms), locale selector order, `kc_locale` → attribute, `locale` claim in the access token: tasks 7.1–7.3. If results differ from D8, update design and specs first.
- flatpickr locale vs native date input: decide in task 8.3.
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
