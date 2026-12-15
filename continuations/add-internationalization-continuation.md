# Continuation: full internationalization incl. Keycloak (`add-internationalization`)

Last update: 2026-12-15, after Slovenian. Written for a cold restart: everything needed to continue is in this file, `continuations/add-internationalization-translation-brief.md` and `continuations/tools/`.

## Start prompt for the new thread

> Read `continuations/add-internationalization-continuation.md` and `continuations/add-internationalization-translation-brief.md`, then `docs/i18n/style-guide.md` and the OpenSpec change `openspec/changes/add-internationalization/` (proposal, design, specs, tasks). Work on branch `carla/feat` (open PR #291). Continue the translations with **Polish (`pl`)**, then Croatian (`hr`), following "Per-language routine". Follow `.claude/rules/rules.md`. Answer the user in German.

## Goal

Make PartyHub internationally usable: one i18n system for the browser app, a central locale registry (29 languages), language detection, a "Language" settings page with one flag + endonym dropdown, persistence for guests and accounts with sync to Keycloak, a fully localized Keycloak login/e-mail theme with a native language switcher, RTL (`ar`, `he`), a host-selectable party currency, and CI gates against missing translations and hard-coded text. Groups 1–8 of `tasks.md` are built; group 9 (translations) is in progress; group 10 (end-to-end verification) is open.

## Current state (2026-12-15)

### Languages

- **Complete (14):** en, de (du, reference), fr (vous), es (tú), it (tu), pt-PT (no "você"), ro (tu), zh-Hans (你), hi (आप), ar (gender-neutral, RTL), ru (ты), ja (です/ます), tr (sen), sl (ti). Each has all 13 app catalogs, Keycloak login + e-mail bundles, the server bundle, 0 `i18n:check` findings and `review: {by: "Claude", date: "2026-12-15"}` in the registry.
- **Incomplete in the registry (15):** nl, pl, cs, sk, hr, hu, bg, el, uk, he, ko, sv, da, nb, fi.
- `sl` and `hr` were added on 2026-12-15 at the user's request (`832b2af`): the OpenSpec change now says 29 languages (proposal, spec requirement list, design, task 9.9, style guide), and `scripts/tests/i18n-registry.test.cjs` lists them.

### Git

- Branch `carla/feat`, pushed, in sync with `origin/carla/feat`.
- `main` contains everything up to PR #288 (merged).
- **Open: PR #291** "feat: Japanese, Turkish and Slovenian translations": `40813c1` ja, `9263313` dev seed parties over four weeks, `accb854` tr, `832b2af` sl+hr as target languages, `dfedfdc` sl, plus continuation-note commits. When a language is added, update the PR title/description (it lists the languages, the Admin Console codes and the verification).
- **Working tree is intentionally dirty:** uncommitted, unfinished work for other languages (about 39 paths: `locales/{bg,cs,da,el,he,hu,ko,nl,pl,sk,sv}/`, some `messages_*.properties` in login/e-mail/server, `docs/i18n/languages/*.json`). Never commit it by accident, never discard it. Each of these languages lacks about 220 keys added on `main` later (support tickets, account deletion, admin devices, priorities, custom suspension lengths) and possibly the Keycloak gaps.

### Production Keycloak (school cloud, site it220274)

- On 2026-12-15 the user enabled Internationalization in the Admin Console (realm `partyhub` → Realm settings → Localization) with `en, de, fr, es, it, pt, ro, ru, ar, zh-Hans, hi`, default `en`. The login dropdown now shows in production.
- **After a language is merged, the user adds its Keycloak code there by hand.** Pending after #291: `ja`, `tr`, `sl`.
- We cannot do it: the local kubectl context `leocloud` is account it220214 and has no access to it220274. Never run `scripts/keycloak-configure-i18n.sh` against a cluster.
- The realm's `.well-known/openid-configuration` shows no `ui_locales_supported` even with i18n on; it is not a usable check. Check the login page itself.

### Local environment

- Docker containers `partyhub-keycloak-1` (Keycloak 26.5.0 on `http://localhost:8000`), `partyhub-keycloak-db-1`, Postgres, Mailpit; `quarkus:dev` on `http://localhost:8080`. If Docker Desktop is stopped, start it and `docker start` the existing containers (never `./deploy-local.sh` without asking: it deletes data).
- Local realm locales (set by `scripts/keycloak-configure-i18n.sh --local`, which reads the registry): `en,de,fr,es,it,pt,sl,ro,tr,ru,ar,zh-Hans,ja,hi`.
- Local demo logins do not work (both `viki_vej` and the `realm-dev.json` passwords are rejected). Ask the user for a working account before anything needs a real login.

## Language order (user decision 2026-12-15)

The user prefers languages that **Keycloak 26.5.0 itself translates (almost) completely**, so the login/e-mail pages need little gap-filling. Missing Keycloak base keys per language (of 491 login / 65 e-mail keys):

| Lang | Login missing | E-mail missing | Status |
|---|---|---|---|
| tr | 0 | 0 | done |
| sl | 9 | 6 | done |
| **pl** | 21 | 6 | **next** |
| **hr** | 31 | 6 | then (registry entry exists, gaps already in `required-base-keys.json`) |
| el | 60 | 23 | then |
| hu | 57 | 23 | then |
| cs | 0 | 0 | not named by the user: ask first |
| nl | 15 | 0 | not named: ask first |
| sk | 23 | 6 | not named: ask first |
| uk | 58 | 23 | not named: ask first |
| fi | 125 | 27 | deferred (large gaps) |
| nb (`no`) | 302 | 41 | deferred |
| ko | 5 | 65 (no bundle) | deferred |
| sv | 4 | 41 | deferred |
| da | 181 | 27 | deferred |
| bg, he | 491 | 65 (no bundles) | deferred |
| lv, lt | 286 / 300 | 65 / 41 | **not** in the registry; only add if the user asks again |

## Per-language routine

1. **Export** the English source of everything missing: `python3 continuations/tools/i18n_merge.py export <code> <scratch>/<code>-missing.json`. It prints the key count; plural keys are already expanded to the language's CLDR categories (`node -e "console.log(new Intl.PluralRules('<code>').resolvedOptions().pluralCategories)"`).
2. **Translate** per namespace into flat JSON files (`"ns:key": "text"`), merge them into one file, check that the key set equals the export, then `python3 continuations/tools/i18n_merge.py merge <code> <file>`. It writes every catalog in English key order and drops keys unknown to English.
3. **Keycloak login bundle** `keycloak/themes/partyhub/login/messages/messages_<kc>.properties`: header comment like `messages_sl.properties`, the 17 PartyHub keys from `messages_en.properties`, then `# Keycloak built-in texts without a <Language> translation` with the gap keys. Gap keys and their English text: `node -e 'const r=require("./keycloak/i18n/required-base-keys.json"); for (const t of ["login","email"]) for (const k of r[t].missing["<kc>"]||[]) console.log(t, k+"="+r[t].en[k])'`. Leave the `# BEGIN generated … # END generated` block to the generator (a new file gets it on `npm run i18n:generate`).
4. **Keycloak e-mail bundle** `keycloak/themes/partyhub/email/messages/messages_<kc>.properties` (31 PartyHub keys + e-mail gaps) and **server bundle** `src/main/resources/i18n/server/messages_<code>.properties` (copy the structure of `messages_sl.properties`). Keycloak bundles are `MessageFormat`: `''` for an apostrophe; server bundle uses named `{placeholders}` and normal apostrophes.
5. **`registerTerms`** must name Keycloak's own register button: look up `doRegister` in Keycloak's bundle (`docker cp partyhub-keycloak-1:/opt/keycloak/lib/lib/main/org.keycloak.keycloak-themes-26.5.0.jar <scratch>/kc.jar`, then `unzip -p <scratch>/kc.jar theme/base/login/messages/messages_<kc>.properties | grep ^doRegister=`; the container has no `unzip`). Earlier overrides: fr "Enregistrement", ro ǎ/ş/ţ → ă/ș/ț.
6. Fix until `npm run i18n:check -- --lang <code>` prints `i18n:check passed.` Typical findings and fixes: glossary stems missing an inflected form (extend `terms` in `docs/i18n/languages/<code>.json`, e.g. tr `taslağ`, `takib`; sl `vabi`), values rightly identical to English (add to `untranslated`: usually `addParty.form.websitePlaceholder`, `admin.audit.keycloak`, `settings.overview.outlook`, `mail.notification.subject`, `mail.notification.subjectNoParty`; sometimes `admin.priority.NORMAL`).
7. Set `"status": "complete"` and `"review": {"by": "Claude", "date": "<today>"}` in `src/main/resources/META-INF/resources/i18n/registry.json`.
8. **Isolate the language before generating** (the generator hashes every catalog folder on disk into `boot.generated.js` and the `?v=` stamps):
   - if `i18n:generate` already ran with WIP languages on disk: `git checkout --` the purely generated files (`src/main/resources/META-INF/resources/**/*.html`, `i18n/boot.generated.js`, `keycloak/themes/partyhub/*/theme.properties`, `keycloak/realm-dev.json`, `keycloak/realm-staging.json`, `scripts/keycloak-configure-i18n.sh`);
   - `git stash push -u -m "i18n: other languages (wip)" -- <every changed/untracked path that is not this language, the registry or required-base-keys.json>`;
   - `npm run i18n:generate` (a new flag also needs `npm run vendor`), then `scripts/keycloak-configure-i18n.sh --local`.
9. **Checks:** `npm run i18n:check`, `npm run i18n:generate -- --check`, `npm run vendor -- --check`, `npm run lint:i18n`, `npm run lint:css`, `node --test $(ls scripts/tests/*.test.cjs src/test/js/*.test.cjs)` (177 tests), `node scripts/browser/language-settings.cjs`, `node scripts/browser/login-theme-locale.cjs` (sometimes fails once; rerun), `./mvnw clean test` (667 tests; run in the background, about 5 minutes).
10. **Screenshots:** `node continuations/tools/lang-shots.cjs <code> "<doRegister text>" <outDir>` (Keycloak login + register, home, language settings, party list at 390 and 1280 px). Look at them; shorten labels that get cut off (sl: sort option "Najbližje").
11. **Commit the language alone** (`feat: <Language> translation (<form>)`, Co-Authored-By line), verify in a clean worktree (`git worktree add <scratch>/wt HEAD`, symlink `node_modules`, `node scripts/i18n/generate.mjs --check`, `npm run i18n:check`, `git worktree remove --force`), push, `git stash pop`.
12. Update PR #291 (title, language list, Admin Console codes) and this note.

## Translation rules learned

- Form of address per language is in `docs/i18n/style-guide.md` and `docs/i18n/languages/<code>.json` (`address.form`). pl, hr: informal (ty, ti).
- **Gender in past tense (pl, hr, cs, sk, ru, uk, sl):** never address the user with gendered `-ł/-ła`, `-o/-la` forms ("si izbral", "wybrałeś"). Rephrase neutrally (noun, passive, present tense, "Nihče ni izbran"). Generic masculine for third persons (host, user) is fine. Same for notifications about `{{actor}}`: prefer present tense ("{{actor}} te vabi").
- Plurals: exactly the CLDR categories; pl `one few many other`, hr `one few other`. Only zero/one/two may drop the count placeholder. A key is plural only if English has its `_other` form (`error.field.positive_or_zero` is not a plural).
- Server bundle custom suspension lengths only have `.one`/`.other`; use an abbreviation for `.other` when the language's plural forms differ (ru "мин.", sl "min", "h", "d", "mes.").
- Keycloak's own texts for tr and sl use the formal form (tr "Parolanızı mı unuttunuz?", sl "Prijavite se"); PartyHub texts are informal. Not overridden; the user was told and has not asked for a change.
- Terms used so far: suspension = tr "askıya alma", sl "onemogočitev"; appeal = tr "itiraz", sl "pritožba"; ticket = tr "talep", sl "zahtevek"; report = tr "şikayet", sl "prijava"; host = tr "düzenleyen", sl "gostitelj".
- Quotation marks: tr “…”, sl »…«.

## Tools

| Tool | Purpose |
|---|---|
| `continuations/tools/i18n_merge.py export\|merge <code> <file>` | missing-key export with plural expansion; merge in English key order |
| `continuations/tools/lang-shots.cjs <code> "<register text>" <dir>` | screenshots for the routine (needs local Keycloak + `quarkus:dev`) |
| `npm run i18n:keycloak-keys` | re-extract Keycloak base keys and per-language gaps (needs the Keycloak container; rerun when a language is added to the registry) |
| `scripts/keycloak-configure-i18n.sh --local [--dry-run]` | local realm locales from the registry (never the cluster) |
| `node scripts/browser/i18n-pages.cjs`, `i18n-rtl.cjs`, `i18n-boot.cjs`, `party-currency.cjs`, `login-theme-form-keep.cjs` | further browser checks (see their headers; some use the `X-User-Id` stub, which is no auth proof) |
| `cd api && npx httpyac <file>.http --all` | API checks against the running dev server |

## Decisions confirmed by the user

1. German uses "du", never "Sie"; "Folgende" instead of "Follower", "Anfrage zum Folgen" instead of "Follower-Anfrage".
2. Currency is host-selectable. iOS is not touched. Backend changes stay backward compatible.
3. Claude translates and reviews every language; recorded in the registry.
4. The settings page is one flag dropdown called "Language"; no region/format controls. The start page has no language link.
5. A language picked on the Keycloak login page stays on that flow's auth pages only; one picked on the registration page reaches the new account (`locale` attribute → token claim → sync). Spec locale-sync scenarios B and B2.
6. Dev seed parties are relative to the seed day (spread over the next four weeks).
7. Language order by Keycloak coverage (table above); `sl` and `hr` added, `lv` and `lt` not.

## Design deviations (recorded in `design.md`)

- Boot bundle `i18n/boot.generated.js` (registry + `resolve.js` + `boot.js`) with `?v=` content hashes stamped into every page; pages declare extra namespaces via `<html data-i18n-ns="…">`.
- `partyhubI18n.t()` turns off i18next escaping for text sinks (`Tom & Jerry`); `t()` wraps interpolations in FSI…PDI.
- API errors `{error, code, message}` + `fields[{field, code}]`; field codes are snake-case constraint names.
- Notifications store `messageKey` + `message_params` (text column with JPA converter); `V34__notification_message_keys.sql` backfilled old rows.
- Server texts: `src/main/resources/i18n/server/messages_<app code>.properties` read by `ServerMessages`; Keycloak bundles use the Keycloak code with `_` (`messages_zh_Hans`, `messages_pt`, `messages_no`).
- `keycloak/i18n/required-base-keys.json` holds all base login/e-mail keys plus per-language gaps.
- E-mail `dir` comes from the generated `partyhubRtl` property.

## Open items

- Group 10: end-to-end verification with real Keycloak logins (post-login language sync not yet confirmed; needs a working local account).
- 9.8 cross-language consistency pass after all languages.
- `PartyCurrencyTest` run alone fails in its cleanup (FK on a shared location); passes in the full suite.
- `EmailChangeService` still formats `requestedAt`/`changedAt`/device in English. `PushNotificationService.notifyParticipants` is unused. `templates/emails/invitation|cancellation|update|digest.*` are unused.

## Rules and pitfalls

- Follow `.claude/rules/rules.md`. Conventional Commits; commit messages end with the Co-Authored-By line from the system reminder; PR bodies end with the Claude Code line.
- `./mvnw clean test` before claiming backend work done. A subset run (`-Dtest=…`) fails the JaCoCo coverage gate even when all tests pass; that is expected.
- Never use `X-User-Id` as auth proof. Never run `./sync-import.sh` without `--local-only`. Ask before `./deploy-local.sh`. Never touch the it220214 cluster namespace.
- Keycloak imports a realm only if it does not exist; `realm-staging.json` changes do not reach production.
- Never edit `# BEGIN generated … # END generated` blocks or `resources/flags/` by hand.
