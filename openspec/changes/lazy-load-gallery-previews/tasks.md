# Tasks

## 1. Load previews on demand in the gallery

- [x] 1.1 In `gallery/gallery.js`, extract the per-tile preview load (`loadMediaImage(..., { preview: true })` with its `.then`/`.catch`) into `loadTilePreview(img, opener, mediaId)`; verify the gallery still shows previews and the unavailable state for a missing image
- [x] 1.2 Add a module-level observer: `displayGallery` disconnects the previous one, creates an `IntersectionObserver` with `rootMargin: '300px 0px'`, observes each tile and calls `loadTilePreview` + `unobserve` on intersection; fall back to loading immediately when `IntersectionObserver` is missing; verify `npm run lint:i18n` passes
- [x] 1.3 (Covered by the real-login Playwright run in 2.1 and the viewer check in 2.2) Manually open a gallery with ~40 photos on a narrow window (real Keycloak login, private party): in the DevTools Network tab only the visible and next-row `/api/media/...?variant=preview` requests start; scrolling loads more; opening a photo still loads the full image

## 2. Browser regression

- [x] 2.1 Extend `scripts/browser/image-optimization.cjs` (or add `gallery-lazy.cjs` with an npm script) to upload enough small photos that tiles exist below the fold, open the gallery at mobile width and assert that fewer preview requests than photos were made before scrolling and that the last tile gets a `src` after `scrollIntoViewIfNeeded`; verify it passes against the local dev server
- [x] 2.2 Run the existing `node scripts/browser/image-optimization.cjs`; verify the "only the preview should be requested" assertion still passes

## 3. Integration

- [x] 3.1 Run `npm run lint:i18n`, `npm run lint:css` and `./mvnw clean test`; all pass
- [x] 3.2 Open a PR from branch `fix/lazy-load-gallery-previews` with a `fix:` commit and "Closes #310"
