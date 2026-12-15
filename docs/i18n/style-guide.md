# PartyHub translation style guide

Applies to every translated file: the app catalogs (`src/main/resources/META-INF/resources/i18n/locales/<code>/*.json`), the Keycloak login and e-mail bundles (`keycloak/themes/partyhub/{login,email}/messages/messages_<kc>.properties`) and the server bundle (`src/main/resources/i18n/server/messages_<code>.properties`). `npm run i18n:check -- --lang <code>` checks a language against all rules below that can be automated.

## Voice

PartyHub is a social app for discovering and sharing parties. The tone is friendly, short and direct, like a good consumer app in that language, never bureaucratic. Translate the meaning, not the words: a short UI label in English must stay a short, natural label (buttons are verbs or short noun phrases, as is usual on that platform). Error messages say what happened and what to do, without blaming the user.

## Form of address

The form is fixed per language and is part of the per-language file `docs/i18n/languages/<code>.json` (`address.form`). Where it can be detected reliably, `address.forbidden` makes the validator reject the wrong form.

| Language | Form |
| --- | --- |
| de | informal **du** (confirmed by the product owner). Capitalize neither "du" nor "dein". Never "Sie". |
| fr | **vous** |
| es, it, nl, pl, cs, sk, hu, ro, bg, el, tr, uk, ru, sv, da, nb, fi, sl, hr | informal (T-form): tú, tu, je/jij, ty, ty, ty, te, tu, ти, εσύ, sen, ти, ты, du, du, du, sinä, ti, ti |
| pt-PT | European Portuguese, neutral/impersonal phrasing; no "você" (and no Brazilian vocabulary) |
| ar | Modern Standard Arabic, gender-neutral: prefer verbal nouns and neutral phrasing over gendered imperatives |
| he | gender-neutral: infinitives ("לשמור") and plural or impersonal forms instead of gendered imperatives |
| zh-Hans | 你 (not 您), Simplified Chinese, full-width punctuation |
| ja | polite です/ます style; short labels may be noun phrases |
| ko | polite 해요체 |
| hi | आप, standard Hindi in Devanagari; established English loanwords (पार्टी, प्रोफ़ाइल, फ़ॉलो) are fine |

## Glossary

`docs/i18n/glossary.json` defines the core domain terms (party, host, guest, bring-along list, follow, invitation, inbox, gallery, draft, fee, currency, profile, notification, block, report) and what each means. `docs/i18n/languages/<code>.json` lists the approved translation of each term as case-insensitive stems, so inflected forms match (for example German `entw` for Entwurf/Entwürfe). Whenever the English text uses a term, the translation must use the approved one; no synonyms. If the stem list misses a correct inflected form, extend the stems, not the translation. If the English word has another meaning in one key, add the key to `ignore.<term>` of the language file. "party" is a social event, never a political party.

## Brand names and untranslated text

"PartyHub", "Google", "Keycloak", "iPhone", "OpenStreetMap" stay as they are. A value identical to English is reported as untranslated; when the identical value is correct in that language (for example German "Party", Dutch "Inbox"), add its key to `untranslated` in the language file. Do not use that list to skip work.

## Placeholders, plurals and markup

- App catalogs: keep every `{{name}}` placeholder exactly (same names, no translation inside the braces). Order may change. Nested `$t(...)` references stay unchanged.
- Plurals: English has `key_one` and `key_other`. Provide exactly the CLDR categories of the language (`new Intl.PluralRules(code).resolvedOptions().pluralCategories`): for example ar `zero one two few many other`, cs/sk `one few many other`, pl/ru/uk `one few many other`, he `one two other`, ja/ko/zh-Hans only `other`. Only `zero`, `one` and `two` may drop `{{count}}`.
- Keycloak `.properties`: messages pass through Java `MessageFormat`. Write `''` for an apostrophe and keep `{0}`, `{1}` as they are. Files are UTF-8; write characters directly, no `\uXXXX` escapes needed. Never edit the `# BEGIN generated … # END generated` block.
- Server bundle (`i18n/server`): plain text with named `{placeholders}`; a normal apostrophe is fine (no `MessageFormat`).
- No HTML in translations. Translations are inserted as text.

## Typography

Use the language's own quotation marks („…" de, « … » fr, “…” en-style where usual, 「…」 ja, “…” zh), its decimal and list conventions in prose, and a non-breaking space where the language requires one (French before `: ; ? !`). Keep the ellipsis character `…` where English uses it. Arrows such as `←` are not mirrored automatically: in Arabic and Hebrew write the arrow that points the right way for a right-to-left reader (`→` for "back").

## Length

Labels on buttons, tabs and the bottom navigation must stay short; prefer the shortest natural wording. German, Finnish, Hungarian and Greek tend to run long: choose compact forms over literal ones.

## Review record

A language becomes `complete` in `i18n/registry.json` only after `npm run i18n:check -- --lang <code>` reports zero findings and the translations were reviewed for meaning, glossary, form of address, plurals and natural phrasing. The review is recorded in the registry entry as `review: {by, date}`.
