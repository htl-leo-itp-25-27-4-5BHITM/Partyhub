## Why

People sharing PartyHub links need a recognizable invitation in chat before opening the web app. Crawlers need safe metadata in the first HTML response, even without cookies or JavaScript.

## What Changes

- Add share and copy controls with a preview on web party details.
- Serve a mobile invitation page and a branded landscape poster with Open Graph metadata through Quarkus.
- Keep private previews generic and reuse the current sign-in, invitation and attendance flow.

## Capabilities

### New Capabilities
- `web-invitation-previews` covers link sharing, crawler responses, artwork and web handoff.

### Modified Capabilities
None. Existing authorization and RSVP rules remain in force.

## Impact

Quarkus routes and image generation, browser party details, localization and automated checks. Reuse the current ingress and web origin. No native changes, social SDKs or new cloud services.
