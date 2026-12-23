## Context

The existing details page loads data in JavaScript. Chat crawlers need a GET response with usable HTML before scripts or sign-in. Existing public party IDs are routing information.

## Goals / Non-Goals

Support share, copy, chat previews and a responsive invitation with a clear path to the existing party page. Exclude native clients, new invitation rights, tracking and deployment.

## Decisions

- Default to the active language when sharing. Allow an override for the current link and include it as `?lang=de` before any fragment. Accept registered languages with invitation translations. Load preview-only translations from `i18n/invitations` without enabling those languages for accounts, sign-in or email. Only the Open Graph text and canonical URL use this hint. The visible page negotiates the browser language and applies the reader’s own cached preference when available.

- Use `/p/{id}` for public events and `/invite#{id}` for private events. The URL fragment is visible to anyone receiving the link but absent from the initial HTTP request. A valid numeric fragment automatically opens party details. An anonymous 404 starts sign-in and returns to the same details URL. Signed-in viewers without access see the standard unavailable state. Missing or stripped fragments lead to notifications. Links never grant access. Reuse the existing details route for sign-in and RSVP.
- Generate escaped metadata and absolute URLs from the configured web origin. Include a versioned 1200 by 630 JPEG using the full public cover, center-cropped without overlays. Keep the title, date and time in text. For missing or unreadable covers and private previews, use the bundled [concert photo by Sui Xu](https://unsplash.com/photos/crowd-with-hands-raised-at-a-concert--uEyIF19j3k) with a PartyHub wordmark under the [Unsplash license](https://unsplash.com/license). Exclude addresses, guest lists and personal details.
- Check current public visibility before serving any poster, including cache hits. Use a per-process cache of up to 64 JPEGs keyed by ID, title, start time and cover content. Render with Java2D. Keep responses out of shared HTTP caches.
- Keep the preview and destination visually consistent. Provide a copy fallback for browsers without native share.

## Risks / Trade-offs

Chat apps may cache past public material after edits. Use generic artwork for private links from the outset. Test rendering without a display and without cover files. Roll back by removing share controls and routes together.

## Local review

Run the dev seed with mock mail and authentication bypass disabled. Visit `/p/3`, follow the party link, and select Share party to inspect the copy fallback. Open `/invite#9` signed out and check that private details remain hidden. Use `node scripts/browser/invitation-previews.cjs` to repeat these checks at phone and desktop widths. The loopback site cannot test third-party crawler behavior. Use a public test party for that after deployment.
