# Tasks

## 1. Demo story

- [x] 1.1 Create `project/ProjectAward/Präsentation Story.md` with intro (one evening, two perspectives, duration 6–8 min, site URL, window A = host, window B = guest, who presents which perspective) and a link to it from `docs/intent.md`; verify both links resolve in the GitHub preview
- [x] 1.2 Write Sicht 1 "Lust auf Party": narration + on-screen box for creating the party in the wizard (details, theme, bring-along step with two items, location on the map, publish) using fixed short values; verify the values make the party public, upcoming today and near the guest's location, and the steps match the wizard in `party-bring-along-list` / `party-discovery-and-management`
- [x] 1.3 Write Sicht 2 "Langweiliger Abend": narration + on-screen boxes for opening the map, locating and choosing "Heute", recognising the party from Sicht 1 (host on the pin), opening and joining it; verify the narration explicitly ties back to Sicht 1 as the transition
- [x] 1.4 Write the rest of Sicht 2: pledge an item on the bring-along list and upload photos to the gallery, with a short cut back to window A showing both arrive without reload, and a closing line; verify the scenes match `party-bring-along-list` and `party-media-gallery` (members only, live update)
- [x] 1.5 Add a fallback and a timing per scene, and read the whole story aloud once; verify it stays coherent as one story and the total time is ≤ 8 minutes

## 2. Setup checklist and pre-demo check

- [x] 2.1 Add the setup checklist to `project/ProjectAward/Präsentation Story.md`: the presenters' own accounts with profile pictures (no demo accounts), 2–3 other public parties nearby (different themes, one free, one farther away), a prepared backup party identical to the one created live, one or two photos ready on the guest laptop; verify each item states which account creates it and through which screen
- [x] 2.2 Add a "reset after a test run" section (delete the party created on stage, check backup and surrounding parties are still upcoming, push dates if needed); verify it uses only UI actions, with no SQL, `sync-import.sh` or `kubectl`
- [x] 2.3 Add the pre-demo check (day before + 30 min before): site reachable, both presenter logins work, surrounding parties upcoming, location allowed on the presentation laptop, a test party created by the host account shows up on the guest's map; verify it fits on one screen as a checkbox list

## 3. Pull request

- [x] 3.1 Open a PR `docs: add award demo case (#302)` with the story, the moved project-award folders and the `docs/intent.md` link; verify the PR is open and lists the changed files
