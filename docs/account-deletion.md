# Self-service account deletion investigation

Reviewed origin/main at dcd5b2c4. PartyHub has no self-service account deletion flow. UserResource deletes a picture or removes a follower. ModerationService disables a Keycloak identity and ends sessions, and can re-enable it. Neither operation erases the profile.

## Proposed first version

Use an authenticated DELETE /api/users/me with explicit confirmation in Settings. Resolve the caller through CurrentUserResolver and apply ReauthPolicy before accepting a request. Verify fresh login with both Google and password accounts. Never request a Google password in PartyHub. Delete only the PartyHub realm identity and local account.

Proposed product decision: return 409 while the user hosts upcoming or ongoing parties. Show the affected parties to the host and let them explicitly cancel first. Decide how to handle past galleries and moderation records before implementing irreversible cleanup.

## Implementation order

1. Record a durable deletion request keyed by the verified issuer and subject. Serialize concurrent requests. Immediately deny normal access and revoke calendar subscriptions and pending email changes. Guard both required and optional identity resolution before lookup, linking or provisioning. CurrentUserResolver can create a missing profile, so an unexpired bearer token could otherwise recreate it.
2. Reuse KeycloakAccountService to disable the identity and end sessions. Add a retryable realm identity deletion operation. Keep pending accounts blocked across outages and restarts. Confirm the target realm and identity before treating a missing identity on retry as success.
3. In a database transaction, remove attendance, pledges, invitations, favorites, follows, blocks, notifications and settings. Resolve references in hosted parties, history, reports, media and email change records. Queue storage cleanup before deleting file references. Retry file removal after commit.
4. Keep a minimal subject guard until old credentials can no longer be accepted. Clear browser session state. Distinguish accepted requests from completed deletion.

## Acceptance checks

- Anonymous, stale authentication and another user's identifiers cannot initiate deletion. Failed preconditions leave all data unchanged.
- Replay an old token against /api/users/me and optional-auth discovery. Neither may restore the profile. Old calendar and email links stop working.
- Test concurrent requests, Keycloak outages, database rollback and storage retries. Preserve other users' accounts and unrelated parties.
- Verify Google and password login, cancellation and re-registration with the same email against a disposable realm. A new identity must never inherit the deleted profile.
