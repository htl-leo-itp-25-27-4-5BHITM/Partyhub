# Design

## Context

See proposal.md (Why). The specs in `specs/` define the required behaviour. This document records the current state found by analysing the repository (13 Dec 2026, `main` @ `b485c6b`) and the decisions built on it.

### Ist-Zustand (Current State)

**Frontend framework, build, rendering**
- No framework and no build tool. The browser app is a **multi-page application (MPA)** of 32 static HTML pages with classic `<script defer>` files (about 13.8k lines of JS, about 8k lines of CSS) in `src/main/resources/META-INF/resources/` and served by Quarkus as static resources. Rendering is client-side DOM manipulation (`textContent`, 38 `innerHTML` sites with `escapeHtml`). There is no SSR or SSG and no client-side router: each navigation is a full page load.
- No root `package.json`. Node exists only for tests: `api/package.json` (httpyac) and `scripts/browser/package.json` (Playwright). Third-party browser libraries are loaded from CDNs (`unpkg` Leaflet, `jsdelivr` flatpickr in `addParty`).
- Cache busting uses hand-set `?v=` query strings.
- `theme-boot.js` is a synchronous first script in every `<head>` that applies the cached appearance before first paint. This is the pattern for the language boot.

**Existing i18n approaches and leftovers**
- No i18n library, catalogs or `data-i18n` bindings. All 32 pages are `<html lang="en">` with literal English text.
- Formatting is scattered and hard-coded: `Intl.DateTimeFormat("de-AT")`, `toLocaleDateString("de-DE" | "en-US" | "en-GB")`, `Intl.NumberFormat("de-AT", {currency:"EUR"})` and `toLocaleString([])` in `index.js`, `profile.js`, `listPartys.js`, `advancedPartyInfos.js`, `notifications.js`, `dashboard.js`, `gallery.js`, `admin.js`, `settings/email.js`, `onboarding.js`, `partyDrafts.js` and `suspended.js`. Some lists mix English weekday names with German date order.
- **German leftovers**: `notifications.html` ("Abbrechen"), `notifications.js` default `cancelLabel = "Abbrechen"`, and a regex that parses the backend sentence `… hat deine Einladung zur Party "…" angenommen`. Backend notification text is therefore parsed in the frontend, which is fragile and impossible to translate.
- The Keycloak theme has only `messages_en.properties` (login: 12 custom keys, e-mail: 1 key). The e-mail templates contain literal English HTML.
- Backend: notifications are persisted as **finished English sentences** (`notification.message`, e.g. `displayName + " follows you now."`). The welcome, invitation, cancellation, digest and update e-mails (Qute, `templates/emails/*`) and APNs push (`"PartyHub Update"`) are English-only. API errors are inconsistent: `InputExceptionMappers` returns `{"error":"invalid_input","message":…}`, while `PartyResource` returns `{"error":"<English sentence>"}`.

**Settings component**
- Path: `settings/` with overview `settings/index.html` + `index.js`, shared `settings-common.js` (`window.settings.ready()`, `toast`) and `settings.css`. There is one sub-page per category: `appearance`, `profile`, `email`, `password`, `notifications`, `privacy`, `blocked`, `share`, `confirm-name`, `email-confirm`. The calendar section is inline in the overview.
- Overview sections: **Account** (profile, e-mail, password), **App** (appearance, notifications), **Party calendar**, **Privacy**, **More**. Rows are `a.settings-row` with `.row-icon`, `.row-title`, `.row-hint` and `.row-chevron`.
- Design-system components (`design-system.css`, `settings.css`): `.settings-card`, `.settings-row`, `.choice-list` / `.choice` (radio list used by Appearance), `.form-group`, `.party-select` + `.select-wrap`, `.settings-btn`, `.field-hint`, `.visually-hidden` and toasts. There is no combobox or listbox component.
- All settings pages carry `data-auth-required` (`route-guard.js`). **Guests cannot reach settings.** See decision D6.

**User profile**
- Data model: `users` (`User.java`: username, displayName, email, biography, gender, birthDate, privacy…) and the separate account preferences table **`user_settings`** (`UserSettings.java`: `user_id` PK, `theme`, `updated_at`), created in `V12__settings_privacy_blocking.sql`. A missing row means defaults.
- API: `GET/PUT /api/me/settings` (`UserSettingsResource`, `@Authenticated`, acting user from `CurrentUserResolver`). The DTO is `UserSettingsDto(theme)` with full-replace semantics. The latest migration is `V25__admin_moderation.sql`, so the next free numbers are V26 and V27.
- The backend can write Keycloak users through `KeycloakAccountService` (confidential client `partyhub-backend-admin`, manage-users: `updateEmail`, `setEnabled`, `logoutSessions`). It has no locale or attribute support yet.

