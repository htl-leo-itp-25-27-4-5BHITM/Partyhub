# social-and-notifications Specification

## Purpose
Defines PartyHub's social graph and notification behavior, including one-way follow requests, mutual-contact evaluation, private-party invite eligibility, notification-center actions, profile search, and profile party visibility.

## Requirements

### Requirement: Social relationships use a follow-request model
The system SHALL model each follow as an independent directed relationship from an authenticated requester/follower to a different target/recipient. A follow of a public account SHALL be accepted immediately. A follow of a private account SHALL begin as pending, only its recipient SHALL accept or reject it, and acceptance SHALL create one accepted one-way relationship without creating the reverse relationship. Mutual contact SHALL require accepted relationships in both directions. Follows between users where one blocks the other SHALL be rejected.

#### Scenario: User initiates a follow
- **WHEN** authenticated user A requests to follow different private user B and no A-to-B relationship exists
- **THEN** the system SHALL create one pending A-to-B follow request instead of an accepted or reverse relationship

#### Scenario: User follows a public account
- **WHEN** authenticated user A follows different public user B and no A-to-B relationship exists
- **THEN** the system SHALL create one accepted A-to-B relationship without creating B-to-A
- **AND** it SHALL record that A started following B
- **AND** B SHALL receive one new-follower notification

#### Scenario: Recipient accepts a follow request
- **WHEN** target user B accepts A's pending A-to-B follow request
- **THEN** the system SHALL change that request to one accepted A-to-B relationship
- **AND** it SHALL NOT create or accept B-to-A automatically

#### Scenario: Mutual contact is evaluated
- **WHEN** the system determines whether users A and B are mutual contacts
- **THEN** it SHALL require accepted A-to-B and B-to-A relationships
- **AND** a pending or missing direction SHALL make mutual contact false

#### Scenario: User attempts to follow themselves
- **WHEN** authenticated user A requests an A-to-A follow
- **THEN** the system SHALL reject the request without creating a relationship

#### Scenario: User attempts to follow across a block
- **WHEN** A requests to follow B while A blocks B or B blocks A
- **THEN** the system SHALL reject the request without creating a relationship or notification

#### Scenario: Pending request is repeated
- **WHEN** A requests B while one pending A-to-B request already exists
- **THEN** the system SHALL keep the single pending relationship without creating a duplicate

#### Scenario: Accepted request is repeated
- **WHEN** A requests B while an accepted A-to-B relationship already exists
- **THEN** the system SHALL keep that accepted relationship without creating a duplicate or changing it to pending

#### Scenario: Non-recipient attempts acceptance
- **WHEN** a user other than B attempts to accept A's pending request to B
- **THEN** the system SHALL reject the action and leave the relationship pending

#### Scenario: Requester cancels a pending request
- **WHEN** requester A cancels the pending A-to-B request
- **THEN** the system SHALL remove A-to-B and leave B-to-A unchanged

#### Scenario: Recipient rejects a pending request
- **WHEN** recipient B rejects the pending A-to-B request
- **THEN** the system SHALL remove A-to-B and leave B-to-A unchanged

#### Scenario: Follower stops following
- **WHEN** follower A removes their accepted A-to-B relationship
- **THEN** the system SHALL remove A-to-B and leave B-to-A unchanged

#### Scenario: Recipient removes a follower
- **WHEN** recipient B removes accepted follower A
- **THEN** the system SHALL remove A-to-B and leave B-to-A unchanged

#### Scenario: One direction is removed from a mutual contact
- **WHEN** A-to-B and B-to-A are accepted and either directed relationship is removed
- **THEN** the users SHALL no longer be mutual contacts
- **AND** the other accepted direction SHALL remain unchanged

### Requirement: Private party invitations are limited to mutual contacts
The system SHALL allow private-party invitations only for mutual contacts, where mutual contacts are users who follow each other through accepted one-way follow relationships.

#### Scenario: Host selects private invitees
- **WHEN** a host opens the private-party invitation selector
- **THEN** the system SHALL allow selection only from users who have a mutual accepted follow relationship with the host

#### Scenario: Backend receives private invite for non-mutual user
- **WHEN** a private-party create or update request includes an invitee who is not a mutual contact of the host
- **THEN** the backend SHALL reject that invitation

### Requirement: Notification center is the primary action surface for invites and follow requests
The system SHALL use the authenticated recipient's notification center as the primary place to review and act on current private-party invitations and follow requests, and to review follow-acceptance, invitation/attendance outcome, party-update, and party-cancellation information. Each committed state-changing domain transition SHALL supply at most one typed event for each intended recipient; failed, denied, or repeated no-op actions SHALL NOT create an event. Action availability SHALL be derived from current invitation or follow state rather than message text, and notification delivery failure SHALL NOT invalidate the committed domain transition.

