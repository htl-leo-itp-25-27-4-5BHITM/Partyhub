# Self-service account deletion

Settings → Account → Delete account opens a review page. A host must cancel upcoming or ongoing parties or wait until they end. The links open party details. PartyHub uses its existing end time rule, falling back to the start time when there is no end. Undated events block deletion.

The browser requests fresh Keycloak authentication, directing Google registrations through the Google sign-in broker. Returning with another account cancels confirmation. A separate dialog focuses “Keep my account” by default. Cancelling leaves the account intact.

## API and ownership

- Authenticated GET /api/users/me/deletion returns the handle, blocking events and whether to use the Google broker. Responses are not cacheable.
- DELETE /api/users/me requires the X-Confirm-Deletion header with value permanent and recent authentication under ReauthPolicy. No target ID is accepted. Missing confirmation returns 400, stale authentication returns 403 and active hosted events return 409. The server rechecks ownership and dates while holding database locks.
- A 202 means the local account has been removed and external cleanup is queued. The browser clears its session and attempts to remove this account’s drafts on the current device. Drafts on other devices are outside the server’s control. There is no automatic deletion after login.

## Data lifecycle

Past hosted parties and their galleries (including guest uploads) are deleted. Other hosts’ parties stay intact. The departing member loses attendance, pledges, uploads, invitations, favorites, follows, subscriptions, settings and notifications. Reports filed by the user are removed. Moderation snapshots made by others and administrative history may remain. This operation does not erase backups, previously delivered messages, copies outside PartyHub or the user's Google account.

Flyway V29 creates a cleanup queue. The subject, configured realm issuer and generated file paths are recorded in the same transaction as the local deletion. The scheduler checks every 15 seconds and retries failures after two minutes. It uses the configured backend service account to delete the identity in the same realm, then removes uploaded files from the configured storage. Monitor pending jobs and the “Account cleanup pending” log. All replicas must share upload storage and realm configuration.

After cleanup only a SHA-256 digest of the Keycloak subject remains to deny reprovisioning by an old signed token. The app trusts one issuer. Do not reuse Keycloak subject IDs. A new registration with the same email receives a fresh identity.

## Verification

Run the repository security checks and, against a disposable local dev realm and database, run `node scripts/browser/account-deletion.cjs` with Playwright installed in scripts/browser. This creates a random password account, verifies its subject, tests cancellation and deletion at mobile width, replays the old token and verifies removal via Keycloak admin. Configure PLAYWRIGHT_CHROMIUM_EXECUTABLE for a system browser.
