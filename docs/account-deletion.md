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

## Settings layout and interaction

Place a standard navigational “Delete account” row after Password in the account group. Keep Log out in its existing separate section. Use the same row height, chevron, back navigation, typography and theme tokens as the other settings pages. Opening the row never changes account state.

On a dedicated, single-column page, show the signed-in handle, then the consequences and actions. Explain that a linked Google account stays intact. Follow [Meetup’s organizer prerequisite](https://help.meetup.com/hc/en-us/articles/15702706691341-Delete-your-account-and-request-permanent-data-erasure) and [Eventbrite’s upcoming-event check](https://www.eventbrite.com/help/en-us/articles/783059/how-to-use-the-eventbrite-iphone-app/) as interaction references. PartyHub checks hosted events only.

- If blocked, lead with “You’re still hosting parties”. List each affected title and date with a direct management link. Recheck on return. Leave the delete action out until the list is clear.
- Otherwise offer “Continue” and “Keep my account”. After fresh sign-in, show the handle again and require an explicit “Permanently delete account” action. Never submit automatically on return from sign-in. Give initial focus to the safe choice.
- Distinguish pending, completed and failed requests. Keep actions above mobile navigation, stack buttons on narrow screens, and check translated labels, keyboard focus and both themes. Reserve destructive button styling for the final action.