#### Scenario: User receives a party invitation
- **WHEN** the stored host commits a new or renewed pending private-party invitation
- **THEN** the invited recipient SHALL receive one actionable invitation item in their notification center

#### Scenario: Pending invitation is withdrawn
- **WHEN** the stored host commits withdrawal of a pending invitation
- **THEN** the former recipient SHALL receive one invitation-withdrawn event
- **AND** the obsolete invitation action SHALL no longer be available

#### Scenario: Host receives invitation or attendance outcome
- **WHEN** an invited user accepts or joins, declines, or a joined non-host leaves a party
- **THEN** the stored host SHALL receive one event describing the committed transition
- **AND** the acting user SHALL NOT receive a duplicate self-notification for that action

#### Scenario: User receives a follow request
- **WHEN** authenticated requester A commits a new pending follow request to target B
- **THEN** target B SHALL receive one actionable follow-request item in their notification center

#### Scenario: Requester receives follow acceptance
- **WHEN** target B accepts A's pending follow request
- **THEN** requester A SHALL receive one follow-accepted event
- **AND** accepting target B SHALL NOT receive a duplicate self-notification for that acceptance

#### Scenario: User receives party change notification
- **WHEN** the stored host commits a material party update
- **THEN** each current joined non-host attendee and each current pending invitee other than the actor SHALL receive at most one party-update event
- **AND** a recipient whose only new relevance is an invitation issued by that same transaction SHALL receive the invitation action without a duplicate party-update event

#### Scenario: User receives party cancellation notification
- **WHEN** the stored host commits party cancellation
- **THEN** each current joined non-host attendee and each current pending invitee other than the actor SHALL receive at most one cancellation event
- **AND** that event SHALL retain a bounded party snapshot after the party is removed

#### Scenario: Domain action has no committed state change
- **WHEN** a follow, invitation, attendance, update, or cancellation action is denied, fails validation, targets missing state, or repeats an already-current state
- **THEN** the system SHALL NOT create a notification event or duplicate an existing action item

#### Scenario: User acts on stale notification content
- **WHEN** a user opens an invitation or follow action whose authoritative domain state is no longer pending
- **THEN** the system SHALL show the current non-actionable state and SHALL NOT replay or reverse the completed transition

#### Scenario: User manages notification state
- **WHEN** a user marks their informational notification as read or deletes it
- **THEN** the system SHALL persist the requested notification state change without changing the underlying follow, invitation, attendance, or party state

### Requirement: Profiles support social discovery and party context
PartyHub SHALL provide authenticated profile discovery and party context through shared backend contracts with explicit client scope. The browser SHALL support profile search, another-user profile navigation, social actions and profile party context, subject to account privacy and blocks. The iOS minimum SHALL support the authenticated user's own profile and accepted follower/following counts; browser-only social controls SHALL NOT imply iOS parity.

#### Scenario: User searches for another user
- **WHEN** an authenticated user searches by a supported profile identifier
- **THEN** the system SHALL search the distinct profile handle case-insensitively and return matching bounded profile summaries, leaving out users who block or are blocked by the searcher
- **AND** it SHALL allow navigation to the selected profile

#### Scenario: User views another profile
- **WHEN** an authenticated user opens another user's profile
- **THEN** the system SHALL show the bounded cross-user profile projection and the relationship context that the privacy and blocking rules allow that viewer

#### Scenario: Profile-created parties are listed
- **WHEN** an authenticated user who may see the profile content views parties created by another user from that user's profile
- **THEN** the system SHALL show public parties and private parties to which the viewing user was invited
- **AND** opening the profile SHALL NOT grant additional private-party access

#### Scenario: Profile parties of a private account are requested by a non-follower
- **WHEN** a user who is not an accepted follower requests the profile party list of a private account
- **THEN** the system SHALL reject the request as forbidden

#### Scenario: User views their own created parties
- **WHEN** an authenticated user views the party context on their own profile
- **THEN** the system SHALL show the parties they host that are available under the party visibility contract

#### Scenario: Anonymous caller requests profile discovery
- **WHEN** a caller without an authenticated PartyHub session searches for users or requests profile/social data
- **THEN** the system SHALL reject the profile/social request without returning user or relationship data