**Keycloak**
- Version **26.5.0** (`Dockerfile.keycloak`). The custom Google authenticator is built into the image.
- Theme type: **classic FreeMarker theme** `keycloak/themes/partyhub/`, not keycloak.v2 and not Keycloakify.
  - `login/`: `parent=base`. Custom templates: `login.ftl`, `register.ftl`, `login-update-password.ftl`. All other pages (reset credentials, verify e-mail, OTP, update profile, logout confirm, error, info, …) come from `base`. Custom templates use `layout.registrationLayout` from base `template.ftl`, which is not overridden yet. `resources/js/theme.js` applies appearance from the `partyhub_theme` cookie, and `password-rules.js` drives the password rules. The CSS is in `styles.css` and `divider.css`. The images are the logo and the Google mark.
  - `email/`: `parent=base`. Templates `email-verification`, `password-reset`, `event-update_password` (html + text) with literal English. `messages_en.properties` contains only `eventUpdatePasswordSubject`.
  - **Account theme**: not customized. `accountTheme` is unset, so Keycloak's default account console (already localized by Keycloak) is used. The app does its own account settings and uses `kc_action` for password changes.
  - The theme is selected globally through `KC_SPI_THEME_DEFAULT=partyhub` (docker-compose, `k8s/keycloak.yaml`). `loginTheme` is not set in the realm.
- **Realm configuration sources**: `keycloak/realm-dev.json` (local import, mounted by docker-compose) and `keycloak/realm-staging.json` (copied into the image, imported only when the realm does not exist). The **production realm already exists**, so file changes do not reach it. Existing realms are changed by idempotent `kcadm` scripts (`scripts/keycloak-configure-settings.sh`, `--local`/`--dry-run`) or the Admin Console. Neither realm file sets `internationalizationEnabled`, `supportedLocales` or `defaultLocale`. Neither defines `clientScopes`, so Keycloak's built-in `profile` scope, which includes the `locale` mapper by default, applies. The `frontend` client requests `scope=openid profile email`.
- Bundled Keycloak translations were verified in task 7.1 (list in `docs/i18n.md`): `bg`, `he` and `hi` are not shipped (e-mail also not `ko`), `pt` is European Portuguese, Chinese is `zh_Hans`, and many shipped languages are partial (`no` lacks 302 of 491 login keys).

**How the app starts login**
- Hand-written OIDC Authorization Code + PKCE in `auth-service.js`, without `keycloak-js` (the spec forbids it) and without `oidc-client-ts`. `login()`, `register()` (`/registrations` endpoint) and re-auth via `prompt`/`max_age`/`kc_action` build the authorize URL with `URLSearchParams`. The callback is `auth/callback.html`. Tokens live in `sessionStorage`. The issuer comes from `/api/config/public`.

**CSS approach and test stack**
- Plain global CSS files per page plus `global.css`, `design-system.css` and `theme-light.css` with `--ph-*` tokens. No Tailwind, CSS modules, SCSS or CSS-in-JS. About 84 physical `left`/`right` declarations exist in app CSS and 9 in the Keycloak theme. Only 10 logical properties are in use.
- Tests: JUnit 5 + RestAssured on H2 (`./mvnw clean test`), Node `node --test` unit tests (`scripts/tests/*.test.cjs`, `src/test/js/*.test.cjs`, JSDOM-free and VM-based), httpyac API tests (`api/*.http`) and Playwright browser regressions (`scripts/browser/*.cjs`). These run in CI against docker-compose Keycloak with real logins. CI is `.github/workflows/test.yml`. A push to `main` deploys.

**Deviations from the prompt's assumptions**
1. There is no SPA framework, bundler or component system. Library choice and lint rules must fit a vanilla-JS MPA (D1, D3, D11).
2. Guests cannot open settings today, but guest persistence needs a selection UI. **Resolved**: the language can be changed before login (D6).
3. Party fees have **no currency field** (`Party.fee` is a `Double` in table `party`). EUR is implied by hard-coded `€` labels and formatting. **Resolved**: the currency becomes host-selectable (D13).
4. Notifications are stored as English text, and the frontend parses German text. Translating them requires a data-model change (D9).
5. The iOS app (`PartyHubiOS/`) has its own strings. **Resolved**: iOS is not touched by this change. All backend changes stay backward compatible with it: additive response fields and optional input fields.
6. Keycloak's native locale priority puts an on-page selection (`kc_locale`) above the stored user attribute, not below it as the prompt orders. See D8.

