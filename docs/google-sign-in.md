# Google sign-in for PartyHub web

Google sign-in is opt-in per Keycloak realm. Enable it after the PartyHub Keycloak image is running. The standard web login page then offers **Sign in with Google** alongside username and password. Registration and password reset remain available through Keycloak.

PartyHub supports personal and work Google accounts. People can also use a Google account registered with a third-party email address.

- **Sign in with Google** opens an existing account. For a verified PartyHub email hosted by Gmail or Google Workspace, Keycloak can link it immediately. If Google cannot prove current control of the mailbox, or the PartyHub email is unverified, the user confirms the existing PartyHub password once. After linking, Keycloak identifies the user by the Google account ID. Enrolled Keycloak OTP still applies.
- **Sign up with Google** appears on the registration page and creates an account for a new email. A third-party mailbox must be verified by a PartyHub email before the account can sign in. If the email already belongs to PartyHub, the user is directed to sign in.

## Google OAuth client

Set up an **External** audience in an identity-only Google Cloud project for public sign-in. Keep the production sign-in project separate from Calendar and its sensitive scope. Google documents an exception to the Testing allowlist for requests that use only basic identity scopes. Set the intended public audience and verify the production redirects with more than one Google account before relying on public availability. [Google Auth Platform audience settings](https://support.google.com/cloud/answer/15549945)

Create an OAuth client of type **Web application** for each environment and register both exact server redirect URIs shown by Keycloak.

| Environment | Sign-in redirect URI | Registration redirect URI |
| --- | --- | --- |
| Local Compose | `http://localhost:8000/realms/partyhub/broker/google/endpoint` | `http://localhost:8000/realms/partyhub/broker/google-register/endpoint` |
| School cloud | `https://it220274.cloud.htl-leonding.ac.at/keycloak/realms/partyhub/broker/google/endpoint` | `https://it220274.cloud.htl-leonding.ac.at/keycloak/realms/partyhub/broker/google-register/endpoint` |

The Google callback goes to Keycloak. Keycloak then returns the browser to PartyHub's existing `/auth/callback.html` using its existing authorization code and PKCE flow. The OAuth client requests only `openid profile email`. The browser uses no Google JavaScript origins for this server-side exchange. Use separate credentials for development and deployment and save them in Keycloak's server-side provider settings. Keep them out of realm exports, Git, browser configuration, and logs.

[Google OpenID Connect setup and redirect URI rules](https://developers.google.com/identity/openid-connect/openid-connect)

## Keycloak setup

1. Keep the OAuth client ID and secret in separate, private files outside the repository. With the PartyHub image running, install the linking flow and enable the Google provider together.

   ```bash
   # Local Compose
   scripts/keycloak-configure-google-flow.sh --local --enable "$GOOGLE_CLIENT_ID_FILE" "$GOOGLE_CLIENT_SECRET_FILE"

   # School cloud, with the intended kubectl context and namespace selected
   scripts/keycloak-configure-google-flow.sh --cluster --enable "$GOOGLE_CLIENT_ID_FILE" "$GOOGLE_CLIENT_SECRET_FILE"
   ```

   The Keycloak image includes the PartyHub verified Google account authenticator. The script updates the `google` provider in place so existing Google links remain usable and creates `google-register` for sign-up. Both use signed Google identity tokens and keep token storage and refresh access off. Both providers keep **Trust email** off. PartyHub marks a new address verified only when Google hosts it, and otherwise requires its own email verification.

2. In the Keycloak Admin Console, verify that both redirects match the table above and that each provider uses its corresponding first-login flow.
3. From a fresh browser session, sign in with a Google account whose email is verified in PartyHub. Confirm that the existing PartyHub profile opens. From the registration page, test Google sign-up with a personal Google account outside the project’s test-user list that has a new PartyHub email, then sign out and sign in with that account.

If the bootstrap admin credentials have been rotated, use an authorized admin session to configure the equivalent flows. Keep account verification and recovery enabled according to the realm's existing policy. Keycloak persists flows and account links in its database. Disable either provider in the Admin Console to take that option offline.

[Keycloak identity brokering and first login flows](https://www.keycloak.org/docs/latest/server_admin/#_identity_broker)

## Local browser regression

Use a disposable Compose stack and database. The browser test creates temporary `google` and `google-register` providers and fixture Keycloak users. The PartyHub database can be discarded after the test. The test reads the disposable Mailpit inbox to confirm verification of a new third-party email address. Set `PARTYHUB_TEST_MAILPIT_URL` if Mailpit uses a port other than 8025. Let the Keycloak container reach the local OIDC stub by adding this Compose override before starting it.

```yaml
services:
  keycloak:
    extra_hosts:
      - "host.docker.internal:host-gateway"
```

With the dev app running against that stack, run:

```bash
scripts/keycloak-configure-google-flow.sh --local
npm ci --prefix scripts/browser
npx --prefix scripts/browser playwright install chromium
node scripts/browser/google-sign-in.cjs
```

Set `PARTYHUB_TEST_KEYCLOAK_URL` if Keycloak is on an alternate local port, and configure the app's `KEYCLOAK_ISSUER` to match. The test intercepts the built-in Google's outbound authorization redirect, then uses a local, signed OIDC stub to exercise Keycloak's broker flow and PartyHub's real web session and API. A real Google OAuth round trip remains an operator smoke test.

## Account settings and email ownership

PartyHub reads the account owner's federated identities and credential types with the existing backend service account. Only three booleans leave the server via `GET /api/me/email-change/capabilities`. Email requests, resends and link confirmations each recheck the stored subject, including confirmations opened while signed out.

| Keycloak links and credentials | Email management | Password action |
| --- | --- | --- |
| Local password, no linked account | Confirmed PartyHub change | Available |
| Local password and a later `google` login link | Confirmed PartyHub change | Available |
| `google-register`, with or without a subsequent `google` link | Google, read-only in PartyHub | Available only if a separate local password exists |
| No local password and no registration link | Read-only until identity is resolved | Hidden |
| Unknown provider or failed lookup | No change, resend or confirmation | Hidden |

Canceling a pending change remains possible even during an identity lookup outage. Returning from reauthentication as another account discards the saved address. The Google sign-in broker uses import mode. Changes made to the Google address outside PartyHub may require an administrator to reconcile the address.

### Rollout

Build and deploy the updated Keycloak image before applying the profile configuration. On existing Google-enabled realms, run `scripts/keycloak-configure-google-flow.sh --cluster` once after deployment, or use `--local` for a disposable local stack. The script preserves existing profile validators and adds `partyhub-confirmed-email` to the email attribute. The validator rejects direct edits to existing addresses in the Account Console, Account REST API and self-service profile actions. Registration and the authorized admin API remain available. Before reverting to an older image, remove this validator from the email attribute in the realm user profile configuration.

Run `node scripts/browser/account-capabilities.cjs` for isolated UI checks. The local broker regression above also verifies direct Account API writes are rejected for Google registrations and linked password users. Before running `api/email-change.http` on a fresh development database, run `node scripts/browser/authorization.cjs --email-fixture` to link the seeded account through its verified Keycloak login.