#### Scenario: iOS user opens their own profile
- **WHEN** an authenticated iOS user opens the profile surface
- **THEN** the client SHALL show the backend-resolved self profile and accepted follower/following counts
- **AND** the absence of cross-user search or follow controls SHALL NOT be treated as a failure of this iOS minimum

### Requirement: Profile and social reads use audience-specific projections
PartyHub SHALL return explicit audience-specific profile projections rather than serializing internal user records. A cross-user profile SHALL include only the numeric profile reference, display name, distinct handle, biography, profile-picture reference or placeholder, accepted follower/following counts, and whether the account is private. An authenticated self projection MAY additionally include provider username, email, phone number, gender, birth date and pending e-mail change state. Keycloak subject links, device tokens and other internal fields SHALL NOT be returned by profile search, profile reads, relationship status, follow lists or pending-request reads. Gender and birth date SHALL NOT appear in any projection other than the self projection.

#### Scenario: Search returns a bounded profile summary
- **WHEN** an authenticated user searches for profiles
- **THEN** each result SHALL contain only the profile reference, display name, distinct handle and profile-picture reference or placeholder needed for selection

#### Scenario: Cross-user profile is returned
- **WHEN** an authenticated user reads another user's profile
- **THEN** the response SHALL use the bounded cross-user projection including the private flag
- **AND** it SHALL exclude email, phone number, gender, birth date, provider username, Keycloak subject and device token

#### Scenario: Self profile is returned
- **WHEN** an authenticated user reads their own profile
- **THEN** the response MAY include that user's provider username, email, phone number, gender, birth date and pending e-mail change state in addition to the cross-user fields
- **AND** it SHALL exclude Keycloak subject and device token

#### Scenario: Accepted follow list is returned
- **WHEN** an authenticated profile viewer who may see the profile content requests accepted followers or following users
- **THEN** the system SHALL return only accepted relationships and a bounded cross-user profile projection for each listed user, leaving out users who block or are blocked by the viewer

#### Scenario: Pending follow requests are read
- **WHEN** an authenticated user requests their pending incoming follow requests
- **THEN** the system SHALL return only requests addressed to that user using bounded requester summaries
- **AND** another user SHALL NOT read that pending inbox by changing a path identifier

#### Scenario: Relationship status is read
- **WHEN** an authenticated user requests follow status with a target user
- **THEN** the system SHALL report only the caller's directed relationship to that target
- **AND** path or query identifiers SHALL NOT authorize inspection as another actor

### Requirement: Authenticated users manage only their own editable profile
PartyHub SHALL allow an authenticated user to update only their own display name, distinct handle, phone number, biography, gender and birth date from the edit-profile settings sub-page. The e-mail address SHALL change only through the e-mail change flow; a profile update SHALL NOT change it. Gender and birth date SHALL be optional; gender SHALL be one of male, female, diverse or not specified, and a birth date SHALL lie in the past. Database ID, provider username, Keycloak subject, device token and other internal fields SHALL remain outside profile editing. The distinct handle SHALL identify at most one profile, SHALL be 3 to 30 characters and SHALL contain only letters, digits, dots and underscores when it is changed; an unchanged older handle SHALL stay valid. The browser SHALL show validation errors at the field, enable saving only when a value changed, show progress and the result of saving, and ask before leaving the page with unsaved changes.

#### Scenario: User updates their editable profile fields
- **WHEN** an authenticated user submits valid editable values for their own profile
- **THEN** the system SHALL persist those values and return the updated self profile projection

#### Scenario: Profile update contains an e-mail address
- **WHEN** a profile update includes a different e-mail address
- **THEN** the system SHALL ignore that field and keep the stored e-mail unchanged

#### Scenario: User leaves gender and birth date empty
- **WHEN** an authenticated user saves their profile without gender or birth date
- **THEN** the system SHALL accept the update and store no value for the empty fields

#### Scenario: User submits a birth date in the future
- **WHEN** an authenticated user submits a birth date that is not in the past
- **THEN** the system SHALL reject the update without partially changing the stored profile

#### Scenario: User attempts to update another profile
- **WHEN** an authenticated user targets another user's profile for an update
- **THEN** the system SHALL reject the update without changing that profile

#### Scenario: Update includes an internal or immutable field
- **WHEN** a profile update attempts to change the database ID, provider username, Keycloak subject, device token or another non-editable field
- **THEN** the system SHALL reject or ignore that field without changing the protected value

#### Scenario: Distinct handle conflicts with another profile
- **WHEN** a user selects a distinct handle already assigned to another profile
- **THEN** the system SHALL reject the conflicting update, preserve the user's previous handle and the browser SHALL show the error at the handle field