## Goals / Non-Goals

**Goals:**
- One i18n runtime, a registry-generated configuration everywhere, and zero hard-coded UI text enforced by CI.
- No change to OIDC security properties (redirect URIs, state, nonce, PKCE) and no custom Keycloak SPI.
- Backward-compatible API for the iOS client.

**Non-Goals:**
- Introducing a bundler or framework. Localized URLs: the MPA has no SSR or SEO requirement, so language prefixes give no benefit.
- Translating the Keycloak admin or account consoles (Keycloak-owned). Any change to the iOS app.
- Retro-translating notifications stored before the migration.

## Decisions

### D1 – Library: i18next (core only), vendored
**Choice**: `i18next` core (framework-agnostic), pinned in a new root `package.json`. Its UMD build is copied by `npm run vendor` into `META-INF/resources/vendor/i18next/` and committed. CI verifies the copy matches the lockfile version.
**Why**: It is the most established framework-independent JS i18n library. It natively supports interpolation, CLDR plurals via `Intl.PluralRules` (JSON v4 `_zero/_one/_two/_few/_many/_other`), context (`_male`, `_short`), namespaces, `fallbackLng`, `missingKeyHandler`, `escapeValue` and a language-changed event. These cover the spec without custom code.
**Alternatives**: *FormatJS/intl-messageformat* (ICU syntax is powerful but has no runtime for namespaces, fallback or loading, so we would build one). *Fluent* (small ecosystem, unfamiliar to translators). *vue-i18n/react-i18next/Transloco* need their frameworks. *A custom mini-library* violates "established library". *CDN loading* like Leaflet is rejected because i18n is boot-critical and must load same-origin, pinned and offline-cacheable.
We do not use `i18next-http-backend`. A 30-line loader fetches catalog URLs only from the registry (security, D12) and loads exactly `en` plus the active language.

### D2 – Registry, catalogs and generation
- **Registry (authored)**: `src/main/resources/META-INF/resources/i18n/registry.json`. Entries look like `{code, endonym, englishName, flag, dir, keycloak?, aliases?, status, review?: {by, date}}`, e.g. `{"code":"nb","flag":"no","keycloak":"no","aliases":["no","nn"]}` and `{"code":"pt-PT","keycloak":"pt","aliases":["pt"]}`. The file is on the classpath, so the **backend reads the same file** for its whitelist.
- **Catalogs**: `i18n/locales/<code>/<namespace>.json`. Namespaces are `common` (nav, buttons, errors, enums, a11y) plus one per area (`home`, `parties`, `party`, `addParty`, `profile`, `settings`, `notifications`, `gallery`, `dashboard`, `admin`, `auth`, `onboarding`). A page loads `common` + its own namespaces.
- **Key convention** (documented in `docs/i18n.md`): `<area>.<component>.<element>[.<state>]`, lower camelCase segments, e.g. `settings.language.automaticHint`, `party.card.guestCount_one`. Enums: `enum.<enumName>.<VALUE>`. Errors: `error.<code>`.
- **Generator** `scripts/i18n/generate.mjs` produces: `i18n/boot.generated.js` (the registry global concatenated with `resolve.js` and `boot.js`, so each page makes one synchronous request); Keycloak `theme.properties` keys (`locales=…`, `partyhubFlag_<kc>=…`, `partyhubRtl=ar,he`); `locale_<kc>=<endonym>` lines in every login bundle; the `internationalizationEnabled/supportedLocales/defaultLocale` fields in `realm-dev.json` and `realm-staging.json`; the locale list in `scripts/keycloak-configure-i18n.sh`; and the flag SVG copies. `--check` mode fails CI on drift. Generated files carry a "generated — do not edit" header.

