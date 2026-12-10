# Admin dashboard

The admin area at `/admin/admin.html` shows platform statistics, rankings and a read-only search over users and
parties (OpenSpec change `admin-foundation`). Reporting and moderation follow in `content-reports` and
`admin-moderation`.

## Who is an admin

An account is a PartyHub admin when its token carries the **realm role `admin`** (`realm_access.roles`).
The backend checks it on every `/api/admin/**` request; the browser only uses it to decide where to send the user.

- The team decided that the realm's `admin` user is both the Keycloak management account (client role
  `realm-management` → `realm-admin`, from PR #264) and the PartyHub admin (realm role `admin`).
  `realm-admin` alone does **not** open the admin area.
- Admin accounts are not party users. They get no PartyHub profile, are refused (403) by every endpoint that needs
  one (for example `/api/users/me`), and never appear in statistics, rankings or search.
- Never give the realm role `admin` to an account someone uses for parties: that person can then no longer use the
  party app with it.

## Local development

`keycloak/realm-dev.json` gives the `admin` user the realm role on a fresh realm import. Keycloak imports a realm only
when it does not exist yet; for an existing local realm assign the role in the Admin Console
(http://localhost:8000, realm `partyhub` → Users → `admin` → Role mapping → Assign role → realm role `admin`).
Sign in at http://localhost:8080 with that account; the app opens the admin area.

## Production

The production realm already exists, so changes to `realm-staging.json` do not reach it. In the Keycloak Admin
Console of the deployed realm:

1. Open Users → `admin`.
2. Role mapping → Assign role → realm role `admin` (keep `realm-admin`).
3. Required user actions → **Configure OTP**. This account can change Keycloak and see every user's e-mail
   address, so a second factor is mandatory.
4. Set a strong, unique password. Never use a dev or demo password.
5. Sign in once at the app and check that the admin area opens and the normal app is not available to the account.

To remove someone's admin access, remove the realm role `admin` from their account; it takes effect when their
current access token expires (a few minutes).

## Endpoints

See rows 78–85 in [`openspec-baseline/api-contract-matrix.md`](openspec-baseline/api-contract-matrix.md).
