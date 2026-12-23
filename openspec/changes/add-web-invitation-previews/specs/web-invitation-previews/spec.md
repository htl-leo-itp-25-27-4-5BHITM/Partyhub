## ADDED Requirements

### Requirement: Public invitation metadata
The service SHALL return escaped Open Graph metadata and a responsive web invitation for public parties without requiring JavaScript or authentication.

#### Scenario: A crawler opens a shared public link
- **WHEN** a client fetches the public invitation
- **THEN** the initial HTML contains title, date and time, description, type, absolute canonical and image URLs and a link to the party details

#### Scenario: A party changes
- **WHEN** public poster content changes
- **THEN** the next preview references the current full-resolution cover without text overlays, or a branded photograph if the cover is absent or unreadable

### Requirement: Private information stays protected
The service SHALL keep preview requests read-only and exclude private party details, exact addresses and guest data from public metadata.

#### Scenario: A private link is forwarded
- **WHEN** anyone opens the private link
- **THEN** the invitation is generic and access to details and attendance remains subject to existing authorization

#### Scenario: Public visibility is withdrawn
- **WHEN** a crawler retries a previously public page or cached image URL
- **THEN** the origin no longer serves the party content

### Requirement: Browser sharing
The party details page SHALL offer an accessible preview and copyable share link on mobile and desktop.

#### Scenario: Browser lacks native sharing
- **WHEN** a visitor opens sharing without Web Share support
- **THEN** they can inspect the preview and copy the correct URL

#### Scenario: Recipient follows the invitation
- **WHEN** a visitor opens the invitation action
- **THEN** PartyHub routes to the existing party flow without automatically changing attendance

#### Scenario: Signed-out visitor follows a private invitation
- **WHEN** a signed-out visitor opens a valid private invitation link
- **THEN** the browser starts sign-in without another click and returns to the same party after authentication
- **AND** the existing permissions determine whether the party is visible

#### Scenario: Sender and recipient use different languages
- **WHEN** a sender shares a public or private party
- **THEN** the link and Open Graph URL include the selected invitation language, defaulting to the sender’s active language, and the preview uses that language without translating host text
- **AND** the landing page and login follow the recipient’s own language settings
- **AND** missing or unsupported language hints fall back to browser language negotiation

#### Scenario: An invitation language is available before the full app translation
- **WHEN** a sender chooses a registered invitation language in the share dialog
- **THEN** the copied and native share URLs use that language without changing account preferences
- **AND** the invitation page can use that language when requested by the recipient’s browser
- **AND** account settings, sign-in and email retain their existing language availability