### D3 – Page binding and flicker-free boot
- HTML text is bound with `data-i18n="key"` (sets `textContent`) and `data-i18n-attr="aria-label:key;placeholder:key"` (whitelisted attributes: `aria-label`, `aria-description`, `title`, `alt`, `placeholder`, `content` on meta). `<title>` uses `data-i18n` too. HTML pages keep **no literal UI text**. `<noscript>` is exempt and stays English.
- `i18n/boot.js` is a new synchronous script, loaded through `boot.generated.js` right after `theme-boot.js`. Pages name their catalog namespaces on the root element (`<html data-i18n-ns="settings">`), since the boot runs before the rest of `<head>` is parsed. It reads the registry global, resolves the language synchronously (D5), sets `<html lang dir>`, adds `class="i18n-pending"` (CSS: `visibility:hidden` on body), and starts `fetch` for `en` + active catalogs. `<link rel="preload">` is not possible because the language is only known at runtime.
- `i18n/i18n.js` (deferred) initializes i18next with the loaded resources, translates the DOM, removes `i18n-pending`, and exposes `window.partyhubI18n` (`t`, `ready()`, `setLanguage()`, `onChange()`) plus a `partyhub:languagechange` event. A 2.5 s safety timeout reveals the page in English if catalogs fail.
- Scripts that render dynamic content call `t()` and re-render on `partyhub:languagechange`. Other open tabs pick up changes via the `storage` event (guest) or at their next load (account cache).
- Catalog URLs carry a content-hash version from the generator for long-lived HTTP caching.

### D4 – Formatting module
`format.js` exposes `partyhubFormat.{date, time, dateTime, numericDate, number, percent, currency(amount, currencyCode), relative, list, plural}`. The formatting locale is built with `Intl.Locale(language, {region, hourCycle, …})` from the translation language plus region and preferences. Formatters are cached in a `Map` keyed by locale and options. Explicit numeric date formats (DMY/MDY/ISO) are assembled from `formatToParts` numeric parts with fixed separators. Spelled-out dates always follow the locale. First day of week uses the `fw` Unicode extension and feeds flatpickr and calendars. The number format preference is a region code whose `Intl.NumberFormat` separators are used. All listed call sites are migrated, and a lint rule (D11) forbids new direct `toLocale*`/`new Intl.*` calls outside `format.js`.

### D5 – Detection algorithm
A pure function `resolveLocale({explicit, account, guest, navigatorLanguages, registry})` lives in `i18n/resolve.js` and is shared by boot and tests (Node `node --test`). Order: explicit → account → guest → each browser tag (exact → alias → base subtag → registry entry whose base matches, e.g. `pt-BR`→`pt-PT`) → `en`. Only `complete` entries match. All inputs are canonicalized with `Intl.getCanonicalLocales` inside try/catch, and invalid tags are dropped. The browser's region (`de-AT` → `AT`) is returned separately as `formatRegion`. Storage keys:
- `partyhub_locale_guest` → `{locale, prefs}`, written only on explicit selection.
- `partyhub_locale_cache` → `{userId, locale, prefs}`, mirroring `partyhub_theme` (per-account cache for the first paint, overwritten by the server value).
For a signed-in page load, "account" is the cache; the server value replaces it once loaded (user-settings spec).

### D6 – Settings integration and guest access
- A new row "Language & Region" in the overview's **App** section and a new sub-page `settings/language.html` + `language.js` (one sub-page per category, as Appearance does). This is a category of the existing settings component, not a new settings page or menu. **Revised 2026-12-15 by the product owner:** the row and the page are called just "Language" (translated per language), since no regional format controls are offered.
- The language picker is a single `<details>` dropdown modelled on the login theme switcher (`.language-menu`, flag-icons SVG flag + `lang`-tagged endonym per option, `aria-current` on the current one; `language.js` adds arrow-key/Escape handling and closes on outside click). Options are buttons; "Automatic" comes first and names the detected language. **Revised 2026-12-15 by the product owner:** the earlier radio list with search field and the format selects looked too heavy; the page now has only this dropdown. Format preferences stay stored and honoured (API, `format.js`) but have no UI; they default to Automatic.
- **Guest access (as built)**: `register_login/start.html` is only a redirect to `/index.html` and `register_login/register/register.html` has an empty body, so the "Language: <endonym>" link sits on `index.html` (the guest start) and `register_login/login/login.html`. The back control uses `?return=` (same-origin path check) and falls back to the settings overview when signed in, else `/index.html`. The page lists "Automatic" (detection) above the complete languages; signed-in pages reload the account setting once per page, like the theme.
- **Guest access**: `language.html` omits `data-auth-required`. The login/register app pages get a text link "Language: <endonym>" to it, with a back link to the referrer (same-origin, safe path check as `safeReturnPath`). **Revised 2026-12-15 by the product owner:** the start page (`index.html`) no longer shows the link (it looked out of place); guests there get the detected language, and the Keycloak login offers its own switcher.
- Flags come from `flag-icons` (MIT) SVGs, vendored for the registry flags only (`vendor/flag-icons/4x3/<cc>.svg` + CSS). The generator copies the same SVGs to `keycloak/themes/partyhub/login/resources/flags/`.

