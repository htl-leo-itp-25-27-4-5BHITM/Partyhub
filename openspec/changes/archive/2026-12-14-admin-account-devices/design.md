# Design

## Context

See proposal.md for the motivation. Keycloak owns sessions, authenticators and passwords; admins have no PartyHub user row. The default browser flow asks for an authenticator code as soon as the account has one, and accepts any registered device.

## Goals / Non-Goals

**Goals:**
- No copy of security data in PartyHub; Keycloak stays the only source.
- Works for a shared account and for separate admin accounts.

**Non-Goals:**
- Telling people apart who share an account. The audit log shows the account only.
- Binding sessions to authenticator devices; Keycloak does not record which one was used.
- Passkeys. They need changes to the login flow of the deployed realm.

## Decisions

**1. The backend talks to Keycloak.** `GET /api/admin/account/security` returns sessions and authenticators together. It reads sessions with the admin's own token from Keycloak's account API, which includes device and browser; the Admin API does not. The audience and roles for that are already in the token.

**2. Changes use the existing service account** (`manage-users`), because Keycloak's account API refuses ending sessions with this token (405). The backend first checks that the session or authenticator ID is in the list of the acting account, so no other account can be affected.

**3. Adding and the password run in Keycloak** as application-initiated actions (`CONFIGURE_TOTP`, `UPDATE_PASSWORD`), so secrets never pass through PartyHub. Adding forces a new sign-in (`prompt=login`).

**4. Removing needs a recent sign-in.** `ReauthPolicy` (5 minutes) is reused. The browser sends the admin through Keycloak and back to the settings; the removal is confirmed again there and never runs automatically.

**5. The last authenticator cannot be removed.** The check and removal are serialized in the backend. The account page of Keycloak itself is not restricted.

## Risks / Trade-offs

- [Removing a device does not end its sessions] → The settings say so after the removal and offer "Sign out all others".
- [An access token stays valid until it expires, a few minutes] → Stated next to the list.
- [Adding a device needs a code from an already registered one] → Intended: an existing holder must approve new people.
- [Required actions disabled in the deployed realm] → Documented; Keycloak then returns an error, which the settings show.

## Migration Plan

Normal deployment without database changes; rollback needs no action.
