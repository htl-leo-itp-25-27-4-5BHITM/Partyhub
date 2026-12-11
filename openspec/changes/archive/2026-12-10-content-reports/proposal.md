# Proposal

## Why

Users can block each other, but they have no way to tell the people running PartyHub about harmful users, fake or dangerous parties, or photos that violate someone's privacy. Admins (introduced by `admin-foundation`) need a reliable signal to know where to look. This change lets users report users, parties and photos, gives admins a review queue, and tells reporters that their report was reviewed. It is the second of three changes; `admin-moderation` adds the actions (suspend, cancel, delete) that a review can lead to.

## What Changes

- Users can **report a user, a party or a photo**, choosing a category that fits the target and adding optional free text (required for "Other", at most 500 characters).
- Reports are **anonymous** towards the reported person: they never learn that they were reported or by whom.
- **Abuse limits**: one open report per reporter and target, a daily limit per reporter, no reporting of oneself or one's own content, and only content the reporter is allowed to see.
- Admins get a **report queue** grouped by target (e.g. "Party X – 5 open reports"), with the reports' categories, texts, reporters and a snapshot of the target as it was when reported.
- A report moves through **OPEN → IN_REVIEW → DISMISSED or ACTION_TAKEN**; resolving a target resolves all its open reports at once.
- **Reporters get feedback**: a notification from "PartyHub" when their report was reviewed, saying whether action was taken, without details about the action or the reported person.
- After reporting a user, the browser offers to **also block** them (existing block feature).
- Notifications can now be **system notifications** with "PartyHub" as sender instead of a user, and carry an explicit type. `admin-moderation` reuses this.

Out of scope: the moderation actions themselves (suspend, cancel party, delete photo — `admin-moderation`); reporting from the iOS app; a "my reports" list for reporters; retention and deletion rules for old reports.

## Capabilities

### New Capabilities
- `content-reports`: Users report users, parties and photos with categories and text; admins review them in a grouped queue; reporters receive feedback; reporter anonymity and abuse limits.

### Modified Capabilities
- `social-and-notifications`: Adds system notifications sent by PartyHub rather than by a user, with an explicit type, starting with the report-reviewed feedback.

## Impact

- **Database**: Flyway migration `V24__content_reports.sql` — new `content_report` table; `notification.sender_id` becomes nullable; new nullable `notification.type` column. No data is deleted or rewritten.
- **Backend**: new `at.htl.report` package (user endpoint `POST /api/reports`), admin endpoints under `/api/admin/reports` (from `admin-foundation`'s admin API), notification creation without a sender.
- **Frontend**: report dialog on the profile page, party details page and gallery photo viewer; "block too?" offer; notification list renders "PartyHub" as sender; report queue in the `/admin` area.
- **Dependencies**: requires `admin-foundation` (admin role, admin API, `/admin` page).
- **API contract**: new endpoints in `/q/openapi` and `docs/openspec-baseline/api-contract-matrix.md`; `NotificationDto` gains `type` and may have no sender.