### D7 – Persistence and single source of truth
- **SSOT = PartyHub account (`user_settings`)**. Reasons: the app already treats `user_settings` as the authority for preferences (user-settings spec); the format preferences have no Keycloak home; and the backend controls validation and auditing.
- `V26__user_language_region.sql` adds nullable `locale VARCHAR(16)`, `format_region VARCHAR(2)`, `date_format VARCHAR(8)`, `time_format VARCHAR(8)`, `number_region VARCHAR(2)` and `week_start VARCHAR(8)` to `user_settings`. NULL means Automatic. The migration contains no DROP and no data deletion.
- Endpoints (separate from `PUT /api/me/settings`, which keeps its full-replace contract and does not clobber the new fields when the theme or iOS client saves):
  - `GET /api/me/settings/language-region` → `{locale|null, formatRegion, dateFormat, timeFormat, numberRegion, weekStart}`
  - `PUT /api/me/settings/language-region` (`@Authenticated @Transactional @Valid` record DTO, `@SupportedLocale` constraint reading the registry, enums for formats). After commit, the backend mirrors `locale` to Keycloak.
  - `POST /api/me/settings/language-region/sync` with body `{guestLocale?}`. The reconciliation (locale-sync spec) reads the `locale` claim from the **validated JWT** (never from the body) and returns the effective settings.
- **Write directions**:

  | # | Writer | Target | When |
  |---|--------|--------|------|
  | a | App (settings) | `user_settings` | explicit user change |
  | b | Backend | KC attribute `locale` | after (a), and in sync when it differs |
  | c | Keycloak | KC attribute `locale` | registration, from the page language (hidden `locale` field) |
  | d | Backend (sync) | `user_settings.locale` | only if NULL: from claim, else from guest choice |
  | e | App | `localStorage` | guest explicit choice and per-account cache |

  No other writer exists. The loop is bounded: (b) writes only on difference, and (d) only on NULL.