#### Scenario: Profile update fails validation
- **WHEN** any submitted editable value fails the accepted profile validation contract
- **THEN** the system SHALL reject the update without partially changing the stored profile

#### Scenario: Nothing was changed
- **WHEN** a user opens the edit-profile sub-page and changes no value
- **THEN** the save button SHALL be disabled

#### Scenario: User leaves with unsaved changes
- **WHEN** a user changed a field and navigates away without saving
- **THEN** the browser SHALL ask whether to discard the changes and stay on the page if the user declines

### Requirement: Profile pictures are authenticated profile content and self-managed
PartyHub SHALL make a profile picture or stable placeholder available as part of the authenticated profile-viewing contract. Only the authenticated profile owner SHALL upload or replace that picture. User-supplied profile pictures SHALL be non-empty JPEG, PNG, GIF, or WebP content no larger than 5 MiB, and a successful replacement SHALL leave exactly one current logical picture reference without exposing a filesystem path.

#### Scenario: Authenticated viewer requests a custom profile picture
- **WHEN** an authenticated profile viewer requests the current picture for a profile that has a stored image
- **THEN** the system SHALL return that image using its validated image media type and a bounded cache or version reference

#### Scenario: Profile has no usable custom picture
- **WHEN** an authenticated profile viewer requests a profile whose custom picture reference or backing file is absent or unusable
- **THEN** the system SHALL return or direct the client to a stable profile-picture placeholder without exposing storage details

#### Scenario: Anonymous caller requests profile-picture content
- **WHEN** a caller without an authenticated PartyHub session requests profile-picture content or filename metadata
- **THEN** the system SHALL reject the request consistently with authenticated profile and social reads

#### Scenario: Profile owner uploads a valid picture
- **WHEN** an authenticated user uploads a valid picture for their own profile
- **THEN** the system SHALL make the new picture the single current logical picture and return a bounded reference that clients can use to refresh it

#### Scenario: User uploads a picture for another profile
- **WHEN** an authenticated user attempts to upload or replace another user's profile picture
- **THEN** the system SHALL reject the action without changing that profile's current picture

#### Scenario: Profile-picture upload is invalid
- **WHEN** a profile-picture upload is empty, larger than 5 MiB, or is not JPEG, PNG, GIF, or WebP image content
- **THEN** the system SHALL reject it without changing the current picture or creating a new logical picture reference

#### Scenario: Profile-picture replacement fails
- **WHEN** storage or metadata persistence fails while replacing a current profile picture
- **THEN** the system SHALL report failure and preserve the previously usable current picture and reference

#### Scenario: Client refreshes a replaced profile picture
- **WHEN** a browser or iOS client completes a successful self profile-picture upload
- **THEN** it SHALL invalidate stale cached picture state and display the new server-backed picture or the server-defined placeholder on a later load

### Requirement: Notification-center state is recipient-scoped and explicitly typed
PartyHub SHALL expose notification-center state only to its authenticated recipient. Each informational notification SHALL carry an explicit event type, recipient, actor when applicable, creation time, read state, bounded display content, and an optional party reference or cancellation snapshot. Type and action behavior SHALL NOT be inferred from localized message text. Lists SHALL be ordered newest first with deterministic tie handling.

#### Scenario: Recipient lists their notifications
- **WHEN** an authenticated user requests their notification list
- **THEN** the system SHALL return only that recipient's notification items ordered newest first with deterministic tie handling

#### Scenario: Anonymous caller requests notifications
- **WHEN** a caller without an authenticated PartyHub session requests notification state
- **THEN** the system SHALL reject the request without returning notification data

#### Scenario: Recipient filters by event type
- **WHEN** an authenticated recipient supplies a supported notification event-type filter
- **THEN** the system SHALL match the explicit stored event type rather than words in the display message

#### Scenario: Recipient filters by party
- **WHEN** an authenticated recipient supplies a party filter
- **THEN** the system SHALL return only their events associated with that party
- **AND** cancellation snapshots SHALL remain queryable without requiring the deleted party row

#### Scenario: Recipient searches display content
- **WHEN** an authenticated recipient supplies a supported text search
- **THEN** the system SHALL search only that recipient's bounded display content without widening the recipient scope

#### Scenario: Recipient requests unread notifications
- **WHEN** an authenticated user requests unread notification state
- **THEN** the system SHALL return only that recipient's items whose persisted read state is unread

#### Scenario: Recipient marks a notification as read
- **WHEN** the recipient marks their unread notification as read
- **THEN** the system SHALL persist read state and a repeated mark-read action SHALL leave it read without another domain event

