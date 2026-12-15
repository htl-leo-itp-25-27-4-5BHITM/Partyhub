# Translation brief for the remaining languages (`add-internationalization`, group 9)

Hand this brief to whoever translates a language (you or a subagent). Translate only the assigned languages. When several translators work in parallel in the same working tree, none of them touches files of other languages. Translators never run git commands that change state (no add/commit/stash/checkout/reset), never edit the registry (src/main/resources/META-INF/resources/i18n/registry.json), never run `npm run i18n:generate`, never edit `# BEGIN generated … # END generated` blocks, and never edit scripts/ or English files. The reviewer marks a language complete and commits it.

## Read first
- docs/i18n/style-guide.md (rules: voice, form of address per language, glossary, placeholders, plurals, typography, length)
- docs/i18n/glossary.json and docs/i18n/languages/<code>.json (approved term stems; you may extend stems with correct inflected forms, add `untranslated` keys that are rightly identical to English, and `ignore` entries — each with a real linguistic reason)
- English source: src/main/resources/META-INF/resources/i18n/locales/en/*.json (13 namespaces), keycloak/themes/partyhub/login/messages/messages_en.properties, keycloak/themes/partyhub/email/messages/messages_en.properties, src/main/resources/i18n/server/messages_en.properties
- German reference (complete, reviewed, informal): locales/de/*.json, messages_de.properties in the same three places. Use it to understand intent and tone; translate from English.
- Example of a finished Keycloak-gap section: keycloak/themes/partyhub/login/messages/messages_sk.properties (section "# Keycloak built-in texts without a <Language> translation").

## Files per language
- App catalogs: src/main/resources/META-INF/resources/i18n/locales/<code>/<namespace>.json. Some exist already from an earlier interrupted run (valid and complete per file) — review them quickly against the style guide and fix problems, then create the missing namespaces. Same key structure as English.
- Keycloak login: keycloak/themes/partyhub/login/messages/messages_<kc>.properties — file exists with only the generated block; add the PartyHub keys (from messages_en.properties) ABOVE the generated block, keeping the header comment line style of messages_de.properties. Keycloak file codes: pt-PT -> messages_pt, nb -> messages_no, zh-Hans -> messages_zh_Hans, others = app code.
- Keycloak e-mail: keycloak/themes/partyhub/email/messages/messages_<kc>.properties (create).
- Server: src/main/resources/i18n/server/messages_<code>.properties (create; app code, e.g. messages_pt-PT.properties, messages_zh-Hans.properties, messages_nb.properties).
- Keycloak gaps: `i18n:check` reports "missing key (Keycloak has no translation)" for Keycloak built-in keys the language lacks. Translate each of them into the login (or e-mail) bundle in a section `# Keycloak built-in texts without a <Language> translation`, placed before the generated block. The English source text for these keys is Keycloak's own English bundle; get it from the local Keycloak container if needed: `docker exec partyhub-keycloak-1 sh -c 'cd /opt/keycloak/lib/lib/main && unzip -p org.keycloak.keycloak-themes-*.jar theme/base/login/messages/messages_en.properties'` (and theme/base/email/... for e-mail keys). Keep Keycloak's placeholders ({0}, {1}) and HTML-free text exactly as the English Keycloak source has them.

## Rules
- Plurals: exactly the CLDR categories of the language (`node -e "console.log(new Intl.PluralRules('<code>').resolvedOptions().pluralCategories)"`). English has _one/_other. Only zero/one/two forms may drop the count placeholder.
- Keep every {{placeholder}} name; Keycloak `.properties`: Java MessageFormat — write '' for an apostrophe, keep {0}. Server bundle: named {placeholders}, normal apostrophe. Files UTF-8, characters written directly.
- No HTML. Brand names stay: PartyHub, Google, Keycloak, iPhone, OpenStreetMap.
- Short UI labels stay short and natural. "party" = social event.
- Do not weaken checks: fix findings by translating/rewording, or by a justified `untranslated`/`ignore`/stem entry in docs/i18n/languages/<code>.json.

## Done criterion (per language)
`npm run i18n:check -- --lang <code>` prints zero findings. Run it repeatedly while working (`-- --json` gives machine-readable output). Also make sure every JSON file parses.

## Report back (final message, concise)
Per language: zero findings yes/no (paste the last line of the check), files created, any `untranslated`/`ignore`/stem additions with one-line reasons, and anything you were unsure about (meaning, terminology) that the reviewer should look at.