- The Keycloak write uses `GET` + `PUT /admin/realms/partyhub/users/{id}` with the attribute map merged (Keycloak 26's user profile treats `locale` as a managed attribute when internationalization is on). It runs after the DB transaction commits. Failures are logged and retried at the next sync.

### D8 – Keycloak priority and locale updater (native behaviour)
We use Keycloak's built-in `DefaultLocaleSelectorProvider` without a custom SPI. For 26.x its order is expected to be: `kc_locale` (on-page choice) → user attribute → `ui_locales` → `KEYCLOAK_LOCALE` cookie → `Accept-Language` → realm default. This differs from the prompt only in that an explicit on-page click beats the stored attribute. That matches "a manual choice is never overridden" and avoids a provider SPI. **As verified in task 7.2:** the order holds, with the `KEYCLOAK_LOCALE` cookie below `ui_locales`. A `kc_locale` choice during login does **not** update the user attribute in 26.5.0; it only affects the current flow and the cookie. On registration the attribute comes from a hidden `locale` form field that base `user-profile-commons.ftl` fills with the page language, so our `register.ftl` renders the same field. Write direction (c) is therefore registration only. A login-page choice therefore stays on the auth pages of that flow (confirmed by the product owner on 14 Dec 2026, locale-sync scenario B); the user changes the app language in Language & Region. A registration-page choice reaches the new account through the token claim (scenario B2). The E2E tests lock this in.
The `locale` claim comes from the built-in `profile` scope's `locale` mapper. Task 7.3 verifies it is present in both the ID token and the access token, because the backend reads the access token.

### D9 – Backend messages
- **Errors**: every error body is `{error, code, message}` (helper `ApiError`), validation errors add `fields: [{field, code}]`. `error` keeps its previous value for the iOS app: where it used to be an English sentence it still is, and `code` carries the stable identifier (`party_not_found`, `range_invalid`, …). A field code is the violated constraint's annotation name in snake case (`not_blank`, `pattern`, `supported_locale`); `field` is only the request-body property name. Constraint `message` texts are never returned, so they stay in English in the DTOs instead of moving to `ValidationMessages.properties`. Framework 400s without a body (e.g. truncated JSON) get the generic `invalid_input`. Rejected values are never echoed.
- **Notifications**: `V27__notification_message_keys.sql` adds nullable `message_key VARCHAR(80)` and `message_params TEXT` (a JSON object of strings written through a JPA converter with its own plain `ObjectMapper`; a Hibernate JSON column would reuse the customized REST `ObjectMapper`, which Quarkus refuses). Keys live under `notifications.*`; parameters carry user text as is (`actor`, `party`, `item`, `label`, `adminMessage`) and enums as codes (`category`) that the app translates via `enum.*`. Every creator writes the key and params and still fills `message` with English text (for iOS and old clients). The API returns all three. The web app renders by key when present and falls back to `message`. This removes the German regex parsing.
- **E-mails/push**: one server bundle per language, `src/main/resources/i18n/server/messages_<code>.properties` (UTF-8, app codes, named `{placeholders}`), read by `ServerMessages` for every complete registry language with English fallback per key. The recipient's language is `user_settings.locale` when complete, otherwise English. Qute templates read texts as `{t.get('key')}`; placeholders are filled before Qute escapes the sentence, so user values stay escaped. Notification e-mails render the notification's key and parameters; notifications without a key keep their stored English text. A plain properties bundle (instead of Qute `@MessageBundle`) keeps one file per language for the validator and the "add a language" steps. The bundles are checked by the same validator (D11) as Keycloak properties.

### D10 – Keycloak theme changes
- Override `template.ftl` in `partyhub/login`, copied from `base` 26.5.0 and minimally changed. It sets `<html lang="${locale.currentLanguageTag}" dir>` from the `partyhubRtl` property (or `locale.rtl` if 26.5 provides it). It renders the switcher **only from `locale.supported`** (`l.url`, `l.languageTag`, label from `locale_<tag>`). The markup is a `<details>`/`<summary>` disclosure (works without JS) with a `<ul>` of links (`lang`, `hreflang`, `aria-current="true"` on the current one), top inline-end. `resources/js/locale-switcher.js` upgrades it with arrow-key navigation, Escape to close and focus return.
- `resources/js/locale-form-keep.js`: on a switcher click, it saves a whitelist of fields (`username`, `email`, `firstName`, `lastName`) to `sessionStorage['partyhub_kc_form']` and restores them on the next page load, deleting the entry immediately. Fields of `type=password`, `otp`, `totp` and `*code*` are excluded by explicit allowlist and type check.
- Bundles: `login/messages/messages_<kc>.properties` and `email/messages/messages_<kc>.properties` per registry language, UTF-8 (Keycloak ≥ 21 reads theme properties as UTF-8; task 7.1 verifies this). The bundles hold all custom keys plus every built-in key the rendered templates use that Keycloak's own bundle for that language lacks (whole languages for `bg`, `he`, `hi`; gaps for partial ones such as `no`, `da`, `fi`). That list is extracted by script (`npm run i18n:keycloak-keys`) and stored as `keycloak/i18n/required-base-keys.json`. **As built (task 7.6):** it contains every key of the base login and e-mail bundles with its English text plus, per Keycloak code, the keys Keycloak does not translate. A template-only scan would miss texts emitted by Keycloak's Java code (errors, subjects, `advancedMsg` labels such as `accountUnusable` or `linkExpirationFormatter.*`). JSON instead of `.txt`, because the validator needs the English text for placeholder checks.
- E-mail templates: all literal text moves to keys and `<html lang dir>` comes from the locale. The theme CSS moves to logical properties and reuses `--ph-*` tokens (project rule).
- `scripts/keycloak-configure-i18n.sh` (`--local`, `--dry-run`, idempotent, like `keycloak-configure-settings.sh`) sets the realm i18n fields for existing realms. It is **run manually** by a maintainer for production after review, never from CI.

### D11 – Quality tooling (root `package.json`)
- `npm run i18n:check` → `scripts/i18n/check.mjs` implements every rule of the translation-quality spec for JSON and `.properties`. Plural requirements come from `new Intl.PluralRules(locale).resolvedOptions().pluralCategories`. It enforces the allowlist at `i18n/untranslated-allowlist.json` and checks registry status. It exits non-zero only for `complete` languages and prints a report for the others.
- `npm run lint:i18n` → ESLint flat config with `eslint-plugin-i18next` `no-literal-string` (mode `all`, with documented `callees`/`words` exclusions for DOM APIs, selectors and events) plus `no-restricted-syntax` against `toLocale*`/`new Intl.*` outside `format.js`. HTML is linted by `scripts/i18n/check-html.mjs` (parse5): literal text nodes or text attributes without `data-i18n`/`data-i18n-attr` fail.
- `npm run lint:css` → stylelint with `stylelint-plugin-logical-css` (`use-logical-properties-and-values`) on app and theme CSS.
  **As built (task 8.6):** the app CSS was converted with stylelint's autofix (physical sizes, insets, margins/paddings/borders, `text-align` and `vw`/`vh` units included) and then reviewed by hand. Two patterns keep physical properties behind a reasoned `stylelint-disable-next-line`: centring with `left: 50%` + `translateX(-50%)` (a logical start would drift in RTL) and down arrows drawn from two rotated borders. The settings switch knob moves with `translateX(-20px)` under `[dir="rtl"]`. Directional icons use `.icon-directional` mirrored with the `scale` property (not `transform`, so it composes with an expanded arrow's rotation), and arrow-key navigation follows the visual order. Bidi isolation is central: `partyhubI18n.t()` wraps interpolated string values in FSI…PDI, and name/user-text elements plus free-text inputs use `unicode-bidi: plaintext` (CSS for `dir="auto"`) instead of per-element `<bdi>` markup.
  **As built (task 8.7):** `lint:i18n` runs ESLint at error level and `check-html.mjs --strict`; both lints are blocking CI steps after `i18n:check`.