#### Scenario: Recipient deletes an informational notification
- **WHEN** the recipient deletes one of their dismissible informational notifications
- **THEN** the system SHALL remove that item regardless of its event type
- **AND** deletion SHALL NOT reject, withdraw, or otherwise change authoritative domain state

#### Scenario: Caller targets unavailable or another recipient's item
- **WHEN** an authenticated user attempts to read, mark, or delete a missing notification or one addressed to another recipient
- **THEN** the system SHALL deny or report the unavailable item without changing notification or domain state

### Requirement: Notification preferences are same-user and independently effective
PartyHub SHALL maintain one effective notification-settings state per user. It SHALL contain a master switch, the in-app and email channels, and the categories `partyInvites` (invitations and their withdrawal), `invitationResponses` (accepts, declines and leaves reported to the host), `partyUpdates` (party changes), `recommendedParties` (weekly email only), `partyCancellations`, `followEvents` (follow requests, accepted requests and new followers) and `unfollows`. The recommendation preference SHALL default off for new and existing profiles. The master switch, supported channels and other categories SHALL default enabled. For profiles that existed before `invitationResponses`, `partyCancellations` and `unfollows` were introduced, those SHALL start with the value of `partyInvites`, `partyUpdates` and `followEvents` respectively. Push and SMS SHALL default disabled while those channels are unsupported. Only the authenticated user SHALL read or replace their settings. When the master switch is off, no informational in-app item or email SHALL be delivered; the stored channel and category values SHALL be kept and SHALL apply again when the master switch is turned on. Channel and category gates SHALL otherwise be evaluated independently, and a missing legacy settings row SHALL resolve to these defaults rather than disabling delivery or exposing another user's state. Security e-mails SHALL NOT be governed by these settings. The browser SHALL show these settings on the notifications settings sub-page and SHALL show the individual switches disabled but with their values while the master switch is off.

#### Scenario: New profile receives notification defaults
- **WHEN** PartyHub creates a new user profile
- **THEN** it SHALL establish enabled master, in-app, email and all category preferences except `recommendedParties`
- **AND** it SHALL keep unsupported push and SMS preferences disabled

#### Scenario: Legacy profile has no settings row
- **WHEN** an authenticated user without stored settings reads or updates notification preferences
- **THEN** the system SHALL use the documented effective defaults and materialize one same-user settings state when persistence is required

#### Scenario: User reads their settings
- **WHEN** an authenticated user requests their own notification settings
- **THEN** the system SHALL return the complete effective master, channel and category state

#### Scenario: User targets another user's settings
- **WHEN** an authenticated user attempts to read or update another user's notification settings
- **THEN** the system SHALL reject the action without disclosing or changing those settings

#### Scenario: User replaces settings
- **WHEN** an authenticated user submits a complete valid settings state for themselves
- **THEN** the system SHALL replace all master, channel and category values atomically or preserve the prior state on failure

#### Scenario: User turns the master switch off
- **WHEN** a qualifying event occurs for a user whose master switch is off
- **THEN** the system SHALL deliver no informational in-app item and no email for it

#### Scenario: User turns the master switch on again
- **WHEN** a user with `partyUpdates` off and all other categories on turns the master switch off and on again
- **THEN** `partyUpdates` SHALL still be off and the other categories SHALL still be on

#### Scenario: User disables in-app informational delivery
- **WHEN** a qualifying event occurs for a user whose in-app channel is disabled
- **THEN** the system SHALL suppress that event's informational in-app item without suppressing independently eligible email delivery

#### Scenario: User disables email delivery
- **WHEN** a qualifying event occurs for a user whose email channel is disabled
- **THEN** the system SHALL suppress email delivery without suppressing independently eligible in-app state

#### Scenario: User disables an event category
- **WHEN** an event belongs to a disabled category
- **THEN** the system SHALL suppress informational delivery for that category across enabled channels
- **AND** it SHALL leave unrelated categories unchanged

#### Scenario: Actionable request remains available when informational delivery is disabled
- **WHEN** a pending invitation or follow request exists while its recipient has disabled the master switch, a channel or an event category
- **THEN** the notification center SHALL still expose the authoritative pending action until it is accepted, declined, rejected, cancelled, or withdrawn

#### Scenario: Security e-mail with all notifications off
- **WHEN** a user with the master switch off requests an e-mail change
- **THEN** the confirmation and notice e-mails SHALL still be sent

