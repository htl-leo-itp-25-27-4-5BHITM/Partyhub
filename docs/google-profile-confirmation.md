# Profile name confirmation

New accounts registered through Google receive a neutral public name and a randomly generated 30-character public handle, independent of email and token username. Handles contain no `@`; existing UI adds its one presentation prefix. Available `given_name` and `family_name` claims are private suggestions, not published profile data. The owner confirms editable names and can choose a public username; last name is optional. Username format and case-insensitive availability are checked on the server before any profile fields are changed. Confirmation persists in the database, and repeated confirmation cannot overwrite a later edit. Profile settings can also complete the profile explicitly.

Email registration preserves safe names and available usernames entered on the Keycloak form and skips this confirmation. PartyHub checks the new account’s `google-register` federated identity through the existing Keycloak service account before provisioning. Google sign-in and linking to an existing account do not create a pending confirmation. The production Keycloak Admin API service-account secret must be configured before this change is deployed.

The confirmation route uses existing settings styles and navigation. Users may defer it for the tab session and keep the neutral public name. This is separate from #245's contextual empty-state guidance and does not add a tour.

## Existing accounts

No existing public values are silently rewritten. Users with an email-derived name or handle can open Settings → Edit profile, replace either field, and save. The settings page explains this correction path. Existing handle availability checks apply. Repeat login and initial linking retain chosen profile values. The new database column defaults to false for existing accounts deliberately; email-shaped values alone do not prove the user did not choose them.

## Keycloak

The frontend already requests `openid profile email` for authorization and token exchange. The committed development/staging realm exports contain no Google identity-provider or custom claim mapper configuration. Standard Keycloak profile scope supplies `given_name` and `family_name` from the broker-populated first/last name attributes when available. Missing claims are supported with empty editable fields. No live realm, credentials or provider settings were read or changed. A real Google broker end-to-end check remains necessary in a separately authorized local realm; the application regression tests supply both populated and absent claims.

The Flyway V17 migration only adds a non-null boolean with a false default; it does not rewrite profile values.

## Verification

Node regressions cover prefilled/missing suggestions, edited name/username submission, one callback destination for new and existing accounts, cached pending sessions, and session deferral. Java regressions cover new neutral profiles, missing/populated claims, generated handle collision retry, repeat login/linking preservation, confirmation with no last name, and repeat/invalid confirmation without partial changes. The existing imported-claim tests now expect neutral unpublished values.

The initial local Playwright security attempt was blocked by a missing local server. Before merging PR #255, all 12 groups subsequently passed using disposable PostgreSQL and Keycloak with authentication bypass disabled and mail mocked. Real Google broker acceptance remains separate from these local checks. The UI detector reports inherited settings shadow styling and the existing dynamically loaded profile picture; no new visual system was introduced.

PR #255 local result: `mvn clean test` passed 512 tests and JaCoCo coverage checks; `node --test scripts/tests/*.test.cjs src/test/js/*.test.cjs` passed 61 tests. `git diff --check` passed.

## Callback routing correction

The original callback requested the confirmation page inside `loadCurrentUser`, then immediately requested the original return destination. The latter navigation skipped confirmation. The callback now loads the profile without navigation and selects one destination, prioritizing pending profile confirmation. Initialization also checks a cached pending profile, and HTML references use a new auth-service asset version to replace the previously cached script. Confirmed profiles are not reset, and session deferral remains supported.