- `docs/i18n/glossary.json` (term → translation per language) and `docs/i18n/style-guide.md` (form of address per language). The default address forms are informal (T-form) for social-app convention in de, es, it, nl, pl, cs, sk, hu, ro, bg, el, tr, uk, ru, sv, da, nb, fi, sl, hr; `vous` for fr; neutral or `você`-free impersonal forms for pt-PT; polite style for ja (です/ます) and ko (해요체); 你 for zh-Hans; आप for hi; gender-neutral phrasing for ar and he. German uses **"du"** (confirmed by the product owner: it suits the audience better and matches the existing wording "deine Einladung").
- CI (`test.yml`): `actions/setup-node`, `npm ci`, then `i18n:generate --check`, `i18n:check`, `lint:i18n`, `lint:css` and the Node unit tests, all before Maven. Playwright i18n E2E runs in the existing browser-regression step.

### D12 – Security
- Locale whitelist everywhere: browser (`resolve.js`), backend (`@SupportedLocale` from the classpath registry) and Keycloak (only `supportedLocales`). `ui_locales` is set from the registry's `keycloak` code, never from raw input.
- The catalog loader maps code → URL through a registry lookup table. A value missing from the table produces no request.
- i18next is initialized with `escapeValue: true`, so a direct `i18next.t` result is HTML-escaped. The app API `partyhubI18n.t()` is only for text sinks (`textContent`, `.value`, `setAttribute`) and turns escaping off per call; otherwise a display name like `Tom & Jerry` would show as `Tom &amp; Jerry`. The DOM binder writes `textContent` only, and the hard-coded-text lint forbids translations in `innerHTML`. Rich text (links in sentences) uses split keys (`before`/`link`/`after`) rendered as separate text nodes, so no translation becomes HTML. In Keycloak, `kcSanitize(msg(...))?no_esc` stays limited to the existing `registerTerms` key and is not extended.
- No changes to redirect URIs, `state`, `nonce` or PKCE handling. `ui_locales` is appended to the existing `URLSearchParams`. Storage holds only locale and format preferences.