### Requirement: Notification delivery is channel-honest and failure-tolerant
PartyHub SHALL process committed notification events independently per recipient and supported channel. In-app and email are the supported notification channels in this contract. Push and SMS settings SHALL NOT imply available delivery until a configured adapter and client contract are accepted. Delivery attempts SHALL use the event identity to prevent duplicate in-app items, and an out-of-app failure SHALL NOT roll back domain state or a successfully persisted in-app item.

#### Scenario: Domain transition commits before channel delivery
- **WHEN** a qualifying domain transition and its event input commit successfully
- **THEN** the transition SHALL remain valid even if one or every delivery channel later fails

#### Scenario: In-app processing is retried
- **WHEN** processing of a committed event is retried for the same recipient
- **THEN** the system SHALL retain at most one informational in-app item for that event-recipient pair

#### Scenario: Email event is eligible
- **WHEN** email delivery is available, the recipient has a usable email address, and both the email channel and event category are enabled
- **THEN** the system SHALL attempt one email delivery for that event and recipient

#### Scenario: Email event is ineligible
- **WHEN** email delivery is unavailable, the recipient has no usable email address, or the email channel or event category is disabled
- **THEN** the system SHALL skip email without suppressing another eligible channel or changing domain state

#### Scenario: Email delivery fails
- **WHEN** the email adapter rejects or fails a notification attempt
- **THEN** the system SHALL retain the committed domain and in-app state, record the failed attempt for diagnosis, and SHALL NOT report that email as delivered

#### Scenario: Failed out-of-app delivery is retried
- **WHEN** an operator-approved or configured retry repeats a failed out-of-app attempt
- **THEN** it SHALL reuse the event-recipient-channel identity and SHALL NOT create a duplicate in-app item
- **AND** this contract SHALL NOT promise a delivery deadline or automatic retry schedule

#### Scenario: User enables an unsupported channel
- **WHEN** push or SMS has no accepted configured delivery adapter
- **THEN** the system SHALL keep that channel effectively disabled or report it unsupported and SHALL NOT claim successful delivery

#### Scenario: Authenticated user registers a device token for supported push
- **WHEN** push is supported and an authenticated user registers or replaces a device token
- **THEN** the system SHALL associate the token only with the caller-derived user and SHALL NOT accept a path or payload user identifier as authority

#### Scenario: Device permission or token is unavailable
- **WHEN** an iOS user denies notification permission or has no usable registered token
- **THEN** the system SHALL skip push delivery without disabling independently eligible in-app or email behavior

### Requirement: Welcome and digest emails have bounded behavior
PartyHub SHALL treat the welcome message as a one-time best-effort onboarding email for a newly created PartyHub profile with a usable address, outside the event-category preferences. The weekly party digest SHALL be an email-only summary governed by enabled master, email and recommendation preferences and SHALL contain only parties that the recipient may view under the shared visibility contract. Neither email flow SHALL create an in-app notification or control identity/domain success.

#### Scenario: New profile receives a welcome email
- **WHEN** PartyHub creates a new profile with a usable email address and welcome-email delivery is available
- **THEN** the system SHALL attempt one welcome email after the profile is durably available
- **AND** it SHALL NOT create an informational notification-center item

#### Scenario: Welcome email cannot be sent
- **WHEN** the new profile has no usable address or welcome-email delivery fails
- **THEN** profile creation and authenticated identity linkage SHALL remain valid
- **AND** the system SHALL NOT report the email as delivered

#### Scenario: Recipient is eligible for a weekly digest
- **WHEN** the digest schedule runs for a user with enabled master, email and recommendation preferences
- **THEN** the system SHALL build at most one email summary for that recipient from currently qualifying upcoming parties

#### Scenario: Digest applies recipient visibility
- **WHEN** a digest is built for an authenticated PartyHub user
- **THEN** it SHALL include only public parties visible to the recipient
- **AND** it SHALL NOT reveal another user's private-party title, location, or schedule

#### Scenario: Recipient disables digest eligibility
- **WHEN** a user disables the master switch, email or recommendations
- **THEN** the next scheduled digest SHALL skip that user without changing in-app notification behavior

#### Scenario: Recipient stops recommendations from an email
- **WHEN** a recipient opens the unsubscribe link
- **THEN** the system SHALL require confirmation before changing preferences
- **AND** a valid one-click POST SHALL disable only recommendations and invalidate the link

#### Scenario: One digest delivery fails
- **WHEN** one recipient's digest rendering or email delivery fails
- **THEN** the system SHALL record the failure without creating an in-app item or preventing eligible digests for other recipients

