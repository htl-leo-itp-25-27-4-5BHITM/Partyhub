# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-15 (after German, French, the language dropdown and the merge of `main`)

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md` and `continuations/add-internationalization-translation-brief.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (PR #270 is already merged; open a new PR for the rest). Continue with `/opsx:apply add-internationalization` at task 9.3 with Spanish, one language at a time (see "Group 9 progress"). Follow `.claude/rules/rules.md`.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (27 languages), language detection, a "Language & Region" settings category with regional formats, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text.

## Status

- **52 of 62 tasks done** (groups 1–8, 9.1, 9.2; French of 9.3 done). Next: 9.3–9.8 (remaining translations), then group 10 (integration checks, cutover note).
- Branch `carla/feat`, pushed (latest `main` merged in at `aa89dee`). **PR #270 was merged into `main` on 2026-12-14 at state `d3bea96`** (groups 1–8.5 are in production). The later commits (8.6/8.7, 9.1, German, French, language dropdown) are only on `carla/feat`: open a new PR against `main` for them. Pushes to `carla/feat` start no CI run until that PR exists.
- `en`, `de` and `fr` are `complete` in the registry. German (du) is the reference language.

### Group 9 progress

- **9.2 German (`a2f6f1e`):** all 13 app namespaces, Keycloak login and e-mail bundles and the server bundle. `i18n:check` reports 0 findings. German shows in both switchers (checked by hand: a `de-AT` browser gets German, and the Keycloak login switches to German). The local realm now has `supportedLocales en,de` (`scripts/keycloak-configure-i18n.sh --local`); production still needs the maintainer run (10.4).
- **Validator fixes in the same commit:** placeholder names (`{{guests}}`) no longer trigger glossary terms. A `zero`/`one`/`two` plural form may drop any placeholder that the English form of the same category drops. German false positives for sentence-initial "Sie" (she/they) and "Ihr" (you all) were reworded, not allowlisted. Tests that assumed English is the only complete language now read the status from the registry: `LocaleRegistryTest`, `i18n-generate`, `i18n-resolve`.
- **Other languages: uncommitted work in the working tree.** Six parallel translation agents (brief: `continuations/add-internationalization-translation-brief.md`) were cut off by the usage limit on 2026-12-15. The user then decided to do one language per session. Their files are untracked or modified (catalogs, login/e-mail/server bundles, `docs/i18n/languages/<code>.json` stem/allowlist edits) and none is in the registry yet. `npm run i18n:check -- --lang <code>` findings at that point:

| 0 findings (review, mark complete, commit) | Remaining findings |
|---|---|
| fr, es, it, nl, sv, cs, sk, hu, el, ar | pt-PT 76, ro 30, da 215, fi 157, nb 334, pl 45, uk 90, ru 52, tr 26, bg 514, he 492, zh-Hans 19, ja 19, ko 24, hi 510 |

  Most remaining findings are Keycloak built-in gaps (`bg`, `he`, `hi` ~500 each, `nb` ~320). nb and fi have hardly any app catalogs yet.
- **French (`2b8aac6`):** vous form, reviewed; "QR code" spelled one way. `ServerMessagesTest` now uses Esperanto (only in the test registry) as the complete language without server texts.
- **Language dropdown (`b8788a1`, product owner request 2026-12-15):** the start page has no "Language:" link any more; Language & Region is one flag + endonym dropdown modelled on the Keycloak switcher (no search, no format selects; stored format prefs still apply). Spec deltas (`user-settings`, `regional-formatting`) and `design.md` updated; unused search/format keys removed from every catalog. Currency and number formatting verified per language on the real page (de-AT `€ 1.234,50`, de-DE `1.234,50 €`, fr `1 234,50 €`) plus `party-currency.cjs` against `quarkus:dev`.
- **Merge of `main` (`aa89dee`):** support tickets/appeals, account deletion, admin devices, report priorities, custom suspension lengths. German and French got the ~220 new keys; the other languages' uncommitted work lacks them (each now has those as extra findings). New CSS was made logical and two JS strings fixed for the blocking lints. `settings/support.html` is not yet in `i18n-pages.cjs`.
- **Generated files pitfall:** `i18n/boot.generated.js` and the page `?v=` stamps hash every catalog folder on disk, including uncommitted languages. Before `npm run i18n:generate` + commit, stash the other languages' work (`git stash push -u -- <their files>`), regenerate, commit, then `git stash pop`. Check with `node scripts/i18n/generate.mjs --check` in a clean `git worktree` of `HEAD`. (`a2f6f1e` and `2b8aac6` had wrong hashes; fixed in `b8788a1`.)
- **Per language:** finish to 0 findings. Review the agent output (form of address, plurals, glossary, short labels, `untranslated`/`ignore` reasons), then set `status: complete` and `review: {by, date}` in the registry, run `npm run i18n:generate`, run the checks, and commit that language alone (registry, generated files, its catalogs, bundles and `docs/i18n/languages/<code>.json`).

### Group 8 as built

- All 34 pages bind text via `data-i18n`/`data-i18n-attr`; shared scripts, home, list, details, add-party, drafts, profile, inbox, gallery, dashboard, admin and settings use `t()`/`format.js`. flatpickr stays (names, clock and first weekday from `Intl`, no CDN locale files; drafts keep `d.m.Y H:i`).
- Inbox renders by `messageKey` (API field is camelCase) with the stored text as fallback for pre-V27 rows; German regex and German dialog defaults are gone.
- RTL: app CSS is logical (`lint:css` covers it). Exceptions with a reasoned `stylelint-disable-next-line`: `left: 50%` + `translateX(-50%)` centring and rotated-border down arrows. `.icon-directional` mirrors via the `scale` property; arrow keys in gallery/admin/dashboard follow the visual order. `t()` wraps interpolated strings in FSI…PDI; name/user-text classes and free-text inputs use `unicode-bidi: plaintext`; e-mail/url/tel inputs are `ltr`.
- `lint:i18n` = ESLint at error level + `check-html.mjs --strict`; `lint:i18n` and `lint:css` are blocking CI steps. Verified locally that a literal `toast("…")` fails the lint (exit 1); not provoked in CI.
- eslint-plugin-i18next ignores strings assigned to UPPER_CASE constants; those were checked by hand (no user-facing text).

### Group 9 at a glance (size)

- Per language: ~1,294 app strings (~5,300 English words), ~46 login + ~31 e-mail theme lines, ~104 server lines, plus Keycloak's own gaps (`i18n:check` lists them: whole base bundles for `bg`, `he`, `hi`, e-mail for `ko`, partial gaps e.g. `no`). 26 languages.
- 9.1 glossary + style guide + glossary check in `i18n:check` first; then 9.2 `de` (du) as the reference; then the language groups 9.3–9.7; 9.8 cross-language pass.
- Plural keys: English has `_one`/`_other`; each language needs its own CLDR categories (ar all six; cs/pl/ru/uk `few`/`many`). Keycloak bundles use `MessageFormat` (`''` for apostrophes).
- `←`/`→` in catalog strings are not bidi-mirrored: `ar`/`he` translators write the fitting arrow (e.g. `dashboard.page.profile`).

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
| `51635b4` | 8.1–8.3: catalogs, shared files, home/list/details/add-party/drafts, flatpickr via `Intl` |
| `3ac4780` | 8.4: profile, inbox (by key), gallery, dashboard, admin |
| `e9fbd48` | 8.5: settings pages, API error/field codes, `i18n-pages.cjs` pseudo-language check |
| `d3bea96` | Merge of `main` |
| `0c4432f` | 8.6–8.7: logical app CSS, icon mirroring, bidi isolation, `i18n-rtl.cjs`, blocking lints |
| `d58225a` | Continuation note after group 8 |
| `f68362c` | 9.1: glossary, style guide, per-language checks |
| `a2f6f1e` | 9.2: German (du), validator fixes, registry-independent tests |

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
- Only seed user 7 (Mia Steiner) is public locally; `i18n-rtl.cjs` uses her for the follow notification and removes the follow, its notification and the test party afterwards. The follow history (dashboard statistics) keeps one FOLLOWED/UNFOLLOWED pair per run.
- `i18n-pages.cjs` redirects away from `/editProfile`, `/register_login/login`, `/register_login/start` and `/register_login/register` (never checked there); `check-html.mjs --strict` covers their markup.

## Tooling cheat sheet

| Command | Purpose |
|---|---|
| `npm ci` (root, Node 22) | i18n tooling |
| `npm run vendor -- --check`, `npm run i18n:generate -- --check`, `npm run i18n:check` | CI gates |
| `npm run lint:i18n` | ESLint (error level) + `check-html.mjs --strict`; blocking in CI |
| `node --test $(ls scripts/tests/*.test.cjs src/test/js/*.test.cjs)` | 170 Node tests (also run with `npx -y node@22`) |
| `node scripts/browser/i18n-boot.cjs` | flicker-free boot on real pages (static server, no backend) |
| `node scripts/browser/language-settings.cjs` | Language & Region page, guest/account persistence (static server, stubbed session) |
| `node scripts/browser/party-currency.cjs` | currency UI against local `quarkus:dev` (auth stubbed with `X-User-Id`; not an auth proof) |
| `npm run lint:css` | logical CSS in the Keycloak theme and the app |
| `node scripts/browser/i18n-pages.cjs` | all pages in a ⟦…⟧ pseudo language (local `quarkus:dev`, `X-User-Id` stub) |
| `node scripts/browser/i18n-rtl.cjs` | follow notification from key + `ar`/`he` screenshots at 390/1280 (local `quarkus:dev`, `X-User-Id` stub) |
| `npm run i18n:keycloak-keys [-- --check]` | re-extract Keycloak base keys after an upgrade (needs the local Keycloak container) |
| `node scripts/browser/login-theme-locale.cjs` | Keycloak switcher: keyboard Français 390/1280, Keycloak-only links, screen reader, Arabic RTL, no-JS |
| `node scripts/browser/login-theme-form-keep.cjs` | switch to Italian during registration, Mailpit verification, `locale=it` in token |
| `scripts/keycloak-configure-i18n.sh --local [--dry-run]` | realm i18n fields on the local Keycloak (never the cluster) |
| `./mvnw clean test` | 618 tests, coverage gate |
| `cd api && npx httpyac <file>.http --all` | API checks against the running dev server (`language-region.http`, `party-currency.http`) |

## Open verification items

- Group 6: the post-login language sync is not yet confirmed with a real Keycloak login (part of 10.1; needs a working local demo login).
- Group 9 must also fill Keycloak's gaps per language (`i18n:check` lists them as "missing key (Keycloak has no translation)"): all login+e-mail base keys for `bg`, `he`, `hi`, e-mail for `ko`, and partial gaps (e.g. `no` 302 login keys). Messages go through `MessageFormat`: `''` for apostrophes.
- `data-i18n` bindings must only use keys that exist in an `en` catalog (`check-html.mjs` enforces this).

## Rules and pitfalls

- `./mvnw clean test` before claiming backend work done; endpoint changes also need the relevant `api/*.http` (CI runs all of them).
- Never use `X-User-Id` as auth proof. E2E (10.1) needs real Keycloak logins.
- Never run `./sync-import.sh` without `--local-only`. Ask before `./deploy-local.sh`. Never run `scripts/keycloak-configure-i18n.sh` against the cluster.
- Keycloak imports a realm only if it does not exist; `realm-staging.json` changes do not reach production.
- Theme CSS only in `keycloak/themes/partyhub/login/resources/css/` with `--ph-*` tokens; predefined palette only.
- Every request body `@Valid`, DTO records with `message` on every constraint, writes `@Authenticated` + `@Transactional`, no string-built SQL.
- PR description already notes V26/V27/V28 (additive only, no DROP/row deletion). Keep it updated.
- Conventional Commits; commit messages end with the Co-Authored-By line from the system reminder.
