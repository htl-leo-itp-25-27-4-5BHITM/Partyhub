# Google Calendar for joined parties

Google Calendar is optional and disabled by default. Keycloak provides PartyHub sign-in. A signed-in user can open **Settings → Google Calendar** and choose **Connect Google Calendar** to authorize automatic addition of newly joined parties to the selected Google account's primary calendar. Direct joins and accepted invitations both qualify.

## Enable the integration

Configure a Google OAuth web application, enable the Google Calendar API, and register the exact PartyHub callback URI. The local callback is `http://localhost:8080/api/integrations/google-calendar/callback`. For a deployed site, register the same path on the site's HTTPS origin. The application requests the `https://www.googleapis.com/auth/calendar.events.owned` scope and offline access. Use a consent configuration and test users appropriate for your Google project. [Google web server OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server) · [Calendar event insert reference](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)

Set the following environment variables on Quarkus. Supply credentials and the encryption key from deployment secrets.

| Variable | Value |
| --- | --- |
| `PARTYHUB_GOOGLE_CALENDAR_ENABLED` | `true` |
| `PARTYHUB_GOOGLE_CALENDAR_CLIENT_ID` | Google web application OAuth client ID |
| `PARTYHUB_GOOGLE_CALENDAR_CLIENT_SECRET` | Google OAuth client secret |
| `PARTYHUB_GOOGLE_CALENDAR_ENCRYPTION_KEY` | Base64 encoding of 32 random bytes, generated with `openssl rand -base64 32` |
| `PARTYHUB_GOOGLE_CALENDAR_REDIRECT_URI` | Callback URI registered in Google. Defaults to the local URI above. |
| `PARTYHUB_GOOGLE_CALENDAR_TIME_ZONE` | IANA time zone for PartyHub's local party times. Defaults to `Europe/Vienna`. |

Keep the encryption key stable across restarts and shared across replicas. Changing it requires users to disconnect and reconnect. Keep the callback host and OAuth client ID stable to preserve event IDs. Avoid logging the callback query, which carries a short-lived authorization code. Flyway creates the connection and delivery tables during startup.

The connection stores an encrypted refresh token. Delivery starts after the attendance transaction commits and retries transient errors up to six total attempts. Each user and party has a stable event ID so a retry or rejoin can reuse the existing calendar entry. Events contain the party title, start and end, its location when present, and an **Open in PartyHub** link to the party details. A party with no usable end time is added as a one-hour event. Previously joined parties are not backfilled. Party changes and cancellations do not update events already in Google Calendar.

**Disconnect Google Calendar** removes PartyHub's stored grant and stops future additions. Existing events remain in Google Calendar. Users can separately remove the OAuth grant from their Google account. If Google rejects a refresh token as invalid, PartyHub clears the connection so the user can reconnect.

## Local Playwright verification

Use the disposable PostgreSQL and local Keycloak dev realm prerequisites in [security-hardening.md](security-hardening.md). Run PartyHub in dev mode with the settings above, the literal fixture value `calendar-test` for both client ID and secret, and `-Dpartyhub.google-calendar.test-provider=http://127.0.0.1:8787`. Fake endpoints are limited to a loopback origin in Quarkus dev/test mode. Keep Keycloak bearer authentication enabled and use mock mail.

```sh
npm --prefix scripts/browser ci
npx --prefix scripts/browser playwright install chromium
node scripts/browser/google-calendar.cjs
```

The test starts a deterministic fake provider and drives the real PartyHub UI and APIs using Keycloak demo accounts. It covers OAuth binding, PKCE, opt-in, direct join, invitation acceptance, a transient insert failure, duplicate suppression and disconnect. This verifies PartyHub's behavior against the fixture.
