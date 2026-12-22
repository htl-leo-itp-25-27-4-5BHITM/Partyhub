# Self-service account deletion

Settings → Account → Delete account opens a review page. A host must cancel upcoming or ongoing parties or wait until they end. The links open party details. PartyHub uses its existing end time rule, falling back to the start time when there is no end. Undated events block deletion.

“Verify identity” requests fresh Keycloak authentication with `max_age=0`. Google registrations use the Google sign-in broker with `prompt=select_account` because Keycloak forwards the prompt to Google. Password accounts use `prompt=login`. A pending profile name does not interrupt the return to deletion review. Returning with another account cancels confirmation. A separate dialog focuses “Keep my account” by default. Cancelling leaves the account intact.

## API and ownership

- Authenticated GET /api/users/me/deletion returns the handle, blocking events and whether to use the Google broker. Responses are not cacheable.
- DELETE /api/users/me requires the X-Confirm-Deletion header with value permanent and recent authentication under ReauthPolicy. No target ID is accepted. Missing confirmation returns 400, stale authentication returns 403 and active hosted events return 409. The server rechecks ownership and dates while holding database locks.
- A 202 means the local account has been removed and external cleanup is queued. The browser clears its session and attempts to remove this account’s drafts on the current device. Drafts on other devices are outside the server’s control. There is no automatic deletion after login.

## Data lifecycle

Past hosted parties and their galleries (including guest uploads) are deleted. Other hosts’ parties stay intact. The departing member loses attendance, pledges, uploads, invitations, favorites, follows, subscriptions, settings and notifications. Reports filed by the user are removed. Moderation snapshots made by others and administrative history may remain. This operation does not erase backups, previously delivered messages, copies outside PartyHub or the user's Google account.

Flyway V31 creates a cleanup queue. The subject, configured realm issuer and generated file paths are recorded in the same transaction as the local deletion. The scheduler checks every 15 seconds and retries failures after two minutes. It uses the configured backend service account to delete the identity in the same realm, then removes uploaded files from the configured storage. Monitor pending jobs and the “Account cleanup pending” log. All replicas must share upload storage and realm configuration.

After cleanup only a SHA-256 digest of the Keycloak subject remains to deny reprovisioning by an old signed token. The app trusts one issuer. Do not reuse Keycloak subject IDs. A new registration with the same email receives a fresh identity.

## Verification

Run the repository security checks and, against a disposable local dev realm and database, run `node scripts/browser/account-deletion.cjs` with Playwright installed in scripts/browser. This creates a random password account, verifies its subject, tests cancellation and deletion at mobile width, replays the old token and verifies removal via Keycloak admin. Configure PLAYWRIGHT_CHROMIUM_EXECUTABLE for a system browser.

## Failure checks and recovery

Imported accounts can have a valid PartyHub API token without the Keycloak account audience. This reproduced as HTTP 401 on the linked-accounts lookup and HTTP 503 on the deletion review. On 401 or 403, the backend now reads federated identities using the service account and the authenticated subject. If the lookup fails, the review still fails closed. No client-supplied ID participates in this check.

Before committing local deletion the API reads the matching Keycloak user with the backend service account and checks its management access. A missing secret, inaccessible user or missing permission returns 503. Check the configured issuer, the `partyhub-keycloak-admin` secret and the service account's `manage-users` role. Restore access and retry. After 202 the durable job handles retries independently for Keycloak and uploads. A missing identity on DELETE is already complete. The log identifies the pending stage without exposing subjects or file paths.

The original local reproduction completed identity deletion but left the address of a cancelled party in PostgreSQL. Cancellation, moving a party and account deletion now remove affected locations only when no party uses them. Existing unreferenced addresses cannot be reliably attributed to a former owner and are outside this targeted cleanup.

Run the browser test from the project root with the disposable Compose stack. Set `COMPOSE_PROJECT_NAME` if the stack uses a custom name and `PARTYHUB_TEST_DB` if the server uses a database other than `demo`. It uses PostgreSQL 16 psql with bound parameters to check user, ticket, notification settings, calendar subscription and queue state. It checks Keycloak separately and recreates the same email with a fresh subject before removing that fixture.

The [Google sign-in browser regression](google-sign-in.md#local-browser-regression) also checks the outbound Google account chooser request and exercises deletion with a signed local provider. It verifies the returning subject, explicit confirmation, HTTP 202 response and rejection of the old token.
