# Proposal

## Why

Issue #302: at the next sprint review we must rehearse the Project Award pitch, showing PartyHub's unique selling points in a fixed, repeatable order. It should not feel like a normal project presentation but like a short story the audience follows. Today there is no agreed storyline, no prepared demo data on the cloud site, and no fallback if a step fails live.

## What Changes

- Add a demo script `project/ProjectAward/Präsentation Story.md` for the deployed site https://it220274.cloud.htl-leonding.ac.at, told as one evening from **two perspectives** that meet in the same party:
  1. **Sicht 1 – Die Gastgeberin/der Gastgeber:** Someone feels like throwing a party again tonight. We watch the party being created in the wizard: details, theme, the bring-along list ("Chips ×3, Cola ×4"), and the location on the map. The party is published.
  2. **Sicht 2 – Der Gast:** Someone else is bored the same evening and checks who is hosting a party nearby. On the browser map ("Zu deinem Standort", date chip "Heute", host info on the pin) they find exactly the party from Sicht 1, join it, pledge something on the bring-along list, and add photos to the gallery.
- The connection between the two perspectives *is* the transition: the party created in Sicht 1 is the one discovered in Sicht 2, live and without reload. The host window can show the pledge and photos arriving.
- Add a short setup checklist (a few other parties nearby so the map is not empty, a backup party; the presenters use their own accounts), a pre-demo check and a fallback per scene.
- Admin area, host dashboard and the friends/invitation flow are not part of the demo.
- No application code, schema, API or Keycloak realm file changes.

## Capabilities

### New Capabilities

None. This change is documentation only (`skip_specs: true`).

### Modified Capabilities

None.

## Impact

- New file `project/ProjectAward/Präsentation Story.md`; the existing project-award folders `Video Projekt` and `Projekt Video` move into `project/ProjectAward/`.
- Demo content is created by hand on the persistent cloud database of it220274. Nothing is truncated or reseeded; `sync-import.sh` and destructive `kubectl` commands are not used.
