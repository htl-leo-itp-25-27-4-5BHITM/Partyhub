# Design

## Context

See proposal.md (Why). The demo runs on the persistent cloud site https://it220274.cloud.htl-leonding.ac.at (namespace `student-it220274`). Constraints that shape the approach:

- Dev seed (`afterMigrate.sql`) never runs outside dev, and `sync-import.sh` / destructive `kubectl` must not touch the cloud database. All demo content is created by hand through the UI.
- The local kubectl context points to `student-it220214`, not the demo site, so no cluster-side shortcut is available anyway.
- Behaviour shown is fixed by the existing specs: `party-discovery-and-management` (create party, map, filters), `party-bring-along-list` (wizard step, pledges, live update), map social context (host on pin/preview), `party-media-gallery` (any party viewer may upload at any time, live update). The radius slider in `map-radius-control` is iOS-only, so the browser demo narrows the map with the "Heute" date chip and search instead.
- A party only shows up on the guest's map if it is public, upcoming and near the guest's location.

## Goals / Non-Goals

**Goals:**
- One evening, two perspectives, one party: the audience sees the party being made and then being found.
- About 6–8 minutes, the same way every time.
- Every scene has a starting state, an action, the visible result and its narration; every live scene has a fallback.

**Non-Goals:**
- No new features, data fixes or UI polish for the demo. If a scene exposes a bug, it becomes its own issue.
- Host dashboard, admin area, friends/invitation flow, iOS app.
- Automating demo-data creation (a seed or script against the cloud DB is what the data-safety rules forbid).

## Decisions

1. **Two perspectives instead of one persona.** Sicht 1 (host) and Sicht 2 (guest) are two separate people on the same evening. There is no awkward role switch: the transition is the moment the guest's map shows the party the audience just watched being created. Alternatives considered: one persona that first attends and later hosts (needs a constructed motive and a time jump), and the guest first (the audience would not recognise the party when it appears).

2. **Host first, guest second.** Creating first means the audience knows the party ("that's the one!") when it pops up on the guest's map; discovery becomes the payoff instead of a feature tour.

3. **The party is created live, not prepared.** The party from Sicht 1 is the real one the guest joins in Sicht 2. This proves the flow end to end and needs no prepared guests. A prepared backup party with the same content exists as fallback.

4. **Two windows, two people on stage.** Window A = host account, window B = guest account (private window). Ideally two presenters, each narrating their own perspective, the beamer switching between the windows. In Sicht 2 a quick glance back at window A shows the pledge and photos arriving without reload. With one presenter, the same works by switching windows.

5. **Narration plus "on screen" box per scene.** Each scene has a short first-person narration in German (what is said) and a box with what is clicked, which USP is shown and the fallback.

6. **The presenters' own accounts and surroundings.** No dedicated demo accounts; the two presenters use their own accounts, each with a profile picture so the host shows on the pin. 2–3 other public parties nearby (different themes, one free, one farther away) so the "Heute" chip visibly narrows the map before the demo party is found.

7. **Fallback is the prepared backup party** (and the project video if the site is down). No dress rehearsal or screenshots are planned.

## Risks / Trade-offs

- [Created party does not appear on the guest's map (date, location, visibility)] → the script fixes date (today, later in the evening), location (near the presentation room) and "public"; the pre-demo check tests this once on the presentation laptop. Fallback: backup party.
- [Typing in the wizard takes too long on stage] → short fixed values in the script (name, theme, two bring-along items); everything else left at defaults.
- [Cloud site down or slow] → pre-demo check 30 minutes before; tell the story in the same order with the backup party / project video.
- [Geolocation prompt / wrong location on the presentation laptop] → allow location in the pre-demo check on that exact laptop and browser.
- [Parties created during test runs pile up on the cloud site] → the reset section deletes the test party via the UI after each run.

## Migration Plan

Docs only. Merge `project/ProjectAward/Präsentation Story.md` via pull request. Create the surrounding parties and the backup party on the cloud site before the sprint review. Rollback: delete the demo parties through the UI.
