## Why

PartyHub stores uploaded camera files unchanged. Small cards and avatars download the entire file, including private camera and location metadata.

## What Changes

- Normalize new gallery photos, profile pictures and party covers on the server, applying orientation and removing metadata.
- Generate smaller previews for grids, cards and avatars. Keep full viewing at existing URLs.
- Tie both representations to the same access checks, transaction outcome and deletion lifecycle. Preserve existing files without a backfill.

## Capabilities

### New Capabilities

- `uploaded-image-optimization` covers shared processing, preview delivery and cleanup across upload types.

### Modified Capabilities

Existing gallery, party and profile permissions and upload contracts remain unchanged.

## Impact

The Quarkus upload and read paths, filesystem cleanup, cover database schema and browser image consumers change. Clients can request a preview using an optional query parameter. Existing clients need no migration.
