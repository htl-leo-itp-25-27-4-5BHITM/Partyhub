## Why

Issue #310: the browser gallery fetches the preview of every photo as soon as the page opens, including tiles far below the visible area. The fetch goes through `fetch` with the access token (private-party media needs it), so `loading="lazy"` on the `<img>` has no effect. In galleries with many photos this costs mobile data (about 30–60 KB per preview) and, more noticeably, delays the visible tiles because all requests compete for the same connections.

## What Changes

- The browser gallery fetches a tile's preview only when the tile is in or close to the visible area.
- Tiles that are never scrolled into view are not fetched.
- Redrawing the gallery (live refresh, language change) keeps this behaviour and does not start fetches for hidden tiles.
- No change to the media API, authentication, the viewer or the image sizes.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `party-media-gallery`: adds a requirement that the browser gallery loads tile previews on demand instead of all at once.

## Impact

- `src/main/resources/META-INF/resources/gallery/gallery.js` (`displayGallery`, `loadMediaImage` caller).
- `scripts/browser/image-optimization.cjs` (existing gallery assertions) and a new browser check for many photos.
- No backend, database or Keycloak changes.
