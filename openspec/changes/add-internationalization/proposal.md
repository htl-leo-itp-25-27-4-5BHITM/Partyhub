# Proposal

## Why

PartyHub is English-only, with a few stray German strings. Formats are hard-coded to `de-AT`, `de-DE`, `en-GB` and `en-US`, and the Keycloak login cannot be translated, so the app cannot be used internationally. We need one maintainable, production-ready i18n solution that covers the browser app, backend-generated text and every Keycloak screen and e-mail. Languages may only go live once their translations are complete and checked.

## What Changes

- Introduce exactly one i18n library for the plain-JavaScript multi-page app (i18next core, vendored, no framework binding). Translation catalogs live as JSON per locale and namespace. Keys follow a documented `area.component.element` convention.
- Add a central **locale registry** (`registry.json`) as the only list of languages. The app, settings switcher, validator, backend whitelist, Keycloak theme and realm configuration all derive their language lists from it, the last two through a generator with a CI drift check. 14 languages are registered, all complete. 29 were planned (27 at the start, plus Slovenian `sl` and Croatian `hr` on 2026-12-15); on 2026-12-16 the product owner removed the 15 unfinished ones (`nl`, `pl`, `cs`, `sk`, `hr`, `hu`, `bg`, `el`, `uk`, `he`, `ko`, `sv`, `da`, `nb`, `fi`) so that only finished work stays in the project. They can be added back later with a new change. A language appears in a switcher only when its status is `complete`.
- Add **language detection** with a fixed priority chain and BCP-47 matching (exact match, then base language, then the next browser preference, then `en`). The language is resolved before the first paint, and `<html lang/dir>` is set synchronously.
- Add a new **"Language & Region"** category to the existing settings overview: a language list with SVG flags and endonyms, plus date, time, number and regional preferences. Switching takes effect immediately without a reload.
- Add **central Intl-based formatting utilities** with cached formatters. They replace every scattered `toLocale*`/`Intl.*` call. Currency comes from the data, not from the language.
- **Persistence**: guests keep their choice in `localStorage` after an explicit selection. For signed-in users it is stored in the existing `user_settings` account preferences through a new Flyway migration and endpoint. The **app profile is the single source of truth**, and the Keycloak `locale` attribute is a mirror maintained by the backend.
- **Keycloak**: extend the existing `partyhub` FreeMarker login and e-mail theme with message bundles for every registered language, a native `locale.supported`-based language switcher (top-right, flags, keyboard and screen-reader support), RTL and non-sensitive form-field preservation. Set `internationalizationEnabled`, `supportedLocales` and `defaultLocale=en` in `realm-dev.json`, `realm-staging.json` and an idempotent `kcadm` script for the existing production realm.
- **Sync**: the app sends `ui_locales` on login and registration redirects. After login it reconciles the profile, the token `locale` claim and the guest choice according to documented write directions.
- **Backend text**: API errors expose stable codes (keeping the existing `error`/`message` fields). Notifications are stored as key plus parameters. Server e-mails and push messages use the recipient's language.
- **Party currency**: a party fee gains a host-selectable ISO 4217 currency (`fee_currency`, default `EUR` for existing parties). It covers create, edit, drafts and every place a fee is shown. Fees are formatted with their own currency, independent of the viewer's language.
- **RTL** for `ar` in the app and Keycloak. Physical CSS properties are migrated to logical properties, directional icons are mirrored and mixed content is isolated with bidi isolation.
- **Quality gates in CI**: `npm run i18n:check` (JSON and properties structure, placeholders, CLDR plural forms, empty or untranslated values, registry status), a hard-coded-string lint for JS and HTML, a logical-CSS lint, a glossary and a per-language tone-of-address guide.
- **Removal** of all hard-coded UI text in the browser app, including `aria-label`, `alt`, `title`, `placeholder`, `<title>` and meta text.

## Capabilities

### New Capabilities
- `internationalization`: one i18n system, locale registry, catalogs and key convention, lazy loading and fallback, detection priority and matching, flicker-free boot, full UI coverage, translated backend error codes and notifications, RTL/bidi, locale input security.
- `regional-formatting`: Intl-based formatting of dates, times, numbers, currencies, relative times and lists, regional preference defaults and overrides.
- `translation-quality`: translation validator, hard-coded-string and logical-CSS lint, glossary, tone of address, completeness gating of languages.
- `keycloak-localization`: realm i18n configuration from the registry, localized login and e-mail theme, native language switcher, Keycloak locale priority, language switching without leaving the flow, RTL in the theme.
- `locale-sync`: language persistence for guests and accounts, single source of truth, write directions between app, backend and Keycloak, login hand-off and post-login reconciliation (scenarios A–D).

### Modified Capabilities
- `party-discovery-and-management`: party fees carry a host-selected currency on create, edit, drafts and display.
- `user-settings`: the account preferences now also include language and regional formats, the browser caches them per account, and the settings overview gains the "Language & Region" category.

## Impact

- **Frontend** (`src/main/resources/META-INF/resources/`): all 32 HTML pages and about 13.8k lines of JS are touched to replace literal text with keys. New `i18n/` (registry, catalogs, boot and runtime), `format.js`, vendored `vendor/i18next/` and `vendor/flag-icons/`. About 84 physical CSS declarations move to logical properties. `auth-service.js` adds `ui_locales`. flatpickr needs locale handling. `addParty` (create and edit) and `party-drafts.js` gain a currency selector.
- **Backend**: Flyway `V26__user_language_region.sql` (new nullable `user_settings` columns), `V27__notification_message_keys.sql` (key and params columns for notifications; old rows keep their text) and `V28__party_fee_currency.sql` (`party.fee_currency`, default `EUR`). `PartyCreateDto`, `InvitationDetailsDto` and the party API gain an optional `feeCurrency`. New endpoints `GET/PUT /api/me/settings/language-region` and `POST /api/me/settings/language-region/sync`. `KeycloakAccountService` gains a locale-attribute update. Error responses gain a `code`. Qute message bundles serve e-mails and push messages. The existing `error`/`message` JSON fields stay, `feeCurrency` is optional on input and new response fields are additive, so the unchanged iOS app keeps working.
- **Keycloak**: `keycloak/themes/partyhub/login` (overridden `template.ftl`, switcher JS/CSS, flags, generated `messages_*.properties`), `email` (all texts moved to message keys), `realm-dev.json`, `realm-staging.json`, new `scripts/keycloak-configure-i18n.sh`. Production realm changes need a manual, reviewed script run or the Admin Console.
- **Tooling/CI**: a new root `package.json` (i18next, flag-icons, eslint + eslint-plugin-i18next, stylelint + logical-CSS plugin, HTML parser). `test.yml` gains blocking steps for `i18n:check`, `i18n:generate --check`, `lint:i18n`, `lint:css`, Node unit tests and Playwright E2E for the sync scenarios.
- **Not affected**: user-generated content, URL structure, the iOS app (explicitly not changed in this change) and the Keycloak account console (default theme, already localized by Keycloak).
