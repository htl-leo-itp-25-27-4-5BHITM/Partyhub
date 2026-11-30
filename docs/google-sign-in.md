# Google sign-in for PartyHub web

Google sign-in is opt-in per Keycloak realm. Enable it after the PartyHub Keycloak image is running. The standard web login page then offers **Sign in with Google** alongside username and password. Registration and password reset remain available through Keycloak.

A user needs a PartyHub account first. On the first Google sign-in, use the same email address as the PartyHub account, confirm the link, and sign in with the existing Keycloak credentials. Keycloak requests its configured second factor when applicable. The resulting session has the existing Keycloak subject and PartyHub profile. Subsequent sign-ins use the linked Google account. Google email claims never verify or change the PartyHub email. Keep email verification and recovery configured according to the realm's existing policy.

## Google OAuth client

Set up branding and the expected audience in Google Auth Platform. For an external app in testing, add the Google accounts that will test it. Create an OAuth client of type **Web application** for the environment and register the exact server redirect URI shown by Keycloak.

| Environment | Authorized redirect URI |
| --- | --- |
| Local Compose | `http://localhost:8000/realms/partyhub/broker/google/endpoint` |
| School cloud | `https://it220274.cloud.htl-leonding.ac.at/keycloak/realms/partyhub/broker/google/endpoint` |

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

   The script uses the running container's bootstrap admin credentials. It creates the provider with alias `google`, the `partyhub-google-link` first login flow, signed ID token validation, and `IMPORT` sync mode. It keeps **Trust email**, **Store tokens**, and **Request refresh token** off. The script leaves an existing provider untouched.

2. In Keycloak's `partyhub` Admin Console, verify the Google provider's displayed redirect URI against the table above. For an already configured Google provider, disable it while selecting `partyhub-google-link` as its **First login flow** and applying the same provider settings. Leave the default IdP redirector unset so password login remains immediately available.
3. From a fresh browser session, check first sign-in, confirm the account link, and verify the existing PartyHub profile opens. Sign out and check a returning Google sign-in and the original password sign-in.

If the bootstrap admin credentials have been rotated, use a current admin session to prepare the equivalent flow in the Admin Console. Copy **first broker login** as `partyhub-google-link` and disable **Review Profile**, **Create User If Unique**, and **Verify Existing Account by Email**. Add **Detect Existing Broker User** as required above the **User creation or linking** subflow. Keep **Confirm Link Existing Account**, **Username Password Form for Identity Provider Reauthentication**, and the built-in conditional second factor.

Keycloak persists the flow and provider in the realm database. You can configure an already imported realm in place. To take Google sign-in offline, disable the Google provider in the Admin Console. This preserves the account links for future re-enablement.

[Keycloak identity brokering and first login flows](https://www.keycloak.org/docs/latest/server_admin/#_identity_broker)

## Local browser regression

Use a disposable Compose stack and database. The browser test creates a temporary `google` provider and fixture Keycloak users. The PartyHub database can be discarded after the test. Let the Keycloak container reach the local OIDC stub by adding this Compose override before starting it.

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