### Requirement: Accepted follow changes are recorded as history
PartyHub SHALL record a timestamped follow-history entry when a follow request is accepted and when an accepted follow relationship is removed by either the follower or the followed user. Each entry SHALL identify the follower, the followed user, whether the follow started or ended, and the time. Pending requests, rejected requests and no-op actions SHALL NOT create entries. Follow history SHALL only be exposed as aggregated counts to the followed user.

#### Scenario: Follow request is accepted
- **WHEN** user B accepts user A's pending follow request
- **THEN** the system SHALL record one entry that A started following B at the time of acceptance

#### Scenario: Accepted follower is removed
- **WHEN** user A stops following B, or B removes follower A, from an accepted relationship
- **THEN** the system SHALL record one entry that A stopped following B at that time

#### Scenario: Pending request is rejected
- **WHEN** user B rejects user A's pending follow request
- **THEN** the system SHALL NOT record a follow-history entry

### Requirement: Follow requests record when they were sent
PartyHub SHALL store the time a follow request was sent and SHALL include it in the recipient's pending-request read, so the request can be ordered with other notifications. Requests sent before the time was stored SHALL remain valid without a time.

#### Scenario: New follow request
- **WHEN** user A sends user B a follow request
- **THEN** B's pending-request read SHALL return the request with the time it was sent

### Requirement: Browser notification list is ordered by time, grouped by day and guards actions
The browser notification page SHALL list notifications, pending invitations and pending follow requests together, newest first, in one section per calendar day labelled "Today", "Yesterday" or the date. Pending requests without a known time SHALL appear first in an "Open requests" section; other items without a time SHALL appear last. The whole page SHALL scroll, without an inner scroll area. While an accept, decline or delete request for an item is running, all action buttons of that item SHALL be disabled and the pressed button SHALL show a loading indicator until the server answered and the list was refreshed, so repeated clicks cannot send the request again.

#### Scenario: New follow request arrives
- **WHEN** a user receives a follow request after older notifications
- **THEN** the request SHALL appear at the top in the "Today" section

#### Scenario: User presses accept twice
- **WHEN** a user presses the accept button of a follow request and presses it again before the request finished
- **THEN** the browser SHALL send only one accept request and SHALL show the button as loading until the request is gone from the list

### Requirement: Browser lets users remove their own followers
The browser SHALL let a user remove an accepted follower from the followers list of their own profile, after a confirmation, and SHALL let a recipient decline a pending follow request from the notifications page. Removing a follower SHALL delete only that follower's relationship to the user and SHALL be recorded like an unfollow; declining SHALL delete the pending request without recording history. Only the follower or the followed user SHALL be able to remove a relationship.

#### Scenario: User removes a follower
- **WHEN** user B opens the followers list on their own profile and confirms removing follower A
- **THEN** A SHALL no longer follow B and B's dashboard SHALL be able to count A as a lost follower

#### Scenario: User declines a follow request
- **WHEN** user B declines A's pending follow request on the notifications page
- **THEN** the request SHALL be deleted and A SHALL NOT follow B

#### Scenario: Third user tries to remove a relationship
- **WHEN** user C tries to remove the follow from A to B
- **THEN** the system SHALL reject the request as forbidden and keep the relationship

### Requirement: Own follow state is read without other users' requests
The browser SHALL determine whether the caller follows a profile, has a pending request to it, or neither, through a read that only reports the caller's own relationship, and SHALL NOT read another user's pending-request inbox for that purpose. The pending-request inbox SHALL be readable only by its recipient.

#### Scenario: Viewer sees their pending request on a profile
- **WHEN** user A has sent B a follow request and opens B's profile
- **THEN** the profile SHALL show the request as pending without A reading B's pending requests

#### Scenario: Another user reads a pending inbox
- **WHEN** user C requests B's pending follow requests
- **THEN** the system SHALL reject the request as forbidden

### Requirement: Notifications and follow state update live in the browser
PartyHub SHALL offer an authenticated live stream that tells the logged-in user, after a change was committed, that their notifications, follow relationships or party attendance changed, naming only the kind of change. The stream SHALL deliver only changes concerning the logged-in user and SHALL NOT contain notification content or other users' data; the browser SHALL reload the affected data through the regular endpoints. While a page is open, the notifications list, the inbox badge and the follower counts and follow button on the own profile SHALL reflect such a change within a few seconds without user action. If the stream is unavailable, the browser SHALL reconnect automatically and keep polling.

#### Scenario: Follow request arrives while the notifications page is open
- **WHEN** user A sends user B a follow request while B has the notifications page open
- **THEN** the request SHALL appear in B's list without B reloading the page

