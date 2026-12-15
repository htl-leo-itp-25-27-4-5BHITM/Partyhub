# Tasks

Work on the feature branch `carla/feat`; never push to `main` directly. Commit in Conventional Commits style. Before claiming any backend group done, run `./mvnw clean test`.

## 1. Tooling, registry and validator

- [x] 1.1 Add root `package.json`/`package-lock.json` (private; devDeps `i18next`, `flag-icons`, `eslint`, `eslint-plugin-i18next`, `stylelint`, `stylelint-plugin-logical-css`, `parse5`) and `.nvmrc`; verify `npm ci` succeeds on a clean checkout
- [x] 1.2 Add `npm run vendor` copying the pinned i18next UMD build and only the registry's flag SVGs + CSS into `META-INF/resources/vendor/`, with a `--check` mode; verify `npm run vendor -- --check` passes and fails after editing a vendored file
- [x] 1.3 Create `i18n/registry.json` with all 27 target languages (code, endonym, englishName, flag, dir, keycloak code, aliases, status), `en` complete and all others `incomplete`; verify a Node test asserts BCP-47 validity via `Intl.getCanonicalLocales`, unique codes, `dir` values and exactly `ar`/`he` as rtl
- [x] 1.4 Implement `scripts/i18n/generate.mjs` (registry.generated.js, Keycloak theme properties, `locale_<kc>` labels, realm JSON i18n fields, configure-script locale list, flag copies) with `--check`; verify a Node test that a registry change without regeneration makes `--check` fail
- [x] 1.5 Implement `scripts/i18n/check.mjs` (JSON validity, missing/extra/structural keys vs `en`, empty values, placeholder parity, CLDR plural categories via `Intl.PluralRules`, English copies with allowlist, TODO/FIXME/TBD markers, `.properties` with `{0}` placeholders, failing only for `complete` languages); verify with fixture-based `node --test scripts/tests/i18n-check.test.cjs` covering every rule incl. the Arabic plural and dropped-placeholder scenarios
- [x] 1.6 Wire CI in `.github/workflows/test.yml`: setup-node, `npm ci`, `vendor --check`, `i18n:generate --check`, `i18n:check` as blocking steps before Maven; verify on the PR that the steps run and a deliberately broken catalog fails the job
- [x] 1.7 Write `docs/i18n.md` (architecture, key convention, namespaces, adding a language, generator, validator, Keycloak re-diff on upgrade) and update AGENTS.md theme section; verify the "add a language" steps work by dry-running them for a test entry

## 2. Browser i18n runtime

- [x] 2.1 Implement `i18n/resolve.js` (pure detection: explicit → account → guest → navigator.languages exact/alias/base → en, returns `formatRegion`, complete-only, invalid tags dropped); verify `node --test` with the mandatory cases: de-AT→de, fr-FR→fr, [ja-JP, fr]→fr, [ja-JP]→en, saved `it` + browser de→it, plus pt-BR→pt-PT, zh-CN→zh-Hans, nn→nb, `../../admin` ignored
- [x] 2.2 Implement `i18n/boot.js` (synchronous: registry global, resolve, set `lang`/`dir`, `i18n-pending`, start catalog fetch via registry lookup only, storage keys `partyhub_locale_guest`/`partyhub_locale_cache` in try/catch); verify a Node VM test that an unknown stored locale triggers no fetch and that `dir="rtl"` is set for `he` synchronously
- [x] 2.3 Implement `i18n/i18n.js` (i18next init with `fallbackLng: 'en'`, `escapeValue: true`, missing-key logging in dev only, DOM binder for `data-i18n`/`data-i18n-attr` with attribute whitelist via `textContent`/`setAttribute`, `<title>`, `partyhub:languagechange`, `setLanguage()`, 2.5 s safety reveal, cross-tab `storage` sync); verify Node tests for fallback to English, markup-in-translation rendered as text, non-whitelisted attribute ignored
- [x] 2.4 Add the `i18n-pending` hide rule (injected by `boot.js`, because three pages do not load `global.css`) and include `boot.generated.js`/`i18n.js` on every page right after `theme-boot.js`, with generator-stamped `?v=` hashes; verify a Playwright check (`scripts/browser/i18n-boot.cjs`) that the first screenshot of a `he` page has `dir=rtl` and no English text

