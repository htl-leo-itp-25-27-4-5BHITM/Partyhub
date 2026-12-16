# Admin dashboard

The admin area at `/admin/admin.html` shows platform statistics, rankings and search (`admin-foundation`), the report
queue (`content-reports`), and moderation with an audit log (`admin-moderation`).

## Who is an admin

An account is a PartyHub admin when its token carries the **realm role `admin`** (`realm_access.roles`).
The backend checks it on every `/api/admin/**` request; the browser only uses it to decide where to send the user.

- Keycloak administration and the PartyHub dashboard use **separate accounts**: the realm's `admin` user manages
  Keycloak (client role `realm-management` → `realm-admin`, from PR #264) and has no dashboard access; a separate
  account holds the realm role `admin`. `realm-admin` alone does **not** open the admin area, and the dashboard
  admin cannot change Keycloak.
- Admin accounts are not party users. They get no PartyHub profile, are refused (403) by every endpoint that needs
  one (for example `/api/users/me`), and never appear in statistics, rankings or search.
- Never give the realm role `admin` to an account someone uses for parties: that person can then no longer use the
  party app with it.

## Local development

`keycloak/realm-dev.json` contains the dashboard admin `partyhub-admin` (password `Demo-partyhub-admin-2026!`) with
the realm role `admin` (added together with PR #264). Keycloak imports a realm only when it does not exist yet; for an
existing local realm create such a user in the Admin Console (http://localhost:8000, realm `partyhub` → Users → Add
user, then Role mapping → Assign role → realm role `admin`). Sign in at http://localhost:8080 with that account; the
app opens the admin area. For convenience the local Keycloak admin `admin` / `admin` also has the realm role `admin`
and opens the dashboard; this applies to `realm-dev.json` only. `realm-staging.json` deliberately contains no dashboard admin, so no deployed realm gets one
with a password from the repository.

## Production

The production realm already exists, so changes to `realm-staging.json` do not reach it. In the Keycloak Admin
Console of the deployed realm:

1. Users → Add user: a dedicated dashboard account (not `admin`, not anyone's party account).
2. Role mapping → Assign role → realm role `admin`. Do not give it `realm-admin`.
3. Required user actions → **Configure OTP**. This account sees every user's e-mail address and can suspend users,
   so a second factor is mandatory.
4. Set a strong, unique password. Never use a dev or demo password.
5. Sign in once at the app and check that the admin area opens and the normal app is not available to the account.

To remove someone's admin access, remove the realm role `admin` from their account; it takes effect when their
current access token expires (a few minutes).

## What the figures mean

- **Users, Parties:** everything that exists now, including private accounts and parties. Admin accounts are not users.
- **Guests:** different people who joined a party that is not over; below it the number of sign-ups. Someone who joined
  three parties is one guest and three sign-ups. Without an end time a party is over 12 hours after its start.
- **Parties created, Joins:** in the selected range including all of today. The chart shows them per day or week; its
  legend repeats the two totals. A guest counts once per party and range, even
  after leaving again.
- Deleted and canceled parties are not included anywhere, so past figures can become smaller.
- All figures of the overview are from the moment shown above them. "–" means the figure is unknown, not zero.

## Settings: devices and password

The **Settings** tab manages the signed-in admin account at Keycloak; PartyHub stores nothing of it.

- **Signed-in devices** lists every session. Signing one out ends it at Keycloak; the device can keep access until its
  access token expires (a few minutes).
- **Allowed devices** lists the authenticator apps. Signing in needs the password and a code from any of them. Adding one
  needs a new sign-in including a code from an already registered device, so an existing person approves the new one.
  Removing one needs a sign-in within the last 5 minutes; the last device cannot be removed there.
- **Password** opens Keycloak's password change.

Several people can share one account, each with their own authenticator device. The audit log then shows only the account:
write your name into the internal note. When someone leaves: remove their device, change the password, sign out all others.

The deployed realm needs **Configure OTP** and **Update Password** enabled under Authentication → Required actions.

## Report priorities

The **Reports** tab lists urgent entries first. The priority follows from the most severe pending report:

- **High:** violence, hate speech, harassment, nudity, drugs, not suitable for the age group
- **Normal:** fake profile, fake party, privacy violation, other
- **Low:** spam, wrong information

Admins can change the priority in the report detail or return it to automatic; the audit log records it. A severe report
that arrives later raises the entry again. Only admins see priorities. The mapping is in `ReportCategory`.

## Support tickets

Users open tickets under **Settings → Help & support** (topics: question, problem, account, other) and follow the
conversation there. Suspended users can send one **appeal** per suspension from the suspension page; that is the only
thing they can do besides reading their suspension. The **Tickets** tab lists waiting tickets (open or in progress)
first, the longest waiting at the top, then answered ones; filter by status (including closed) and topic. In the
detail admins reply, mark a ticket as in progress, close it or reopen it. Users see replies as from the
"PartyHub team", never the account name; they get a notification when the team starts working on, answers or closes a ticket, and the ticket shows its
progress (sent → in progress → answered → closed). Every
reply and status change is in the audit log (target "Ticket"). The overview tile **Tickets waiting** counts open
tickets, i.e. those waiting for the team's answer: the same number as on the **Tickets** tab, and it follows it while
the page is open. Tickets in progress already have an admin and are not counted.

Limits: 5 tickets that are not closed per user, 10 new tickets in 24 hours, 100 messages per ticket, 2000 characters
per message, no HTML. Deleting an account deletes its tickets.

**Alerts.** The admin area checks every 30 seconds (and when it comes back to the foreground) how many tickets are
open, i.e. wait for the team: new tickets and appeals, reopened ones and answered ones the user wrote to again. The
number appears on the **Tickets** tab and at the start of the browser tab title. When tickets became open since the
last check in this browser, a notice under the tabs names the newest one ("New in Tickets: …") and opens it, or the
open queue when several are new; the very first visit in a browser only shows the number, and an admin is not alerted
about a ticket they reopened themselves. **Desktop alerts** (button in the Tickets tab, stored per browser) also show
a browser notification while the admin area is in the background; browsers may delay background checks to about once
a minute.

## Moderation

- **Suspend a user** (user detail → Moderation) for 7 days, 1 month, 6 months, 1 year, a custom length
  (a whole number of minutes, hours, days or months; 1 minute to 5 years) or permanently, with a reason, an optional message to the user and an internal note. The preview shows how many parties will be canceled.
  - The user can still sign in but only sees `/suspended/suspended.html` with the duration, reason, end date and message.
    Every other request is refused (403 `ACCOUNT_SUSPENDED`). They get one e-mail; other e-mails stop.
  - Their parties that are running or start before the suspension ends are canceled; guests and pending invitees are
    told only "The party … was canceled." Later parties are hidden until the suspension ends.
  - Others see their profile as unavailable; they disappear from search, follower and guest lists.
  - **Permanent** suspensions also disable the Keycloak account and end its sessions. If Keycloak cannot be reached the
    suspension still applies in PartyHub; the audit entry says `Keycloak: FAILED` — fix the account in the Admin Console.
  - Changing the length counts from the original start; extending cancels again, shortening and lifting restore nothing.
    A length that would already be over is refused; lift the suspension instead.
  - Short suspensions cancel parties too: every party that is running or starts before the end is gone for good.
  - The open suspension page notices by itself when the suspension ends.
- **Cancel a party** (party detail → Moderation): deletes it like a host deletion and notifies host, guests and pending
  invitees from "PartyHub" with the reason and message.
- **Remove a photo** (party detail → Photos, or a reported photo in Reports): the uploader is notified.
- Every action resolves the target's open reports as "action taken" (reporters get their feedback) and is recorded in
  the **Audit log** tab. The app has no way to change or delete audit entries.

### Rollback note

Versions before `custom-suspension-duration` cannot read suspensions with a custom length. Before rolling back, lift them
and convert their rows in `user_suspension` (also ended ones) to a preset. Without custom suspensions nothing is needed.
Versions before `report-priorities` cannot read `SET_REPORT_PRIORITY` entries, so their audit log fails once one exists.

If a deployment with `admin-moderation` is rolled back, suspensions are no longer enforced by the backend, but permanently
suspended accounts stay **disabled in Keycloak**. Re-enable them by hand in the Admin Console (Users → user → Enabled)
if that is intended.

## Testing

- Backend: `src/test/java/at/htl/admin`, `…/report`, `…/moderation` and `…/support` (part of `./mvnw clean test`).
- HTTP: `api/admin.http`, `api/reports.http`, `api/moderation.http` (refusals and the unsuspended account state),
  `api/support.http` (a user's ticket from opening to closing).
- Browser, with real Keycloak logins: `npm --prefix scripts/browser run test:admin-dashboard`. It needs a disposable
  local server with the dev seed and the local realm (see `docs/security-hardening.md` for the Playwright setup).
  It creates its own party and photo, reports, removes and cancels them, suspends `michael_wagner` (also permanently,
  which disables the Keycloak account) and lifts the suspension again; reports and audit entries stay in the
  database. Set `PARTYHUB_ADMIN_USER` / `PARTYHUB_ADMIN_PASSWORD` if your local realm's dashboard admin is not
  `partyhub-admin`.
- Ports for the browser tests with a real login (admin-dashboard, admin-devices, support-tickets, input-validation,
  image-optimization, account-deletion; `scripts/browser/lib/test-server.cjs`): `PARTYHUB_TEST_URL` is the address Keycloak
  allows (default `http://localhost:8080`). If that port is taken, run the server on another port and set
  `PARTYHUB_SERVER_URL` (for example `http://localhost:8081`): the test browser then uses a small proxy, so Keycloak
  still sees `localhost:8080`, and direct API calls go to the server.
  Translated texts wrap inserted values in invisible direction isolates (U+2066–U+2069); match such texts with
  `uiText(...)` and compare read page text through `plainText(...)` from the same file.

- Browser, tickets: `npm --prefix scripts/browser run test:support-tickets` with the same server. A user opens, answers
  and closes a ticket, the admin answers it, `michael_wagner` is suspended for 7 days, appeals and the suspension is
  lifted again.

- Browser, devices: `npm --prefix scripts/browser run test:admin-devices` with the same server. It creates a throwaway admin
  account in the local Keycloak (bootstrap admin `admin`, `KEYCLOAK_ADMIN_PASSWORD`) and deletes it afterwards.

## Endpoints

See rows 78–122 in [`openspec-baseline/api-contract-matrix.md`](openspec-baseline/api-contract-matrix.md).