#### Scenario: Notification arrives on another page
- **WHEN** user B receives a new notification while B is on any page with the bottom navigation
- **THEN** the inbox badge SHALL update without B reloading the page

#### Scenario: Stream without login
- **WHEN** a caller without login opens the live stream
- **THEN** the system SHALL reject the request as unauthenticated

### Requirement: Followed users are told when someone stops following
When an accepted follower A stops following B by their own action, B SHALL receive one unfollow notification in the `unfollows` category. Removing a follower, declining or cancelling a request, and follows ended by a block SHALL NOT create an unfollow notification.

#### Scenario: Follower unfollows
- **WHEN** accepted follower A unfollows B
- **THEN** B SHALL receive one unfollow notification naming A

#### Scenario: Follow ends through a block
- **WHEN** B blocks A and A's follow of B is removed
- **THEN** neither A nor B SHALL receive an unfollow notification

#### Scenario: Unfollows are switched off
- **WHEN** B has `unfollows` disabled and A unfollows B
- **THEN** B SHALL receive no unfollow notification

### Requirement: Profile owners can remove their profile picture
An authenticated user SHALL be able to remove their own custom profile picture from the edit-profile sub-page after a confirmation. Afterwards the profile SHALL show the stable placeholder. Another user SHALL NOT remove it.

#### Scenario: User removes their picture
- **WHEN** a user with a custom picture confirms removing it
- **THEN** their profile SHALL show the placeholder picture

#### Scenario: User removes another user's picture
- **WHEN** an authenticated user attempts to remove another user's profile picture
- **THEN** the system SHALL reject the action and keep that picture

### Requirement: PartyHub sends system notifications
Besides notifications caused by another user, the system SHALL be able to send system notifications that have no user as sender and are shown as coming from "PartyHub". Every system notification SHALL carry an explicit type; the first type is "report reviewed". System notifications SHALL follow the same recipient scoping, ordering, read and delete rules as other notifications, SHALL have no follow, profile or invitation actions, and SHALL be delivered in the app only, independent of the user's push and e-mail notification settings. Existing notifications SHALL keep their current sender and behaviour.

#### Scenario: Reporter sees a system notification
- **WHEN** a reporter opens their notifications after their report was resolved
- **THEN** the list SHALL show the feedback with "PartyHub" as sender and without a link to any user profile

#### Scenario: Recipient deletes a system notification
- **WHEN** the recipient deletes a system notification
- **THEN** the system SHALL remove it without changing the report

#### Scenario: Older notifications after the change
- **WHEN** a user opens notifications that were created before system notifications existed
- **THEN** they SHALL show the same sender and actions as before

### Requirement: Weekly recommendation email is opt-in
PartyHub SHALL offer a weekly recommendation email that every user, including existing users, receives only after opting in under the notification settings. Delivery SHALL also require the master notification switch, the email channel, the global email switch and an unsuspended account. The job SHALL run on Thursdays at 10:00 Europe/Vienna, rank visible public parties starting within the next 14 days with the same rules as the recommendation list but without device coordinates, exclude parties the user hosts, has joined or was already sent, and send up to five parties that have a specific reason (friends, theme, host or popularity). An empty selection SHALL send no email. The system SHALL record the last send date and the sent party IDs per recipient.

#### Scenario: User has not opted in
- **WHEN** the weekly job runs for a user who has not enabled recommended parties
- **THEN** the user SHALL receive no recommendation email

#### Scenario: No party with a specific reason
- **WHEN** an opted-in user has no eligible party with a friends, theme, host or popularity reason
- **THEN** the system SHALL send no email to that user

#### Scenario: Party already sent
- **WHEN** a party was included in an earlier recommendation email to a user
- **THEN** it SHALL NOT be sent to that user again

### Requirement: Recommendation email can be unsubscribed safely
Each recommendation email SHALL contain an opaque unsubscribe link and one-click unsubscribe headers. Opening the link SHALL show a confirmation page and SHALL NOT unsubscribe by itself, so mail scanners cannot unsubscribe a user. A one-click POST with the token SHALL disable only the recommendation email. Disabling the email or changing the email address SHALL invalidate earlier tokens.

#### Scenario: Mail scanner fetches the link
- **WHEN** an automated scanner fetches the unsubscribe link with GET
- **THEN** the subscription SHALL stay active

#### Scenario: One-click unsubscribe
- **WHEN** the mail client sends the one-click unsubscribe POST with a valid token
- **THEN** only the recommendation email SHALL be disabled

#### Scenario: Stale token
- **WHEN** an unsubscribe request uses a token from before the user disabled the email or changed their address
- **THEN** the system SHALL NOT change any setting
