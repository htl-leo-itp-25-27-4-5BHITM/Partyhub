# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-15 (production login dropdown live, new language order by Keycloak coverage)

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md` and `continuations/add-internationalization-translation-brief.md`, then the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (PR #288 is merged; open a new PR for the commits after it). Continue the translations in the order of "Language order (user decision 2026-12-15)", starting with Turkish. Follow `.claude/rules/rules.md`. Answer the user in German.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (27 languages), language detection, a "Language" settings page with one flag + endonym dropdown, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text.

## Status

- **Complete in the registry (14):** en, de (du, reference), fr (vous), es (tú), it (tu), pt-PT (no "você"), ro (tu), zh-Hans (你), hi (आप), ar (gender-neutral, RTL), ru (ты), ja (です/ます), tr (sen), sl (ti). Each has all 13 app catalogs, Keycloak login + e-mail bundles and the server bundle, 0 `i18n:check` findings, review `Claude 2026-12-15`.
- **Git:** branch `carla/feat`, pushed. PRs #270, #286 and **#288 are merged into `main`**. **Open: PR #291** with `40813c1` ja, `9263313` seed dates, `accb854` tr, `832b2af` sl+hr added to the change and registry, `dfedfdc` sl (plus notes). Keep its description in sync. Open a new PR from `carla/feat` and list the languages it adds.
- **Production Keycloak (it220274):** on 2026-12-15 the user enabled Internationalization in the Admin Console (realm `partyhub` → Realm settings → Localization) with `en, de, fr, es, it, pt, ro, ru, ar, zh-Hans, hi`, default `en`. The login dropdown now shows there. **After each merged language, the user adds its Keycloak code there by hand** (`ja`, `tr`, `sl` after #291 is merged). Our kubectl (`leocloud`, it220214) has no access to it220274, so we cannot run `scripts/keycloak-configure-i18n.sh` there. Note: the realm's `.well-known/openid-configuration` has no `ui_locales_supported` even with i18n on; it is not a usable check.
- **Commits since the last note:** `bfc6b96` seed dates · `d9a4168` settings page "Language" · `ac3ce4c` k8s fix · `371c8fd` ro · `a5ed3f9` zh-Hans · `45e48ca` hi · `a258aa6` ar (also `18cfb9e` es, `da3e4c8` test fixes, `2d58850` it, `e6fd055` fr register button, `d07961a` pt-PT, all in `main` now).
- **Local realm** (`scripts/keycloak-configure-i18n.sh --local`): `en,de,fr,es,it,pt,ro,ru,ar,zh-Hans,ja,hi`.

### Bugs from 2026-12-15 (done)

1. Old English notifications: `22de24b` adds `V34__notification_message_keys.sql` (backfills key + params from the historical English templates; locally 7 of 8 old rows). The PR note is in #288.
2. Profile counters / empty participant list: `62b920c`, plus `584e477` (the runtime only translated allowlisted attributes; `data-label`/`data-empty-label` added).
4. German "Follower" → "Folgende" everywhere, "Follower-Anfrage" → "Anfrage zum Folgen" (`532eb13`, user decision 2026-12-15; `follower` removed from the de glossary).
3. Production login dropdown: done 2026-12-15 (#288 merged, the user enabled i18n in the Admin Console, see "Production Keycloak" above).

### Group 9 progress

- Done so far: zh-Hans, hi, ar, ru, ja (earlier speaker order), tr, sl.
- **Gender in Slavic past tense (sl, hr, pl, cs, sk, ru, uk):** never write `-l/-la` forms addressed to the user ("si izbral"); rephrase neutrally (noun, passive, present tense). Generic masculine for third persons (gostitelj, uporabnik) is fine.
- **Commit routine refinement:** if `i18n:generate` already ran with the WIP languages on disk, first `git checkout --` the purely generated files (`*.html`, `boot.generated.js`, `theme.properties`, realm JSONs, `keycloak-configure-i18n.sh`), then stash everything that is not the language being committed, then regenerate. A new language with a new flag also needs `npm run vendor`.
- **Merge helper** is in the session scratchpad only; recreate it: `export` = flat `"ns:key": en` map of keys missing in `<lang>`; `merge` = set them and rebuild every catalog in English key order (drops keys unknown to English). Expand plural keys to the language's CLDR categories (source: English `_one` for `one`, else `_other`), and treat a key as plural only when English has its `_other` form (`error.field.positive_or_zero` is not a plural).

### Language order (user decision 2026-12-15)

The user named el, hr, pl, lv, sl, hu, tr, nb, lt, fi as next and decided: **prefer languages that Keycloak 26.5.0 itself translates completely**, so the login/e-mail pages need no large gap-filling. Missing Keycloak base keys per language (of 491 login / 65 e-mail keys in `messages_en`, counted from `org.keycloak.keycloak-themes-26.5.0.jar`):

| Lang | Login missing | E-mail missing | In registry | Named by user |
|---|---|---|---|---|
| tr | 0 | 0 | yes | yes |
| cs | 0 | 0 | yes | no |
| sl | 9 | 6 | **no** | yes |
| nl | 15 | 0 | yes | no |
| pl | 21 | 6 | yes | yes |
| sk | 23 | 6 | yes | no |
| hr | 31 | 6 | **no** | yes |
| hu | 57 | 23 | yes | yes |
| uk | 58 | 23 | yes | no |
| el | 60 | 23 | yes | yes |
| ko | 5 | 65 (no bundle) | yes | no |
| sv | 4 | 41 | yes | no |
| fi | 125 | 27 | yes | yes |
| da | 181 | 27 | yes | no |
| lv | 286 | 65 (no bundle) | **no** | yes |
| lt | 300 | 41 | **no** | yes |
| no (nb) | 302 | 41 | yes | yes |
| bg, he | 491 | 65 (no bundles) | yes | no |

**Work order:**
1. ~~tr~~ done (`accb854`). Open point for the user: Keycloak's own Turkish texts use the formal siz form and "Parola" (e.g. "Parolanızı mı unuttunuz?"), PartyHub uses sen and "Şifre"; the register page mixes both ("Şifre" field from Keycloak's `password` key is fine). Not overridden.
2. ~~sl~~ done (`dfedfdc`). Next **pl**, then **hr**. `sl` and `hr` are in the OpenSpec change (29 languages, task 9.9) and the registry since `832b2af`; `keycloak/i18n/required-base-keys.json` already lists the hr gaps (31 login, 6 e-mail).
3. **el, hu** (named by the user, ~60 login / 23 e-mail gaps).
4. Not named but Keycloak complete/nearly complete, ask the user before starting: cs, nl, sk, uk.
5. **Deferred** (large Keycloak gaps): fi, nb, lv, lt; then ko, sv, da, bg, he. `lv` and `lt` are **not** added to the registry unless the user asks again.

The gap counts above are Keycloak's own coverage; `i18n:check` also lists the PartyHub theme keys, which every language needs regardless.
- **Russian done** (`3ae0df3`, form of address **ты**, not вы). Terms: приостановка / обращение / апелляция.
- **Other languages:** uncommitted work in the working tree (catalogs, bundles, `docs/i18n/languages/*.json`). Each lacks the ~220 keys from the `main` merge (support, account deletion, admin devices, priorities, custom suspension lengths). Keycloak built-in gaps: he ~490 login + e-mail, bg ~500, nb ~320. Hindi shows how: copy the theme jar out of the container (`docker cp partyhub-keycloak-1:/opt/keycloak/lib/lib/main/org.keycloak.keycloak-themes-26.5.0.jar …`; the container has no `unzip`) and translate the English base texts in blocks of ~100 lines.
- **Merge helper:** export the English source of the missing keys into a flat `"ns:key": value` map, translate it, then merge it with a small script that sets the keys and reorders each file like `en` (Japanese did it this way; the scratchpad script is gone with the session).
- **Per-language routine:**
  1. Fill in until `npm run i18n:check -- --lang <code>` shows 0 findings.
  2. Check `doRegister` and make `registerTerms` name the button. Keycloak's own fr ("Enregistrement") and ro (ǎ/ş/ţ instead of ă/ș/ț) texts were overridden.
  3. Set `status: complete` and `review` in the registry.
  4. **Stash all other languages' files** (`git stash push -u -- <files>`), then `npm run i18n:generate`, then `keycloak-configure-i18n.sh --local`.
  5. Browser: Keycloak login, app at 390/1280 px, formats.
  6. Tests: `i18n:check`, `generate --check`, `lint:i18n`, `lint:css`, Node tests, `language-settings.cjs`, `login-theme-locale.cjs` (sometimes fails once, rerun), `./mvnw clean test`.
  7. Commit the language alone, run `generate.mjs --check` in a clean `git worktree`, push, then `git stash pop`.
- **Generated files pitfall:** `boot.generated.js` and the `?v=` stamps hash every catalog folder on disk. Only regenerate with the other languages stashed (see above).
- **Fixed along the way:**
  - `PartyCurrencyTest` failed whenever it ran in second :00, because `LocalDateTime.toString()` drops `:00`.
  - The scheduler is off in the test profile; `AccountCleanup` raced `AccountDeletionTest`.
  - `language-settings.cjs` picks an incomplete language from the registry.
  - Still open: `PartyCurrencyTest` run alone fails in its cleanup (FK on a shared location). It passes in the full suite.
- **Product decisions on 2026-12-15:**
  - Start page without a language link.
  - Settings page is one flag dropdown, called just "Language"; no region/format controls because they are not implemented in the UI.
  - Dev seed parties are relative to the seed day (this week and next).
  - The local DB parties were moved to 16.–27.12.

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
