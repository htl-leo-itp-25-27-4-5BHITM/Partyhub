## Context

The resolver runs for required and optional identities. Its lookup currently truncates candidate results to one. The deployment imports and the live realm have separate lifecycles. The dashboard uses a realm role and Keycloak management uses client roles.

## Goals / Non-Goals

Preserve linked users and demo logins, make ownership decisions atomic and keep every human API route under the same token policy. Exclude live operations, retroactive account merges and unrelated resource rewrites.

## Decisions

- Validate issuer, signature, expiry, subject, API audience and approved issuing client at the authentication boundary, including routes that rely only on role annotations. Use the existing JWT framework and a shared check for remaining claims. Realm-wide trust alone cannot distinguish intended clients. Map partyhub-api into access tokens for frontend and partyhub-ios only. Keep service accounts disabled on both public clients and reject service identities from human APIs.
- Share subject resolution between required and optional paths. Check the existing subject and deletion history first. Read up to two distinct unlinked candidates across normalized handles and email. A single candidate requires a verified email match in deployed mode. A name alone is mutable. Keep any necessary fixture exception confined to explicit dev/test identities. Use an atomic conditional update or a lock with a fresh ownership check. Resolve contention by re-reading or returning a safe retryable conflict. Preserve the subject uniqueness constraint and avoid duplicate welcome messages.
- Keep admin and suspension enforcement separate from object authorization. Share repeated authority checks in affected paths, preserving the narrow own-appeal exception. Check authority before business writes and notifications. Use existing resource tests plus real sessions to cover both layers.

## Risks / Trade-offs

- Outdated access tokens → stage issuance first and verify refresh before enforcement.
- Ambiguous legacy data → leave existing profiles untouched and provision independently with a safe handle. Provide a manual reconciliation path.
- Existing realm drift → check effective roles, client settings and current client usage independently of import files.

## Migration Plan

Document backup, existing realm configuration, human and service account separation, credential rotation and client verification. Deploy enforcement after issuance works and earlier tokens expire. Roll back backend changes first if necessary, preserving account bindings and rotated secrets.

## Open Questions

Operators must confirm external consumers and existing realm assignments before live rollout. No production access is needed for local apply.
