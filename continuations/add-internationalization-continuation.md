# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-13 (after task group 5)

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (draft PR #270). Continue with `/opsx:apply add-internationalization` at task group 6. Follow `.claude/rules/rules.md`.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (27 languages), language detection, a "Language & Region" settings category with regional formats, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text.

## Status

- **29 of 62 tasks done** (groups 1–5 complete). Next: group 6 (settings page, guest access, `ui_locales`, post-login sync in the browser).
- Branch `carla/feat`, pushed. **Draft PR #270** against `main` (do not merge; a merge to `main` deploys). CI was green for every push up to `bc6ee01`; the run for `4032f50` (currency frontend) was still running when this note was written: check it with `gh pr checks 270`.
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
| `node --test $(ls scripts/tests/*.test.cjs src/test/js/*.test.cjs)` | 135 Node tests (also run with `npx -y node@22`) |
| `node scripts/browser/i18n-boot.cjs` | flicker-free boot on real pages (static server, no backend) |
| `node scripts/browser/party-currency.cjs` | currency UI against local `quarkus:dev` (auth stubbed with `X-User-Id`; not an auth proof) |
| `./mvnw clean test` | 618 tests, coverage gate |
| `cd api && npx httpyac <file>.http --all` | API checks against the running dev server (`language-region.http`, `party-currency.http`) |

## Open verification items

- Keycloak 26.5.0 shipped languages, properties encoding (UTF-8 assumed: `messages_en.properties` already contains non-ASCII endonyms), locale selector order, `kc_locale` → attribute, `locale` claim in the access token: tasks 7.1–7.3. If results differ from D8, update design and specs first.
- flatpickr locale vs native date input: decide in task 8.3.
- `data-i18n` bindings must wait until `en` catalogs exist (8.1); before that, `translate()` would replace text with keys.

## Rules and pitfalls

- `./mvnw clean test` before claiming backend work done; endpoint changes also need the relevant `api/*.http` (CI runs all of them).
- Never use `X-User-Id` as auth proof. E2E (10.1) needs real Keycloak logins.
- Never run `./sync-import.sh` without `--local-only`. Ask before `./deploy-local.sh`. Never run `scripts/keycloak-configure-i18n.sh` against the cluster.
- Keycloak imports a realm only if it does not exist; `realm-staging.json` changes do not reach production.
- Theme CSS only in `keycloak/themes/partyhub/login/resources/css/` with `--ph-*` tokens; predefined palette only.
- Every request body `@Valid`, DTO records with `message` on every constraint, writes `@Authenticated` + `@Transactional`, no string-built SQL.
- PR description already notes V26/V27/V28 (additive only, no DROP/row deletion). Keep it updated.
- Conventional Commits; commit messages end with the Co-Authored-By line from the system reminder.
