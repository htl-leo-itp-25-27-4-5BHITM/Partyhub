# Proposal

## Why

The team shares one dashboard account. Nobody can see where it is signed in, sign out a forgotten device, or control whose phone may be used as second factor without opening Keycloak.

## What Changes

- New **Settings** tab in the admin area for the signed-in admin account.
- **Signed-in devices**: device, browser, IP address, sign-in time and last activity; sign out one device or all others.
- **Allowed devices**: the registered authenticator devices by name; add one through Keycloak and remove one after a fresh sign-in. The last one cannot be removed.
- Change the account's password through Keycloak.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-dashboard`: admins manage the sessions, authenticator devices and password of their own admin account.

## Impact

- **Backend**: new endpoints under `/api/admin/account`, more Keycloak calls in `KeycloakAccountService`.
- **Browser**: admin area, `auth-service.js` (hands Keycloak's action result to admin pages).
- **Database**: none. **Dependencies**: none.
- **Keycloak**: the required actions "Configure OTP" and "Update Password" must be enabled in the deployed realm.
