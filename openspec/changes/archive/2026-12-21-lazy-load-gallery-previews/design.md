## Context

`gallery.js` loads each tile in `displayGallery` by calling `loadMediaImage(id, { preview: true })` right away. `loadMediaImage` fetches with the bearer token, creates an object URL and caches the promise in `mediaObjectUrls` (retry on failure, revoked on redraw and `pagehide`). `displayGallery` runs on first load, on every live refresh with changed photos and on language change, and revokes all object URLs first. Previews are at most 480 px (`ImageOptimizer.GALLERY`) and are served with `Cache-Control: private, max-age=300`.

## Goals / Non-Goals

**Goals:**
- Only tiles in or near the viewport trigger a preview fetch.
- Keep the existing caching, retry, unavailable state and revoke behaviour.

**Non-Goals:**
- Unloading previews again after scrolling past them.
- Limiting concurrent requests (variant 2 of the issue analysis).
- Changing how the viewer loads full images, or serving public media through plain `<img src>`.

## Decisions

1. **One `IntersectionObserver` per gallery render.**
   `displayGallery` creates an observer with `rootMargin: '300px 0px'` (about one to two tile rows of lead), observes each tile and on intersection calls the existing load code, then `unobserve`s that tile. On the next `displayGallery` call, the previous observer is `disconnect`ed before the grid is cleared so old tiles can't start fetches.
   Alternative rejected: scroll listener with `getBoundingClientRect`, which needs throttling and more code for the same result.

2. **Move the per-tile load into a small function (`loadTilePreview(img, opener, mediaId)`).**
   The `.then`/`.catch` block that sets `img.src` or shows the unavailable state moves unchanged into this function, which the observer callback calls. `loadMediaImage` itself stays unchanged.

3. **Fallback without `IntersectionObserver`: load immediately.**
   All supported browsers have it, but a one-line check keeps the gallery working if not. Same behaviour as today.

4. **Keep `img.loading = 'lazy'`.**
   It's harmless, and the browser may still defer decoding the object URL.

## Risks / Trade-offs

- [Fast scrolling shows empty tiles briefly] → The 300 px lead plus the small preview size keep this short; the tile background already serves as placeholder.
- [Redraw every live refresh re-fetches visible previews] → Unchanged from today and covered by the 5-minute HTTP cache; only now limited to visible tiles.
- [Playwright tests that expect all thumbnails to have `src`] → Existing test uploads one photo, which is visible; the new check scrolls explicitly.
