# Definition of done for tests

A change is ready when a regression in the changed behavior would fail a required CI check.
For a bug fix, reproduce the failure on the old behavior when practical and verify the fix.
Choose checks according to what can break.

- Test business rules with representative valid, invalid and boundary inputs. Cover meaningful branches such as defaults, retries and conflicting updates where they affect the outcome.
- For an API change, assert returned values and the resulting state with a separate read. Check that a rejected write preserves prior data. For account data, include an anonymous caller and a second account where access or isolation matters.
- For a user journey, operate the page through its visible controls. Verify the effect after navigation or reload. For optimistic saves, exercise a failure and recovery. Use real login and storage for the main path, with controlled failures for conditions that are difficult to reproduce.
- Keep exhaustive input combinations in the lower-level tests. Add browser cases for distinct interactions, permissions or rendering risks. A percentage alone cannot establish that the feature works.
- Run the relevant checks locally and wire them into the Test workflow. Fail on assertion errors, bound waits, and isolate or restore changed fixtures so subsequent checks can run independently.

## User settings in CI

The Chromium journeys start from the settings overview at 390 px with real Keycloak sessions and PostgreSQL. They verify the saved value through a separate authenticated read and reload each screen.

| Journey | Additional evidence |
| --- | --- |
| Profile | Reject HTML without changing the saved biography, then save multiline Unicode text and return the form to a clean state. |
| Appearance | Apply the selected theme, preserve regional preferences and leave another account's theme alone. |
| Notifications | Change a channel and a category independently, preserve values with the master switch off, simulate a failed save, verify rollback and retry. |
| Privacy | Change visibility for a fixture with no pending requests. Backend tests cover acceptance of pending requests and blocking. |
| Language | Switch between German and English while preserving regional formats. A separate browser fixture covers guest persistence, keyboard controls, mobile and desktop widths, account switching and failed saves. |

The workflow also runs separate calendar, provider, deletion and Google sign-in checks. These journeys sample important controls. They do not cover every setting, browser engine, external provider or native client.

## Run locally

Use a disposable local dev stack with a fresh seed and the demo Keycloak accounts. The suite changes account data and restores preferences on exit. Never point it at persistent accounts.
With Quarkus on localhost port 8080 and Keycloak on port 8000, run from the project root.

```sh
npm ci --prefix scripts/browser
npx --prefix scripts/browser playwright install chromium
npm --prefix scripts/browser run test:settings
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use system Chromium. For the standalone language fixture, run `npm --prefix scripts/browser run test:language-settings` without Quarkus or Keycloak.