## 3. Regional formatting

- [x] 3.1 Implement `format.js` (date, time, dateTime, numericDate DMY/MDY/ISO, number, percent, currency with data-supplied code, relative, list, plural; `Intl.Locale` with region/hc/fw; cached formatters); verify `node --test` for de-AT vs en-US party date, 24 h override in `en`, ISO override in `de`, EUR fee for region US, Czech "in 3 days", cache reuse
- [x] 3.2 Add the ESLint `no-restricted-syntax` rule forbidding `toLocale*`/`new Intl.*` outside `format.js` (report mode until group 8 completes); verify the rule flags the current call sites in `index.js`, `profile.js`, `listPartys.js`

## 4. Backend: preferences, sync, codes, messages

- [x] 4.1 Add `V26__user_language_region.sql` (nullable `locale`, `format_region`, `date_format`, `time_format`, `number_region`, `week_start` on `user_settings`) and entity fields; verify `./mvnw clean test` and Hibernate schema validation pass
- [x] 4.2 Add `LocaleRegistry` (reads classpath `i18n/registry.json`, complete codes, KC code mapping) and `@SupportedLocale` constraint with message; verify unit tests for complete/incomplete/unknown/malformed values
- [x] 4.3 Add `GET/PUT /api/me/settings/language-region` (record DTO with `@Valid`, enums, `@Authenticated`, `@Transactional`, acting user from `CurrentUserResolver`); verify RestAssured tests: own read/write, default nulls, 400 with stable code on `xx` and incomplete locale with stored value unchanged, existing `PUT /api/me/settings` does not clear language fields
- [x] 4.4 Extend `KeycloakAccountService` with `updateLocale(keycloakId, locale)` (merge attributes, KC code from registry) called after commit; failures logged, not rolled back; verify unit test with a stubbed admin API incl. failure path, and a local check against docker Keycloak that the attribute is set
- [x] 4.5 Add `POST /api/me/settings/language-region/sync` (profile → token `locale` claim from validated JWT → guest locale from body → none; adopt only when profile NULL; mirror to KC when different); verify RestAssured tests for every branch incl. B' (profile `it`, claim `de` → stays `it`, mirror called once)
- [x] 4.6 Introduce `ErrorResponse {error, code, message, params?, fields?}`, move bean-validation messages to `ValidationMessages.properties` keys and replace `Map.of("error", "<sentence>")` sites with codes, keeping `error`/`message`; verify existing tests plus new tests asserting codes and that rejected values are not echoed; run `./run-http-tests.sh`
- [x] 4.7 Add `V27__notification_message_keys.sql` (`message_key`, `message_params` JSONB) and make every notification creator write key + params + English `message`; expose them in the API; verify tests for follow, follow-accepted, invitation, invitation-accepted, cancellation and system notifications
- [x] 4.8 Localize Qute e-mails and APNs push via the server bundle `i18n/server/messages_<code>.properties` (recipient's `user_settings.locale`, fallback `en`); verify tests rendering the invitation mail in `de` and `en` and include the bundles in `i18n:check`
- [x] 4.9 Document the new endpoints and error codes in `docs/openspec-baseline/api-contract-matrix.md` and add `api/language-region.http`; verify the http file passes via `./run-http-tests.sh`

## 5. Party currency

- [x] 5.1 Add `V28__party_fee_currency.sql` (`party.fee_currency VARCHAR(3) NOT NULL DEFAULT 'EUR'`) and `Party.feeCurrency`; verify `./mvnw clean test` passes and a test asserts existing parties read as `EUR` with unchanged fee
- [x] 5.2 Add optional `feeCurrency` with `@ValidCurrency` (message, ISO 4217 via `java.util.Currency`) and a fraction-digit check to `PartyCreateDto`; create without a currency stores `EUR`, update without one keeps the stored value; verify RestAssured tests for CHF create, USD edit, `XYZ`/`eur1` rejected, `500.5 JPY` rejected with stable codes, omitted currency on create and update, free filter with `0 USD`
- [x] 5.3 Expose `feeCurrency` in party responses and `InvitationDetailsDto` (`partyFeeCurrency`); dashboard/admin DTOs, notification params, e-mails and the ICS feed carry no fee, so nothing to add there; verify tests and `api/party-currency.http` assertions for the new field, plus `./run-http-tests.sh`
- [x] 5.4 Add the currency `.party-select` next to the fee in `addParty` (create and edit via `?partyId`): localized names via `Intl.DisplayNames`, pinned common currencies, `EUR` preselected on create, stored value on edit, input `step` from the currency's fraction digits; remove the hard-coded "(€)" label; verify Playwright create in CHF and edit EUR→USD
- [x] 5.5 Store `feeCurrency` in `party-drafts.js` (old drafts read as `EUR`); verify `scripts/tests/party-drafts.test.cjs` and `party-draft-store.test.cjs` cover a GBP draft round-trip and a legacy draft
- [x] 5.6 Switch every fee display to `partyhubFormat.currency(fee, feeCurrency)` (today only the home map cards and the profile party details show fees; list, details, drafts, dashboard and admin show none); verify a grep test finds no `€`/`"EUR"` literals in app JS and HTML outside `format.js` and the currency selector default
- [x] 5.7 Update `docs/openspec-baseline/api-contract-matrix.md` for `feeCurrency`; note V28 (non-null column with default, no deletion) in the PR description; verify the matrix entry matches `/q/openapi`

## 6. App: settings, persistence and login hand-off

- [x] 6.1 Add the "Language & Region" row to the App section of `settings/index.html` with endonym hint; verify Playwright: the row is visible and opens the sub-page
- [x] 6.2 Build `settings/language.html` + `language.js`: `.choice-list` radios from the registry (complete only) with `aria-hidden` flag and `lang`-tagged endonym, search filter with live count, format `.party-select`s, immediate apply, save to account or guest storage, rollback + translated toast on failure; verify Playwright keyboard-only selection of Svenska via search, screen-reader name/state via accessibility snapshot, failed save rollback, mobile and desktop widths
- [x] 6.3 Make `language.html` reachable without login and add the "Language: <endonym>" link to `register_login/start.html`, `login/login.html`, `register/register.html` with safe back navigation; verify Playwright guest flow: select Español, reload, still Spanish, nothing stored before the explicit choice
- [x] 6.4 Add per-account language/format cache alongside the theme cache and server reconciliation on load; verify Playwright two-account scenario (A `de`, B `fr`) on one browser
- [x] 6.5 Add `ui_locales` (registry KC code) to `login()`, re-auth and `register()` in `auth-service.js` without touching other params; call `/language-region/sync` with the guest choice in `handleCallback()` and apply the result; verify `src/test/js/auth-service.test.cjs` asserts `ui_locales=no` for `nb` and unchanged `state`/`nonce`/`code_challenge`/`redirect_uri`

## 7. Keycloak theme and realm

- [x] 7.1 Extract from the `quay.io/keycloak/keycloak:26.5.0` themes JAR the shipped login/email/account locales and the properties encoding; record results in `docs/i18n.md` and set registry `keycloak` codes accordingly; verify the documented list matches the JAR listing
- [x] 7.2 Verify against local Keycloak 26.5.0 the locale selector order (kc_locale, user attribute, ui_locales, cookie, Accept-Language) and that `kc_locale` updates the user attribute once the user is known and on registration; record in `docs/i18n.md`; if behaviour differs from design D8, update design and specs before continuing; render the hidden `locale` field in `register.ftl` so registration stores the page language
- [x] 7.3 Verify the `locale` claim is in ID and access tokens via the built-in `profile` scope for `frontend`; if not, add the mapper in `realm-dev.json`/`realm-staging.json` and the configure script; verify by decoding a real token from a demo-user login
- [x] 7.4 Override `login/template.ftl` from base 26.5.0 (header comment with base version): `lang`/`dir`, switcher from `locale.supported` only as `<details>` disclosure with flag `<img aria-hidden>`/`lang`-tagged labels/`aria-current`, top inline-end; add `locale-switcher.js` (arrow keys, Escape, focus return); verify `scripts/browser/login-theme-locale.cjs`: keyboard switch to Français, every link equals a Keycloak-supplied URL, no-JS mode works
- [x] 7.5 Add `locale-form-keep.js` (allowlisted username/email/firstName/lastName in sessionStorage, deleted after restore, never password/OTP); verify Playwright: switch language during registration keeps name/e-mail, clears passwords, sessionStorage empty afterwards, registration completes and returns to the app
- [x] 7.6 Move all literal text in `login.ftl`, `register.ftl`, `login-update-password.ftl` (e.g. "Discover & Share", `alt`, titles) and all e-mail templates (html + text, `lang`/`dir`) to message keys; create `keycloak/i18n/required-base-keys.txt` by script from used base templates; verify `i18n:check` covers login and email bundles and a grep-based test finds no literal text in templates
- [x] 7.7 Migrate `styles.css`/`divider.css` to logical properties with `--ph-*` tokens and mirror directional icons under `[dir=rtl]`; verify `lint:css` and an Arabic login screenshot with right-aligned form and switcher at the top left
- [x] 7.8 Generate realm i18n fields into `realm-dev.json`/`realm-staging.json` and add idempotent `scripts/keycloak-configure-i18n.sh` (`--local`, `--dry-run`); verify locally with `--local --dry-run` then `--local` (do not run against the cluster), and that a re-run changes nothing
- [x] 7.9 Extend `scripts/tests/login-theme.test.cjs` to cover the switcher markup and bundle presence for every registry language; verify `node --test` passes

## 8. App text migration and RTL

- [x] 8.1 Extract all English UI text into `en` catalogs by namespace with keys per convention (common, nav, enums, errors, a11y first); verify `i18n:check` passes for `en`
- [x] 8.2 Migrate shared files (`nav.js`, `global.css`-dependent markup, `settings-common.js`, `report-dialog.js`, `onboarding.js`, `party-social.js`, `route-guard.js`, `user-utils.js`, `auth/callback.html`, `suspended/`) to `data-i18n`/`t()` and re-render on language change; verify lint has no findings in these files and existing Node tests pass
- [x] 8.3 Migrate landing/home (`index.*`, `homepage/`), `listPartys/`, `advancedPartyInfos/` (incl. bring-along), `addParty/` (incl. flatpickr locale or native date input), `partyDrafts/` and their formatting to `format.js`; verify lint clean for these paths and Playwright smoke in `de`
- [x] 8.4 Migrate `profile/`, `followerList/`, `gallery/`, `notifications/` (render by `message_key` with fallback, remove German regex and "Abbrechen"), `dashboard/`, `admin/`; verify lint clean and Playwright smoke in `de` incl. a follow notification rendered from key
- [x] 8.5 Migrate `settings/*`, `register_login/*`, `editProfile/` and all `<title>`/meta/`aria-label`/`alt`/`placeholder`/`title` texts; map all enums and statuses through `enum.*` keys; translate API error codes via `error.*` with generic fallback; verify `check-html.mjs` reports zero findings for all 32 pages
- [x] 8.6 Migrate app CSS to logical properties, mirror directional icons (`[dir=rtl] .icon-directional`), add `<bdi>`/`dir="auto"`/`unicode-bidi: isolate` for usernames, e-mails, numbers, URLs and user content; verify `lint:css` clean and Playwright screenshots of home, party detail, settings and notifications in `ar` and `he`
- [x] 8.7 Switch `lint:i18n` and the formatting rule from report to error and add `lint:i18n`/`lint:css` as blocking CI steps; verify CI fails on a deliberately added literal toast text

## 9. Translations and review

- [x] 9.1 Create `docs/i18n/glossary.json` (party, host, guest, bring-along list, follow, invitation, inbox, gallery, draft, fee, currency, …) and `docs/i18n/style-guide.md` with the per-language form of address (German "du"); verify `i18n:check` validates glossary term usage for complete languages
- [x] 9.2 Translate and review `de` (app catalogs, Keycloak login/email bundles, Qute bundles) in "du" form; record `review: {by: "Claude", date}` and set `complete`; regenerate; verify `i18n:check` has zero findings for `de` and German appears in both switchers
- [ ] 9.3 Translate and review the Romance languages `fr`, `es`, `it`, `pt-PT`, `ro` in the same way; verify zero findings each and screenshots of the home and login pages per language
- [ ] 9.4 Translate and review the Germanic and Nordic languages `nl`, `sv`, `da`, `nb`, `fi`; verify zero findings each and that `nb` maps to Keycloak `no`
- [ ] 9.5 Translate and review the Slavic, Baltic-Balkan and other European languages `pl`, `cs`, `sk`, `hu`, `bg`, `el`, `tr`, `uk`, `ru` (check the `few`/`many` plurals); verify zero findings each and Czech/Polish/Russian plural samples in Node tests
- [ ] 9.6 Translate and review the RTL languages `ar` (all six plural categories) and `he`, gender-neutral; verify zero findings and RTL screenshots of home, party detail, settings, notifications and Keycloak login
- [ ] 9.7 Translate and review the Asian languages `zh-Hans`, `ja`, `ko`, `hi`; verify zero findings, that `zh-Hans` reaches Keycloak as `zh-Hans`, and that no text overflows in screenshots of the settings and login pages
- [ ] 9.8 Run a cross-language consistency pass (glossary terms, form of address, brand-name allowlist, natural phrasing of short UI labels) and record it in `docs/i18n.md`; verify `i18n:check` reports zero findings for all 29 languages and all appear in both switchers
- [ ] 9.9 Add `sl` (Slovenščina, flag `si`) and `hr` (Hrvatski, flag `hr`) to the registry as `incomplete` with glossary stems and T-form (`ti`) in `docs/i18n/languages/`; translate and review both in the same way (sl plurals `one two few other`, hr `one few other`); verify zero findings each and screenshots of the home and login pages

## 10. Integration verification

- [ ] 10.1 Add `scripts/browser/i18n-sync.cjs` (real Keycloak login with demo users, no `X-User-Id`) implementing scenarios A, B, B', C, D, guest-choice-adopted and guest-choice-ignored; add it to `scripts/browser/package.json` test script; verify it passes locally and in CI
- [ ] 10.2 Run the full suite: `./mvnw clean test`, `node --test scripts/tests/*.test.cjs src/test/js/*.test.cjs`, `./run-http-tests.sh`, `npm --prefix scripts/browser test`, `npm run i18n:check`, `npm run lint:i18n`, `npm run lint:css`; verify all green and record results in the PR
- [ ] 10.3 Security review per `docs/security-hardening.md`: OIDC parameters unchanged, locale whitelist on every input path, no HTML from translations, storage contains no personal data; verify with the Playwright security checks and note the results (and the V26/V27/V28 migrations, no DROP/raw SQL) in the PR description
- [ ] 10.4 Prepare the production cutover note for maintainers (deploy, then `scripts/keycloak-configure-i18n.sh --dry-run`, then apply; rollback steps); verify the note is in the PR and `docs/i18n.md`
