# Cross-client API contract matrix

Group 11.3, inspected 2026-09-30 at `3a3f6ed` (source unchanged since `9487ccb`). Row numbers match the [inventory](inventory.md#endpoint-inventory) and the [access matrix](access-matrix.md), which remains authoritative for identity and access. This matrix adds the method/path, request and validation shape, the **source-observed** statuses and response bodies, the client callers, and the compatibility disposition. No request was executed. Status codes come from resource/repository source and Quarkus defaults, not from observed responses.

Accepted requirements are intentionally wire-agnostic: they say rejected, denied or not visible without fixing status codes or envelopes. Under D024, the plural `/api/parties` routes are canonical, and client calls to routes the backend does not expose are client compatibility gaps, not implied server routes. Q014 keeps the remaining choices of one error envelope and full-replacement versus partial `PUT`.

## Framework-level behaviour applying to many rows

| Condition | Source-derived default | Rows |
|---|---|---|
| Missing/invalid bearer on `@Authenticated` | 401 from Quarkus security; `NotAuthorizedException("Bearer token required")` from `CurrentUserResolver` when the subject is blank | All Auth rows |
| Bypass enabled | Any nonblank `X-User-Id` authenticates (see [auth-environments.md](auth-environments.md)) | All Auth rows; G002/G019 |
| `@Valid` constraint violation | 400 with the Hibernate Validator/Quarkus violation report | 2, 15, 18, 36, 44, 56 |
| Validation groups | `PartyCreateDto` title `@NotBlank` and start-time `@NotNull` are declared only for `OnCreate`/`OnUpdate`. A plain `@Valid` validates the Default group, so they are not enforced at the resource boundary | 15, 18 (G029) |
| Non-numeric `Long` path parameter | 404 (no matching route) | Numeric-ID rows |
| Unhandled exception / DB error | 500 | All |
| Request body JSON mismatch / wrong media type | 400 / 415 | Body rows |

Observed application error bodies vary: a JSON string `{"error": "..."}` built by concatenation, a JSON map, plain text, or an empty body (G062).

Since `add-internationalization`, application and validation errors share one envelope: `{error, code, message}` plus `fields: [{field, code}]` for validation errors. `code` is stable and translated by the browser (`error.<code>`); `error` keeps its previous value (an English sentence on older endpoints, otherwise the same code) for the iOS app. Rejected values are never echoed. Field codes are constraint names in snake case (`not_blank`, `pattern`, `supported_locale`). Framework 400s without a body now return `invalid_input`.

| Code | Meaning |
|---|---|
| `invalid_input` | Validation failed or malformed JSON (see `fields`) |
| `user_id_required`, `user_not_found`, `party_not_found`, `media_not_found`, `bring_along_item_not_found`, `invitation_target_not_found` | Missing caller or target |
| `host_only`, `host_cannot_join`, `forbidden_other_user`, `media_delete_forbidden`, `invitation_delete_forbidden`, `gallery_members_only`, `bring_along_members_only`, `identity_managed_by_keycloak` | Not allowed |
| `image_required`, `image_empty`, `image_too_large`, `image_type_unsupported`, `image_unreadable`, `image_store_failed`, `gallery_upload_closed` | Uploads |
| `location_longitude_required`, `location_latitude_required`, `location_required_for_distance`, `distance_invalid`, `range_invalid`, `payload_missing` | Query parameters |
| `request_too_large`, `not_found`, `own_content`, `too_many_reports`, `nothing_pending` | Other (existing codes kept) |
| `too_many_open_tickets`, `too_many_tickets`, `ticket_full`, `ticket_closed`, `ticket_status_conflict`, `appeal_exists`, `not_suspended` | Support tickets |

## Endpoint rows

Legend: **B** browser (`src/main/resources/META-INF/resources/`), **I** iOS (`PartyHubiOS/PartyHubiOS/`), **H** HTTPYac (`api/`). "No client" means neither browser nor iOS source calls it.

| # | Method path | Request / validation | Observed statuses | Response body | Callers | Compatibility disposition |
|---:|---|---|---|---|---|---|
| 1 | GET `/api/config/public` | none | 200 | `{keycloakIssuer}` | B `auth-service.js:26`; I `KeycloakConfig.swift:37` | Match (AUTH-10, ENV-08). |
| 2 | POST `/api/invitations` | JSON `InvitationDto` with `@NotNull` recipient/party IDs | 201, 200 (existing), 404, 409, 400 | Invitation projection / error | B `backend-functions.js:206`; I `InviteUsersView.swift:34`; H | Match on route. Payload/state mismatches G031/G033. |
| 3 | GET `/api/invitations?direction=sent` | `direction`; any other value → received | 200 (400 branch unreachable) | Invitation list DTOs | B `backend-functions.js:221,232`, `listPartys.js:122`, `notifications.js:266`; I `InvitationsViewModel.swift:44`, `MapView.swift:676`; H | Match. The iOS `user=` query parameter is ignored; identity comes from the token (D001). Projection G032. |
| 4 | DELETE `/api/invitations/{id}` | path id | 204, 400, 403, 404 | empty / error | B `backend-functions.js:243`; H | Match. Withdrawal semantics G031. |
| 5 | GET `/api/invitations/{id}/details` | path id | 200, 403, 404 | `InvitationDetailsDto` (incl. `partyFeeCurrency` since `add-internationalization`) | No client | Server-only surface; retain under PARTY-14. |
| 6 | POST `/api/invitations/{id}/accept` | path id | 200, 204, 403, 404 | varies | B `notifications.js:380,468` | Match. Retry/no-op G031. |
| 7 | POST `/api/invitations/{id}/decline` | path id | 200, 204, 403, 404 | varies | B `notifications.js:451` | Match. |
| 8 | GET `/api/notifications` | `partyId`, `type`, `search` | 200 | `NotificationDto[]` | B `notifications.js:316`; H | Match. Typed filters G040. |
| 9 | GET `/api/notifications/unread` | none | 200 | `NotificationDto[]` | No client; H | Server-only surface. |
| 10 | POST `/api/notifications/{id}/read` | path id | 200, 400, 403, 404 | empty/error | No client; H | Server-only; browser read state G045. |
| 11 | DELETE `/api/notifications/{id}` | path id | 204, 400, 403, 404 | empty/error | B `notifications.js:365`; H | Match. |
| 12 | GET `/api/users/{id}/notification-settings` | path id must equal caller | 200, 403 | `NotificationSettingsDto` (defaults without a row) | No client | Alias of row 71 since `add-settings-page`. |
| 13 | PUT `/api/users/{id}/notification-settings` | JSON `NotificationSettingsDto`; null fields keep their stored value | 200, 403 | `NotificationSettingsDto` | No client | Alias of row 71 since `add-settings-page`. |
| 14 | GET `/api/parties` | `q`, `theme`, `date_from`, `date_to`, `sort`, `user_age`, `free`, `user_latitude`, `user_longitude`, `distance`, `limit`, `offset`; coordinate/distance pairing checks | 200, 400 (JSON string or plain text "Invalid filter or incomplete data"; `BadRequestException` for dates) | `Party` entity list | B `index.js:43,497`, `backend-functions.js:22,50,64,79`, `listPartys.js:103`, `profile.js:277`, `addParty.js:524`, `script.js:64`; I `PartyHubiOSApp.swift:134`, `PartyView.swift:168`; H | Match on route. Branch composition/pagination G034; entity exposure G030. |
| 15 | POST `/api/parties` | JSON `PartyCreateDto` `@Valid` (Default group only) | 201, 400, 404 | created party / error | B `addParty.js:1215`, `script.js:139`; I `PartyFormView.swift:293`; H | Match. Validation activation G029. `feeCurrency` (ISO 4217, optional; create stores `EUR`, update without it keeps the stored value; `valid_currency` / `fee_fits_currency` field codes) added by `add-internationalization`. |
| 16 | GET `/api/parties/{id}` | path id; optional caller | 200, 404 (not visible = not found) | `Party` entity | B `backend-functions.js:98`, `gallery.js:28`, `advancedPartyInfos.js:119`, `addParty.js:516`, `notifications.js:217`, `profile.js:1676` | Match. Party JSON includes `feeCurrency` since `add-internationalization`. |
| 17 | DELETE `/api/parties/{id}` | path id | 204, 400, 403, 404 | empty / JSON string error | B `backend-functions.js:127`; I `PartyView.swift:282` | Match. |
| 18 | PUT `/api/parties/{id}` | JSON `PartyCreateDto`; null body → 400 | 200, 400, 404 (no ownership 403; G003) | updated party | B `addParty.js:1214`; I `ApiService.swift:21`, `PartyDetailView.swift:472` | Match. Replacement vs partial is Q014; clients overwriting lifecycle fields is G030. `feeCurrency` (ISO 4217, optional; create stores `EUR`, update without it keeps the stored value; `valid_currency` / `fee_fits_currency` field codes) added by `add-internationalization`. |
| 19 | ~~PUT `/api/parties/device-token?token=`~~ | — | — | — | — | **Removed** in [#353](https://github.com/htl-leo-itp-25-27-4-5BHITM/Partyhub/pull/353); row 58 is the single device-token route. |
| 20 | POST `/api/parties/{id}/join` | path id | 204, 400, 404 | empty/error | B `api.js:9`, `backend-functions.js:138`, `script.js:92`, `advancedPartyInfos.js:291`; I `InvitationsViewModel.swift:63` | Match. |
| 21 | DELETE `/api/parties/{id}/join` | path id | 200, 400, 404 | status body | B `api.js:29`, `backend-functions.js:150`, `script.js:112`; I `InvitationsViewModel.swift:81` | Match. |
| 22 | GET `/api/parties/{id}/join/status` | path id | 200, 400, 404 | attendance status/count | B `api.js:47`, `advancedPartyInfos.js:177` | Match. |
| 23 | GET `/api/parties/{id}/invited-members` | path id | 200, 404 | `InvitedMemberDto[]` | B `advancedPartyInfos.js:348`, `addParty.js:568`; I `PartyAttendeeMapView.swift:179`, `UserLocationListView.swift:31` | Match on route. Audience G032; iOS attendee-location use is deferred (D022, G053). |
| 24 | GET `/api/parties/{id}/joined-members` | path id | 200, 404 | member list | B `advancedPartyInfos.js:373` | Match. |
| 25 | GET `/api/parties/{id}/invitation-stats` | path id | 200, 404, 400 (`BadRequestException`) | `InvitationStatsDto` | No client | Server-only surface. |
| 26 | POST `/api/parties/{partyId}/media/upload` | multipart `@Valid FileUploadInput` (1-20 files); authenticated party Viewer, for private parties only host or joined attendee | 200, 400, 401, 403 `{error}` (pending invitee), 404, 500 | `MediaDto[]` (`id`, `partyId`, `canDelete`, `uploaderId`, `uploaderHandle`, `uploaderDisplayName`, `uploadedAt`) of the created items | No client (browser gallery has no upload call; iOS photos are local) | Server-only. UI gap G014/G038. Validation and storage fixed by `fix-party-media-upload-and-serving` (G037/G058). Private parties members-only since `private-gallery-members-only`. |
| 27 | GET `/api/parties/{id}/can-edit` | path id | 200, 404 | `{canEdit, role, partyId, userId}` | No client | Server-only. |
| 28 | GET `/api/parties/{id}/locations` | path id | 200, 404 | `UserLocation` list | none | **Removed** by `secure-user-location-endpoints` (PR #162); returns 404. The spec forbids an attendee-location roster (D022). |
| 29 | GET `/api/parties/{id}/media` | path id; party Viewer (anonymous for public parties); private parties only host or joined attendee | 200, 403 `{error}` (pending invitee), 404 | `MediaDto[]` (`id`, `partyId`, `canDelete`, `uploaderId`, `uploaderHandle`, `uploaderDisplayName`, `uploadedAt`) | B `backend-functions.js:162`, `gallery.js:45`, `advancedPartyInfos.js:598`; H | Match on route. Viewer boundary added by `fix-party-media-upload-and-serving` (G036); members-only for private parties by `private-gallery-members-only`. |
| 30 | ~~GET `/api/qr/generate`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 31 | ~~GET `/api/qr/status/{token}`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 32 | ~~GET `/api/qr/image/user/{userId}`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 33 | ~~GET `/api/qr/image/{token}`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 34 | ~~POST `/api/qr/exchange`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 35 | ~~POST `/api/qr/mobile/me`~~ | — | — | — | — | **Removed**: the QR-login prototype was deleted (migration V38 drops `qr_login`). |
| 36 | POST `/api/users` | JSON `UserCreateDto`, `@Valid` with no constraints | 201 | created user | No client; H setup | Q011; no validation (G064). |
| 37 | GET `/api/users?q=` | optional `q` | 200 | `User` entity list | B `backend-functions.js:174`, `addParty.js:336`, `profile.js:1380,1491`, `script.js:4`; H | Match on route. Raw fields G026. |
| 38 | GET `/api/users/{id}` | path id | 200, 404 | `User` entity | B `backend-functions.js:185`, `editProfile.js:27`, `profile.js:1000`; I `ProfileView.swift:253`; H | Match. |
| 39 | GET `/api/users/handle/{distinctName}` | path handle | 200, 404 | `User` entity | B `editProfile.js:202`, `profile.js:984` | Match. |
| 40 | GET `/api/users/username/{username}` | path username | 200, 404 | `User` entity | No client | Server-only. |
| 41 | GET `/api/users/me` | bearer | 200 | `User` entity | B `auth-service.js:399`, `notifications.js:37`; I `KeycloakAuthService.swift:233` | Match (AUTH). |
| 42 | GET `/api/users/{id}/followers/count` | path id | 200, 404 | JSON string `{"count": n}` | I `ProfileView.swift:258`; H | Match. |
| 43 | GET `/api/users/{id}/following/count` | path id | 200, 404 | JSON string `{"count": n}` | I `ProfileView.swift:263`; H | Match. |
| 44 | PUT `/api/users/{id}` | JSON `UserCreateDto`; all fields overwritten, including optional `gender` (`MALE`, `FEMALE`, `DIVERSE`, `NOT_SPECIFIED`) and `birthDate` (`@Past`) | 200, 400, 403, 404 | `ProfileDto` (self: with `gender`, `birthDate`) | B `editProfile.js` | Match on route. Gender/birth date added by `host-dashboard`; other fields still unvalidated (G064). |
| 45 | GET `/api/users/{id}/profile-picture` | path id; iOS adds `?v=` cache key | 200 image or default SVG, 404 | image | B `backend-functions.js:195`, `editProfile.js:49,318`, `profile.js:380,1034,1250`, `notifications.js:790+`, `advancedPartyInfos.js:468`; I `ApiService.swift:62`; H | Match. Anonymous read G039. |
| 46 | GET `/api/users/{id}/profile-picture-filename` | path id | 200, 404 | filename | B `editProfile.js:314`; I `ApiService.swift:110`; H | Match. |
| 47 | POST `/api/users/{id}/upload-profile-picture` | multipart | 200 `{"filename"}`, 403, 404, 500 | JSON string | B `editProfile.js:289`; I `ProfileView.swift:322` | Match. Validation G039. |
| 48 | GET `/api/users/{id}/followers` | path id | 200 | `User` list | B `backend-functions.js:329`, `profile.js:170`, `addParty.js:326`; H | Match. |
| 49 | GET `/api/users/{id}/following` | path id | 200 | `User` list | B `backend-functions.js:341`, `profile.js:184`, `addParty.js:327`; I `MapView.swift:690`, `InviteUsersView.swift:17`, `PartyAttendeeMapView.swift:201`, `UserLocationListView.swift:108`; H | Match. |
| 50 | GET `/api/users/{id}/follow-requests` | path id = caller | 200, 403 | `FollowRequestDto` list (`id`, `displayName`, `distinctName`, `biography`, `requestedAt` – null for requests before V11) | B `notifications.js`; H | Only for `{id}` = caller (403 otherwise) since `net-followers-and-follower-removal` (G027). |
| 51 | GET `/api/users/{userId1}/followers/{userId2}/status` | two ids | 200 | boolean | B `backend-functions.js:353`, `profile.js:202`; H | Match; G027. |
| 52 | POST `/api/users/{id}/follow?targetUserId=` | query target; path `id` ignored | 201, 400, 409 | follow / empty | B `backend-functions.js:380`, `profile.js:243`; H | Match on route; path meaning G024. |
| 53 | PUT `/api/users/{id}/followers/{followerId}` | path ids; `id` ignored | 200, 404 | follow | B `notifications.js:338` | Match; G024. |
| 54 | DELETE `/api/users/{id}/followers/{followerId}` | removes `followerId` → `id`; caller must be the follower (unfollow / withdraw) or `id` (decline / remove follower) | 204, 403, 404 | empty | B `backend-functions.js`, `profile.js` (unfollow, remove follower), `notifications.js` (decline) | Path meaning fixed by `net-followers-and-follower-removal` (G024). |
| 55 | GET `/api/users/location/{id}` | path id used as the location primary key | 200, 404 | `UserLocation` | none | **Removed** by `secure-user-location-endpoints` (PR #162); returns 404 (D022). |
| 56 | PUT `/api/users/location` | JSON `UserLocationUpdateDto` with lat/long range | 200, 400, 404 | `UserLocation` | none | **Removed** by `secure-user-location-endpoints` (PR #162); coordinates are no longer stored (D022). |
| 57 | GET `/api/users/{id}/media` | path id | 200 | `MediaDto[]` (`id`, `partyId`, `canDelete`, `uploaderId`, `uploaderHandle`, `uploaderDisplayName`, `uploadedAt`), only parties whose gallery the caller may see (private: host or joined attendee) | No client; H | Server-only; Viewer filter added by `fix-party-media-upload-and-serving` (G036), narrowed by `private-gallery-members-only`. |
| 58 | PUT `/api/users/device-token?token=` | query token, 64 hex characters | 200, 400 (validation problem), 401 | empty | No client | Single device-token route since [#353](https://github.com/htl-leo-itp-25-27-4-5BHITM/Partyhub/pull/353); entity update on the caller's row. Push unsupported. |
| 59 | GET `/api/parties/{id}/bring-along` | path id; host or joined attendee; for PUBLIC parties also anyone who can view the party (no login needed) | 200, 403, 404 | `BringAlongItemDto[]` (id, name, unit, quantity, pledged, remaining, fulfilled, pledges[userId, displayName, quantity]); `pledges` omitted for non-members; text HTML-encoded | B `advancedPartyInfos/bringAlong.js`; H `bring-along.http` | Added by `add-party-bring-along-list`; public read by `public-bring-along-list-read`. 403 only for non-members of a private party they can view; 404 when the caller cannot view the party. |
| 60 | GET `/api/parties/{id}/bring-along/events` | path id; host or joined attendee (login required, also for PUBLIC parties); `Accept: text/event-stream` | 200 (stream), 401, 403, 404 | SSE `event: changed` with `{partyId, at}` after each committed list change; `: ping` every 25 s | B `bringAlong.js`; H | Added by `add-party-bring-along-list`. Clients refetch row 59 on each event. |
| 61 | POST `/api/parties/{id}/bring-along/items` | `@Valid BringAlongItemRequest` (name 1–100 `@SafeText @NoHtml`, unit ≤30, quantity whole 1–10000); host only | 201, 400, 401, 403, 404 | `BringAlongItemDto` | B; H | Added by `add-party-bring-along-list`. |
| 62 | PUT `/api/parties/{id}/bring-along/items/{itemId}` | as row 61; host only | 200, 400, 401, 403, 404 | `BringAlongItemDto` | B; H | Added by `add-party-bring-along-list`. Quantity may drop below pledged total. |
| 63 | DELETE `/api/parties/{id}/bring-along/items/{itemId}` | host only; removes the item's pledges | 204, 401, 403, 404 | empty | B; H | Added by `add-party-bring-along-list`. |
| 64 | PUT `/api/parties/{id}/bring-along/items/{itemId}/pledge` | `@Valid BringAlongPledgeRequest` (quantity whole 1–10000); upserts the caller's pledge | 200, 400, 401, 403, 404, 409 | `BringAlongItemDto`; 409 `{error, remaining, item}` when the pledge would exceed the required quantity | B; H | Added by `add-party-bring-along-list`. |
| 65 | DELETE `/api/parties/{id}/bring-along/items/{itemId}/pledge` | caller's own pledge; idempotent | 204, 401, 403, 404 | empty | B; H | Added by `add-party-bring-along-list`. |
| 66 | GET `/api/dashboard?range=` | bearer; `range` one of `7d`, `30d` (default), `3m`, `6m`; statistics only about the caller | 200 (`Cache-Control: private, no-store`), 400 `{error}`, 401 | `DashboardDto` (counts, visibility split, invitations, capacity, top party, gender/age distribution with `withheld` below 5 guests, timeline) | B `dashboard.js`; H `dashboard.http` | Added by `host-dashboard`. |
| 67 | GET `/api/users/{id}/follow-status` | bearer; reports only the caller's own relationship to `{id}` | 200, 401 | `{"status": "following" \| "pending" \| "none"}` | B `profile.js`, `backend-functions.js`; H `follow.http` | Added by `net-followers-and-follower-removal`; replaces reading other users' follow requests. |
| 68 | GET `/api/live/events` | bearer; `Accept: text/event-stream`; one stream per tab | 200 stream, 401 | SSE: `ready` once, then `changed` with `{"kind": "notifications" \| "follows" \| "attendance", "at"}` after committed changes for the caller; `: ping` every 25 s | B `nav.js` | Added by `live-updates`; clients refetch through the regular endpoints. |
| 69 | GET `/api/live/parties/{partyId}/events` | bearer; party must be visible to the caller | 200 stream, 401, 404 | SSE: `ready`, then `changed` `{"partyId", "at"}` after committed joins, leaves and invitation changes; `: ping` every 25 s | B `advancedPartyInfos.js` | Added by `live-guest-list`. |
| 70 | GET/PUT `/api/me/settings` | bearer; JSON `UserSettingsDto` `{theme: LIGHT\|DARK\|SYSTEM}` `@NotNull` | 200, 400, 401 | `{theme}`; defaults to SYSTEM without a stored row | B `theme-boot.js`, `settings/appearance.js`; H `settings.http` | Added by `add-settings-page`. |
| 71 | GET/PUT `/api/me/notification-settings` | bearer; JSON `NotificationSettingsDto`, every field optional on PUT (null keeps the stored value) | 200, 400, 401 | full state incl. `allEnabled`, `invitationResponses`, `partyCancellations`, `unfollows` | B `settings/notifications.js`; H `notification.http` | Added by `add-settings-page`; rows 12/13 stay as aliases with the same rules. |
| 72 | GET/PUT `/api/me/privacy` | bearer; JSON `{isPrivate, acceptPendingRequests}` | 200, 409 `{code: CONFIRM_ACCEPT_REQUESTS, pendingRequests}`, 400, 401 | `{isPrivate, pendingRequests}` | B `settings/privacy.js`, `settings/index.js`; H `privacy-and-blocks.http` | Added by `add-settings-page`. |
| 73 | GET/POST/DELETE `/api/me/email-change`, POST `/api/me/email-change/resend` | bearer; POST needs `auth_time` ≤ 5 min; JSON `{newEmail}` `@Email @Size(254) @NoHtml` | 200, 201, 204, 400 `SAME_EMAIL`, 401 `REAUTH_REQUIRED`, 404 `NO_PENDING_CHANGE`, 409 `EMAIL_TAKEN`, 429 `RATE_LIMITED`, 503 `TEMPORARY_ERROR` | `{pending, newEmail, createdAt, expiresAt}` / `{code, message, field?}` | B `settings/email.js`; H `email-change.http` | Added by `add-settings-page`. |
| 74 | POST `/api/email-change/confirm`, POST `/api/email-change/not-me` | no login; JSON `{token}` (single-use, 24 h, stored hashed) | 204 / 200 `{passwordResetUrl}`, 409 `EMAIL_TAKEN`, 410 `LINK_INVALID`/`LINK_EXPIRED`, 503 | empty / `{passwordResetUrl}` / `{code, message}` | B `settings/email-confirm.js`; H `email-change.http` | Added by `add-settings-page`. Token-authorised link targets, no bearer. |
| 75 | GET `/api/me/blocks`, PUT/DELETE `/api/me/blocks/{userId}` | bearer | 200, 204, 400 (self), 401, 404 | cross-user `ProfileDto[]` | B `settings/blocked.js`, `profile.js` (block menu); H `privacy-and-blocks.http` | Added by `add-settings-page`. |
| 76 | GET `/api/users/{id}/parties` | bearer; private accounts only for the owner and accepted followers | 200, 403, 404 (blocked) | `Party` list hosted by `{id}` visible to the caller | B `profile.js`; H `user.http` | Added by `add-settings-page`; replaces the profile's client-side filter of row 14. |
| 77 | DELETE `/api/users/{id}/profile-picture` | bearer; own profile only | 204, 403 | empty | B `settings/profile.js`; H `profilePicture.http` | Added by `add-settings-page`. |

### Admin API (`admin-foundation`)

All rows: bearer with the Keycloak realm role `admin` (class-level `@RolesAllowed`); anonymous 401, any other caller 403, also with `X-User-Id`. Read-only; responses carry `Cache-Control: private, no-store`; user-supplied text is HTML-encoded. Admin tokens are refused (403) by every endpoint that needs an acting PartyHub user, e.g. `GET /api/users/me`.

| # | Method path | Request / validation | Observed statuses | Response body | Callers | Compatibility disposition |
|---|---|---|---|---|---|---|
| 78 | GET `/api/admin/stats/overview?range=` | `range` one of `7d`, `30d` (default), `3m`, `6m` | 200, 400 `{error}`, 401, 403 | `Overview` (totals, parties created and joins in range, daily/weekly series) | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 79 | GET `/api/admin/rankings/hosts?range=&limit=` | `range` as above; `limit` 1–50, default 10 | 200, 400, 401, 403 | `Ranking<HostRank>` | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 80 | GET `/api/admin/rankings/parties?range=&limit=` | as row 79; order: guests, favorites, newest | 200, 400, 401, 403 | `Ranking<PartyRank>` | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 81 | GET `/api/admin/rankings/followed?limit=` | `limit` 1–50, default 10; accepted follows, no range | 200, 400, 401, 403 | `Ranking<FollowedRank>` (`range` null) | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 111 | GET `/api/admin/stats/dashboard?range=&limit=` | as rows 78 and 79 | 200, 400, 401, 403 | `{overview, topHosts[], topParties[], mostFollowed[]}` of one moment and database snapshot; `totals.activeGuests` (different people) and `activeJoins` count only parties that are not over; `topParties[].hostHandle` is null without a host | B `admin/admin.js`; H `admin.http` | Added by `admin-number-accuracy`. |
| 82 | GET `/api/admin/users?q=&page=&size=` | `q` ≤ 100, no control characters, `%`/`_` literal; `page` ≥ 0; `size` 1–50, default 20 | 200, 400, 401, 403 | `Page<UserSummary>`; includes private accounts, ignores blocks | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 83 | GET `/api/admin/users/{id}` | `id` positive | 200, 400, 401, 403, 404 | `UserDetail` (handle, display name, e-mail, privacy, counts, up to 50 hosted parties; no phone, birth date or location) | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 84 | GET `/api/admin/parties?q=&page=&size=` | as row 82, matched against the title | 200, 400, 401, 403 | `Page<PartySummary>`; includes private parties | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |
| 85 | GET `/api/admin/parties/{id}` | `id` positive | 200, 400, 401, 403, 404 | `PartyDetail` (no guest list, invitations, location or media) | B `admin/admin.js`; H `admin.http` | Added by `admin-foundation`. |

### Content reports (`content-reports`)

Reporters stay anonymous: no endpoint used by the reported person exposes reports. Admin rows follow the admin API rules above (401/403, `no-store`, HTML-encoded text).

| # | Method path | Request / validation | Observed statuses | Response body | Callers | Compatibility disposition |
|---|---|---|---|---|---|---|
| 86 | POST `/api/reports` | bearer (party user; admin tokens 403); `@Valid` `ReportRequest` `{targetType: USER\|PARTY\|MEDIA, targetId > 0, category, text ≤ 500}`; category must fit the target; `OTHER` needs text | 201 `{status: REPORTED}`, 200 `{status: ALREADY_REPORTED}`, 400 (invalid or `own_content`), 401, 403, 404 (missing or not visible, same body), 429 (20 reports in 24 h) | status map | B `report-dialog.js`; H `reports.http` | Added by `content-reports`. |
| 87 | GET `/api/reports/categories` | bearer | 200, 401 | map target type → `[{value, label, requiresText}]` | B `report-dialog.js`; H `reports.http` | Added by `content-reports`. |
| 88 | GET `/api/admin/reports?targetType=&status=&priority=&page=&size=` | admin; `targetType` optional; `priority` `HIGH`/`NORMAL`/`LOW` optional; `status` `OPEN`/`IN_REVIEW` (default both); `size` 1–50 | 200, 400, 401, 403 | `QueuePage` grouped by target, highest priority first: snapshot, `targetExists`, `priority`, report count, counts per category, oldest/newest | B `admin/admin.js`; H `reports.http` | Added by `content-reports`. |
| 89 | GET `/api/admin/reports/{targetType}/{targetId}` | admin | 200, 400, 401, 403, 404 | `TargetDetail` with `priority`, `priorityManual`, `automaticPriority` (null when nothing is pending) and all reports (category, text, reporter handle, status, reviewer, resolution, note) | B `admin/admin.js` | Added by `content-reports`. |
| 90 | POST `/api/admin/reports/{targetType}/{targetId}/review` | admin; no body | 200 `{inReview}`, 400, 401, 403, 409 (nothing pending) | count | B `admin/admin.js` | Added by `content-reports`. |
| 91 | POST `/api/admin/reports/{targetType}/{targetId}/resolve` | admin; `@Valid` `{outcome: DISMISSED\|ACTION_TAKEN, note ≤ 1000}` | 200 `{resolved}`, 400, 401, 403, 409 (nothing pending) | count; each reporter gets one `REPORT_REVIEWED` system notification | B `admin/admin.js`; H `reports.http` | Added by `content-reports`. |
| 106 | POST `/api/admin/reports/{targetType}/{targetId}/priority` | admin; `@Valid` `{priority: HIGH\|NORMAL\|LOW\|AUTOMATIC}` | 200, 400, 401, 403, 409 (nothing pending) | `{previous, priority, manual}`; audited as `SET_REPORT_PRIORITY` | B `admin/admin.js`; H `reports.http` | Added by `report-priorities`. |

`NotificationDto` (rows of `/api/notifications`) gains `type` (`null`, or `REPORT_REVIEWED` for system notifications); system notifications have `senderId: null` and no party. `?type=REPORT_REVIEWED` filters by the stored type.

### Moderation (`admin-moderation`)

Admin rows follow the admin API rules above. Every admin write records an `admin_action` audit entry in the same transaction. Any endpoint that needs an acting party user answers a suspended account with **403** `{error: ACCOUNT_SUSPENDED, permanent, duration, customAmount, customUnit, durationLabel, startsAt, endsAt, category, categoryLabel, message}` (never the internal note or the admin). Parties of suspended hosts answer like missing parties (404) and are left out of every list; suspended users are left out of search, follower/following and guest lists, and their profiles answer 404.

| # | Method path | Request / validation | Observed statuses | Response body | Callers | Compatibility disposition |
|---|---|---|---|---|---|---|
| 92 | GET `/api/account/suspension` | bearer; the one party-user endpoint a suspended account may use | 200, 401 | `{suspended: false}` or the suspension details plus `remainingSeconds` (null when permanent) and `canceledParties[{title, startsAt}]` | B `suspended/suspended.js`; H `moderation.http` | Added by `admin-moderation`. |
| 93 | GET `/api/admin/users/{id}/suspensions` | admin | 200, 401, 403, 404 | suspension history, newest first, incl. internal notes | B `admin/admin.js` | Added by `admin-moderation`. |
| 94 | GET `/api/admin/users/{id}/suspension-preview?duration=&customAmount=&customUnit=` | admin; duration `DAYS_7`, `MONTH_1`, `MONTHS_6`, `YEAR_1`, `PERMANENT`, `CUSTOM`; `CUSTOM` needs `customAmount` (whole number ≥ 1) and `customUnit` (`MINUTES`, `HOURS`, `DAYS`, `MONTHS`), at most 5 years (400 `suspension_too_long`); both are refused otherwise; 400 `suspension_already_over` when an active suspension would already have ended | 200, 400, 401, 403, 404 | `{parties, people, partyTitles}` that would be canceled | B `admin/admin.js` | Added by `admin-moderation`. |
| 95 | POST `/api/admin/users/{id}/suspensions` | admin; `@Valid` `{duration, customAmount, customUnit (as in 94), category (user categories), userMessage ≤ 500, internalNote ≤ 1000}` | 201, 400, 401, 403, 404, 409 (already suspended) | `SuspensionResult` (end, canceled parties, resolved reports, Keycloak result) | B `admin/admin.js`; H `moderation.http` | Added by `admin-moderation`. |
| 96 | PATCH `/api/admin/users/{id}/suspensions/active` | admin; `{duration, customAmount, customUnit, internalNote}`; counted from the original start, 400 `suspension_already_over` when that end has passed; extending cancels again | 200, 400, 401, 403, 404, 409 (not suspended) | `SuspensionResult` | B `admin/admin.js` | Added by `admin-moderation`. |
| 97 | POST `/api/admin/users/{id}/suspensions/active/lift` | admin; `{internalNote}` | 200, 400, 401, 403, 404, 409 | `SuspensionResult` | B `admin/admin.js`; H `moderation.http` | Added by `admin-moderation`. |
| 98 | GET `/api/admin/parties/{id}/cancel-preview` | admin | 200, 401, 403, 404 | `{parties: 1, people}` incl. the host | B `admin/admin.js` | Added by `admin-moderation`. |
| 99 | POST `/api/admin/parties/{id}/cancel` | admin; `{category (party categories), userMessage ≤ 500, internalNote ≤ 1000}`; removes the party like a host deletion | 200, 400, 401, 403, 404 | `{notified, resolvedReports}` | B `admin/admin.js`; H `moderation.http` | Added by `admin-moderation`. |
| 100 | GET `/api/admin/parties/{id}/media` | admin | 200, 401, 403, 404 | `[{id, uploaderHandle, uploadedAt}]` | B `admin/admin.js` | Added by `admin-moderation`. |
| 101 | GET `/api/admin/media/{id}/image` | admin | 200 (image, `no-store`), 401, 403, 404 | image bytes | B `admin/admin.js` | Added by `admin-moderation`. |
| 102 | POST `/api/admin/media/{id}/remove` | admin; `{category (photo categories), internalNote ≤ 1000}` | 200, 400, 401, 403, 404 | `{uploaderNotified, resolvedReports}` | B `admin/admin.js`; H `moderation.http` | Added by `admin-moderation`. |
| 103 | GET `/api/admin/audit?action=&targetType=&targetId=&admin=&page=&size=` | admin; `size` 1–50 | 200, 400, 401, 403 | page of audit entries, newest first (snapshot, category, messages, affected) | B `admin/admin.js`; H `moderation.http` | Added by `admin-moderation`. |
| 107 | GET `/api/admin/account/security` | admin; own account from the token | 200, 401, 403, 503 (`keycloak_unavailable`) | `{username, sessions[{id, device, os, browser, ipAddress, startedAt, lastAccessAt, current}], authenticators[{id, name, createdAt}]}`, `no-store` | B `admin/account-settings.js`; H `admin.http` | Added by `admin-account-devices`. |
| 108 | DELETE `/api/admin/account/sessions` | admin; ends all sessions except the current one | 200, 401, 403, 503 | `{ended}` | B `admin/account-settings.js`; H `admin.http` | Added by `admin-account-devices`. |
| 109 | DELETE `/api/admin/account/sessions/{id}` | admin; own sessions only | 200, 401, 403, 404, 409 (`current_session`), 503 | `{ended}` | B `admin/account-settings.js`; H `admin.http` | Added by `admin-account-devices`. |
| 110 | DELETE `/api/admin/account/authenticators/{id}` | admin; own authenticators only; sign-in within 5 minutes | 200, 401, 403, 404, 409 (`reauth_required`, `last_authenticator`), 503 | `{remaining}` | B `admin/account-settings.js`; H `admin.http` | Added by `admin-account-devices`. |
| 104 | GET/PUT `/api/me/settings/language-region` | bearer; JSON `LanguageRegionDto` `{locale, formatRegion, dateFormat: DMY\|MDY\|ISO, timeFormat: H12\|H24, numberRegion, weekStart: MON\|SAT\|SUN}`, every field nullable (= Automatic), PUT replaces all six; `locale` `@SupportedLocale` (complete registry language), regions `[A-Z]{2}` | 200, 400 `invalid_input` with `fields[{field, code}]` (e.g. `locale`/`supported_locale`), 401 | the six fields; a stored language that is no longer complete reads as `null` | H `language-region.http` (browser caller follows in task 6.2) | Added by `add-internationalization`. After a successful PUT the backend mirrors `locale` to the Keycloak user attribute (Keycloak code, e.g. `nb`→`no`); a mirror failure does not fail the request. |
| 105 | POST `/api/me/settings/language-region/sync` | bearer; JSON `{guestLocale?}` (≤ 35 chars; unknown or incomplete values ignored) | 200, 400, 401 | `LanguageRegionDto` (effective settings) | H `language-region.http` (browser caller follows in task 6.5) | Added by `add-internationalization`. Order: stored language → token `locale` claim → `guestLocale`; adopts only while the account has no language; resets Keycloak when the claim differs. |

### Support tickets (`support-tickets`)

Users only reach their own tickets (someone else's ticket answers 404 like a missing one). While suspended, a user may only read and write their appeals; every other ticket request gets the suspension response (403 `ACCOUNT_SUSPENDED`). Admin tokens get 403 on the user endpoints. Text in responses is HTML-encoded; responses are `no-store`. Users see admin messages as `fromTeam` without a name. Limits: 5 tickets that are not closed (409 `too_many_open_tickets`), 10 new tickets in 24 h (429 `too_many_tickets`), 100 messages per ticket (409 `ticket_full`).

| # | Method + path | Auth / input | Responses | Body | Callers | Notes |
|---|---|---|---|---|---|---|
| 111 | GET `/api/support/tickets` | bearer (party user, not suspended) | 200, 401, 403 | `[{id, category, subject, status, messages, createdAt, lastActivityAt}]`, newest activity first | B `settings/support.js`; H `support.http` | Added by `support-tickets`. |
| 112 | POST `/api/support/tickets` | bearer (not suspended); `@Valid` `{category: QUESTION\|PROBLEM\|ACCOUNT\|OTHER, subject 1–120, message 1–2000}`, no HTML | 201, 400, 401, 403, 409 `too_many_open_tickets`, 429 `too_many_tickets` | `TicketDetail` `{id, category, subject, status, canWrite, messages, maxMessages, createdAt, lastActivityAt, closedAt, conversation[{id, fromTeam, admin: null, body, createdAt}]}` | B `settings/support.js`; H `support.http` | Added by `support-tickets`. |
| 113 | GET `/api/support/tickets/{id}` | bearer; own ticket; suspended users only their appeals | 200, 401, 403, 404 | `TicketDetail` | B `settings/support.js`; H `support.http` | Added by `support-tickets`. |
| 114 | POST `/api/support/tickets/{id}/messages` | bearer; own ticket; `@Valid` `{message 1–2000}` | 200, 400, 401, 403, 404, 409 (`ticket_closed`, `ticket_full`) | `TicketDetail`; an answered ticket becomes `OPEN` | B `settings/support.js`, `suspended/suspended.js`; H `support.http` | Added by `support-tickets`. |
| 115 | POST `/api/support/tickets/{id}/close` | bearer; own ticket; no body | 200, 401, 403, 404, 409 `ticket_status_conflict` | `TicketDetail` | B `settings/support.js`; H `support.http` | Added by `support-tickets`. No notification. |
| 116 | GET `/api/support/appeal` | bearer; also for suspended accounts | 200, 401, 403 (admin) | `{suspended, appeal: TicketDetail \| null}` for the active suspension | B `suspended/suspended.js`; H `support.http` | Added by `support-tickets`. |
| 117 | POST `/api/support/appeal` | bearer; suspended accounts; `@Valid` `{message 1–2000}` | 201, 400, 401, 409 (`not_suspended`, `appeal_exists`, `too_many_open_tickets`), 429 | `TicketDetail` with category `APPEAL`, `subject: null` | B `suspended/suspended.js`; H `support.http` | Added by `support-tickets`. One appeal per suspension. |
| 118 | GET `/api/admin/tickets?status=&category=&page=&size=` | admin; `status` `OPEN`/`IN_PROGRESS`/`ANSWERED`/`CLOSED` (default: not closed); `category` incl. `APPEAL`; `size` 1–50 | 200, 400, 401, 403 | `{page, size, total, items[{id, category, subject, status, userId, userHandle, messages, createdAt, lastActivityAt, waitingSince}]}`; waiting (open, in progress) first, longest waiting first; closed: newest first | B `admin/tickets.js`; H `support.http` | Added by `support-tickets`. |
| 119 | GET `/api/admin/tickets/{id}` | admin | 200, 401, 403, 404 | `{ticket: TicketDetail (admin usernames on team messages), user{id, handle, displayName, suspended}, suspension (appeals only){id, startsAt, endsAt, permanent, active, liftedAt, category, categoryLabel, durationLabel}}` | B `admin/tickets.js` | Added by `support-tickets`. |
| 120 | POST `/api/admin/tickets/{id}/messages` | admin; `@Valid` `{message 1–2000}` | 200, 400, 401, 403, 404, 409 (`ticket_closed`, `ticket_full`) | admin detail; status `ANSWERED`; `SUPPORT_TICKET_ANSWERED` notification; audited as `REPLY_TICKET` | B `admin/tickets.js` | Added by `support-tickets`. |
| 121 | POST `/api/admin/tickets/{id}/status` | admin; `@Valid` `{status: IN_PROGRESS\|CLOSED\|OPEN}` | 200, 400, 401, 403, 404, 409 `ticket_status_conflict` | admin detail; `IN_PROGRESS` sends `SUPPORT_TICKET_IN_PROGRESS`, closing sends `SUPPORT_TICKET_CLOSED`; audited as `CHANGE_TICKET_STATUS` | B `admin/tickets.js` | Added by `support-tickets`. |
| 122 | GET `/api/admin/tickets/attention?since=` | admin; `since` optional ISO date-time (the previous `checkedAt`) | 200, 400 `invalid_input`, 401, 403 | `{open, newSince, latest: queue entry or null, checkedAt}`; `open` counts status `OPEN`; `newSince` those whose `waitingSince` is after `since` (0 without it); `no-store` | B `admin/ticket-alerts.js`; H `support.http` | Added by `admin-ticket-alerts`. |

New `NotificationDto.type` values: `SUPPORT_TICKET_IN_PROGRESS`, `SUPPORT_TICKET_ANSWERED`, `SUPPORT_TICKET_CLOSED` (message keys `notifications.system.support.inProgress|answered|closed[Appeal]`, params `subject`, `ticket`). The audit log (row 103) accepts `targetType=TICKET` and the actions `REPLY_TICKET`, `CHANGE_TICKET_STATUS`. `GET /api/admin/stats/dashboard` adds `overview.totals.waitingTickets` (open, i.e. waiting for the team; since `admin-dashboard-polish`).

New `NotificationDto.type` values: `PARTY_CANCELED_BY_ADMIN`, `PARTY_CANCELED_HOST_UNAVAILABLE` (no reason given), `MEDIA_REMOVED_BY_ADMIN`; all without sender and party link.

## Client calls without a matching endpoint

| Client call site | Call | Nearest backend contract | Disposition |
|---|---|---|---|
| B `backend-functions.js:112` | POST `/api/party/{id}` | Row 18 PUT `/api/parties/{id}` | Stale singular route (G006). D024: no redirect; fix the client. |
| B `gallery.js` (`loadMediaImage`) | GET `/api/media/{id}` via `apiCall` → blob URL | `MediaResource.getMedia` (public party, or host/joined attendee of a private party; 404 otherwise) | Route added by `fix-party-media-upload-and-serving` (G036). |
| B `script.js:4,50` | `${BASE_URL}/api/users`, `/api/media/1` on an old remote host | Rows 37 / none | Prototype script (inventory); retire or fix in Step 12 backlog. |
| B `index.js:396` | GET `/api/users/{id}/location` | Row 55 uses `/api/users/location/{id}` | Client call removed by `secure-user-location-endpoints` (PR #162). |
| I `Partynotificationsystem.swift:390` | GET `/api/party/{id}/attendees` | Rows 23/24 | Stale singular route (G006). |
| I `Partynotificationsystem.swift:419` | GET `/api/party/{id}` | Row 16 | Stale singular route (G006). |
| I `PartyView/PartyDetailView.swift:339` | PUT `/api/party/{id}?user=` | Row 18 | `#if DEBUG` simulation, unreachable; remove with G006. |
| I `Partynotificationsystem.swift:567`, `PartyHubiOSApp.swift:279` | POST `/api/users/{id}/device-token` | Rows 19/58 (PUT, query token, caller-derived) | Method/path/payload mismatch; push unsupported (D020, G044). |

Endpoints with no browser or iOS caller: 5, 9, 10, 12, 13, 19, 25, 26, 27, 32-36, 40, 57, 58. Being server-only is not a defect by itself. Rows 12/13/26 have accepted client-facing requirements whose UI support is tracked in G045/G014.

## README and static OpenAPI claims

| Source | Claim | Disposition |
|---|---|---|
| README:140 | `/api/auth/*` | No such resource. Identity is Keycloak plus rows 1/41 (G004). Correct in Step 12. |
| README:141 | `/api/users/*` | Exists (rows 12-13, 36-58). |
| README:142 | `/api/parties/*` | Exists (rows 14-29). |
| README:143 | `/api/categories/*` | No resource. Parties use `theme` (PARTY-11). Stale documentation (G004). |
| README:144 | `/api/media/*` | No resource. Media is party/user scoped (rows 26, 29, 57) plus the missing serving route (G036). |
| README:145 | `/api/invitations/*` | Exists (rows 2-7). |
| README:146 | `/api/follow/*` | No resource. Follow operations are under `/api/users/{id}/...` (rows 48-54). |
| `openapi.yaml` (root, 48 operations) | Documents 46 of the 58 endpoints. It omits rows 1, 5-7, 12, 13, 19, 23-26 and 58, lists `POST /api/parties/{id}/media` instead of row 26's `/{partyId}/media/upload`, and lists a non-existent `GET /api/media/{id}` | Stale hand-written document outside `META-INF`, so it is not served; `/q/openapi` is generated from annotations (G063). |

## Verification

- All 58 inventoried endpoints appear once, in inventory order.
- Every browser/iOS `/api/` call site found by `grep` over `*.js`, `*.html` and `*.swift` (excluding `._*` AppleDouble files) is either listed in a row's Callers column or in the unmatched table. Dynamic URL construction outside literal `/api/` strings was not traced.
- Every README route claim and every static OpenAPI operation is dispositioned.
