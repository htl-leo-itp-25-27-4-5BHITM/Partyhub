# Admin dashboard

The admin area at `/admin/admin.html` shows platform statistics, rankings and search (`admin-foundation`), the report
queue (`content-reports`), and moderation with an audit log (`admin-moderation`).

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

## Moderation

- **Suspend a user** (user detail → Moderation) for 7 days, 1 month, 6 months, 1 year or permanently, with a reason,
  an optional message to the user and an internal note. The preview shows how many parties will be canceled.
  - The user can still sign in but only sees `/suspended/suspended.html` with the duration, reason, end date and message.
    Every other request is refused (403 `ACCOUNT_SUSPENDED`). They get one e-mail; other e-mails stop.
  - Their parties that are running or start before the suspension ends are canceled; guests and pending invitees are
    told only "The party … was canceled." Later parties are hidden until the suspension ends.
  - Others see their profile as unavailable; they disappear from search, follower and guest lists.
  - **Permanent** suspensions also disable the Keycloak account and end its sessions. If Keycloak cannot be reached the
    suspension still applies in PartyHub; the audit entry says `Keycloak: FAILED` — fix the account in the Admin Console.
  - Changing the length counts from the original start; extending cancels again, shortening and lifting restore nothing.
- **Cancel a party** (party detail → Moderation): deletes it like a host deletion and notifies host, guests and pending
  invitees from "PartyHub" with the reason and message.
- **Remove a photo** (party detail → Photos, or a reported photo in Reports): the uploader is notified.
- Every action resolves the target's open reports as "action taken" (reporters get their feedback) and is recorded in
  the **Audit log** tab. The app has no way to change or delete audit entries.

### Rollback note

If a deployment with `admin-moderation` is rolled back, suspensions are no longer enforced by the backend, but permanently
suspended accounts stay **disabled in Keycloak**. Re-enable them by hand in the Admin Console (Users → user → Enabled)
if that is intended.

## Endpoints

See rows 78–103 in [`openspec-baseline/api-contract-matrix.md`](openspec-baseline/api-contract-matrix.md).
