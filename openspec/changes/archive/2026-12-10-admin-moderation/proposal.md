# Proposal

## Why

With `admin-foundation` admins can see what happens on PartyHub, and with `content-reports` users can tell them about problems, but admins still cannot do anything about a harmful user, a scam party or a photo that violates someone's privacy. This change gives admins the actions to manage the app — suspending users, canceling parties and deleting photos — and records every admin action in an audit log so it stays traceable. It is the third of three changes.

## What Changes

- **Suspend users** for 7 days, 1 month, 6 months, 1 year or permanently, with a category and a message to the user; change the end of a suspension or lift it early. A suspension history is kept per user.
- A **suspended user** can still sign in but only sees a suspension page: "An admin suspended your account for 7 days", the reason and the end date. Every other action is refused. They are also told by e-mail. Permanent suspensions additionally disable the account in Keycloak.
- While suspended, the user is **hidden** from search and profiles show them as unavailable.
- The **host's parties during a suspension**: every party that is running or starts before the suspension ends is canceled and its guests and pending invitees are notified; later parties are hidden until the suspension ends. Lifting early keeps cancellations; extending applies the rule again to the new end.
- **Cancel a party** as admin, with a category and a message; joined guests, pending invitees and the host are notified by PartyHub. Guests are never told that the host was suspended.
- **Delete a photo** as admin; the uploader is notified.
- An admin action on a reported target **resolves its open reports** as "action taken", which sends the reporters their feedback (`content-reports`).
- **Audit log**: every admin write action (suspend, change, lift, cancel, delete, report review and resolution) is recorded with admin, action, target snapshot, reason and time, and can be browsed in the admin area. It cannot be edited or deleted through the app.
- Admin actions that affect others require a **confirmation** showing their effect ("3 parties will be canceled, 42 people notified").

Out of scope: appeals, suspending admins (admins are Keycloak-only accounts and not PartyHub users), the iOS suspension screen beyond tolerating the response, bulk actions.

## Capabilities

### New Capabilities
- `admin-moderation`: User suspensions and their effects, admin party cancellation, admin photo deletion, notifications to affected people, link to report resolution, and the audit log.

### Modified Capabilities
- `party-discovery-and-management`: Admins may cancel any party (not only the host may delete); parties of suspended hosts are excluded from every viewer's visible parties.
- `party-media-gallery`: Admins may delete any gallery item in addition to the uploader and the party host.

## Impact

- **Database**: migration `V25__admin_moderation.sql` — tables `user_suspension` and `admin_action`; extends the `notification.type` check from `content-reports` with new system types (drops and recreates the check constraint: needs a PR note).
- **Backend**: new `at.htl.moderation` package; `CurrentUserResolver` refuses suspended users with a structured `403`; visible-party queries, user search and profile reads exclude suspended users and their hidden parties; party deletion and media deletion get admin paths reusing the existing flows; `KeycloakAccountService` gains enable/disable and session logout.
- **Keycloak**: the backend service account already has `manage-users`; no realm change.
- **Frontend**: suspension page and a global handler for the suspension response; admin area gains user actions, party cancellation, photo deletion and the audit log.
- **E-mail**: suspension notice via the existing mail setup.
- **Dependencies**: requires `admin-foundation` and `content-reports`.
- **iOS**: must not break on the suspension response (checked, follow-up issue for a native screen).