### D13 – Host-selectable party currency
- `V28__party_fee_currency.sql`: `ALTER TABLE party ADD COLUMN fee_currency VARCHAR(3) NOT NULL DEFAULT 'EUR'`. Existing rows get `EUR` through the column default; no data is deleted or rewritten otherwise. The entity field is `feeCurrency`.
- `PartyCreateDto` gains an optional `feeCurrency` with a `@ValidCurrency` constraint (with `message`): uppercase 3 letters present in `java.util.Currency.getAvailableCurrencies()`. A class-level check that the fee's scale does not exceed `Currency.getDefaultFractionDigits()` returns a field error with a stable code. Create without a currency stores `EUR`; update without one keeps the stored value (the iOS app sends none). Responses (`Party` JSON, `InvitationDetailsDto`, dashboard and admin DTOs, notification params) add `feeCurrency`.
- Free-fee filtering stays `fee IS NULL OR fee = 0`, independent of currency. Fee range limits (0–99,999.99) stay as specified and apply to the numeric amount in any currency.
- UI: `addParty` (used for both create and edit via `?partyId`) replaces the hard-coded "Entry fee (€)" label with the fee input plus a `.party-select` currency selector. Options come from `Intl.supportedValuesOf('currency')` with names via `Intl.DisplayNames(locale, {type:'currency'})`. Common currencies are pinned on top (EUR, USD, GBP, CHF, PLN, CZK, HUF, RON, BGN, SEK, DKK, NOK, TRY, UAH, JPY, CNY, KRW, INR, ILS, SAR), followed by the rest alphabetically by localized name. The input `step` follows the currency's fraction digits (`Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`). `party-drafts.js` stores `feeCurrency`; drafts without it read as `EUR`.
- Every fee display goes through `partyhubFormat.currency(fee, party.feeCurrency)` (D4). The ICS calendar feed and server e-mails format the fee with the party currency in the recipient's locale.

## Risks / Trade-offs

- [Translation volume: about 1,500 keys × 28 languages plus Keycloak and server bundles] → All 28 languages are translated and reviewed within this change, in batches by language family (task group 9). Each language goes `complete` only after the validator passes and the review (meaning, glossary, form of address, plurals, natural phrasing) is recorded in the registry (`review: {by, date}`).
- [The review is done by Claude, not by native speakers] → This was accepted by the product owner. Mitigations: the glossary and style guide, the validator, RTL and plural screenshots for `ar`/`he`, and an explicit "report a translation issue" path in `docs/i18n.md` so native speakers can file corrections later.
- [Fee limits are currency-agnostic (99,999.99 JPY is small)] → Accepted for now and documented. Per-currency limits can come later without changing the data model.
- [Hiding the body until catalogs load adds latency on slow networks] → Small per-page namespaces, HTTP caching with hashed versions, `en` fetched in parallel, and a 2.5 s safety reveal.
- [A big-bang rewrite of 32 pages and 14k lines of JS] → Migrate page by page behind the lint rule in "report" mode, then switch it to "error" once each area is done (task group 8). The E2E suite guards behaviour.
- [Keycloak behaviour differs from the documented 26.x behaviour] → Verification tasks 7.1–7.3 come before theme work. The E2E scenarios A–D pin the behaviour.
- [Overriding base `template.ftl` couples the theme to the 26.5 markup] → Keep the diff minimal, record the base version in a header comment, and re-diff on Keycloak upgrades (documented in `docs/i18n.md`).
- [The production realm needs a manual script run] → The script is idempotent with `--dry-run`. The cutover step is in the migration plan, and until it runs the theme falls back to English.
- [`zh-TW`/`zh-HK` browsers map to `zh-Hans` through base matching] → Accepted per the matching rule. An explicit `zh-Hant` entry can be added later without code changes.
- [flatpickr in `addParty` has its own locales] → Load flatpickr's locale file for the active language via the registry mapping, or fall back to native `<input type="date">`. Decided in task 8.3.

## Migration Plan

1. Merge tooling, registry, runtime and the `en` catalogs extracted from the current UI. The app looks unchanged in English.
2. Apply the backend migrations V26/V27/V28 (additive; V28 adds a non-null column with a default, so existing parties become `EUR`). The deploy pipeline runs Flyway. Rollback: the columns are unused by the old code, so `kubectl rollout undo deployment/quarkus` is safe without a DB rollback.
3. Deploy the Keycloak image with the new theme bundles. A maintainer then runs `scripts/keycloak-configure-i18n.sh --dry-run`, then for real, against production (no user or client changes). Rollback: set `internationalizationEnabled=false` in the Admin Console. The theme renders English.
4. Languages become `complete` in the registry within this change once validated and reviewed. Rollback for a single language: set its status back to `incomplete` and regenerate; it disappears from both switchers.

## Resolved Questions

Answered by the product owner on 13 Dec 2026:

1. **Changing the language before login**: yes. `settings/language.html` is public and linked from the start, login and register pages (D6).
2. **German form of address**: "du" (D11).
3. **Currency**: host-selectable for create, edit and drafts, shown everywhere with the party's currency (D13, party-discovery-and-management delta).
4. **iOS**: not changed. The backend stays backward compatible.
5. **Translation review**: done by Claude for every language, recorded in the registry (translation-quality spec, task group 9).
