# Proposal

## Why

Admins can only suspend a user for 7 days, 1 month, 6 months, 1 year or permanently. There is no way to give someone a short time-out (for example 5 minutes or 2 hours) or a length between the presets, so the shortest possible reaction to a small offence is a whole week.

## What Changes

- The admin area offers **Custom length** next to the existing presets. It shows a number field and a unit (minutes, hours, days, months), for example "5 minutes".
- Custom lengths work for new suspensions and when changing an active one, and may be between 1 minute and 5 years.
- The entered length is shown everywhere a preset is shown today: confirmation, suspension page, e-mail, suspension history and audit log.
- Changing a suspension to a length that would already be over is rejected; admins lift the suspension instead. This also applies to presets, where such a change silently ended the suspension until now.
- The suspension page notices by itself when a suspension ends, so that a user with a short suspension does not have to reload it.
- The presets, permanent suspensions and the rules for parties, Keycloak, reports and notifications stay the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-moderation`: suspension lengths are no longer limited to the five presets; changes that would end in the past are rejected; the suspension page reacts when the suspension ends.

## Impact

- **Backend**: `at.htl.moderation` (requests, service, resource, entity, suspension details).
- **Database**: new Flyway migration that adds two nullable columns to `user_suspension` and replaces its duration check constraint. Existing rows do not change.
- **API**: `POST /api/admin/users/{id}/suspensions`, `PATCH …/suspensions/active` and `GET …/suspension-preview` accept a custom length. Requests with presets keep working unchanged.
- **Browser**: `admin/admin.js`, `suspended/suspended.js`.
- **Docs and tests**: `docs/admin-dashboard.md`, API contract matrix, `api/moderation.http`, Java tests, admin browser test.
