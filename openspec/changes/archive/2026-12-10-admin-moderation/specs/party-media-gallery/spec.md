# Spec Delta

## MODIFIED Requirements

### Requirement: Gallery items can be deleted by their uploader or the party host
The system SHALL allow an authenticated user to delete a gallery item when that user uploaded the item or hosts the item's party. An admin SHALL additionally be able to delete any gallery item according to the admin moderation rules. A successful deletion SHALL remove the media record and its stored image so the item is no longer listed or served. Every other caller SHALL be refused without changing media or storage state, and a refusal for an item whose gallery the caller may not view SHALL NOT reveal whether the item exists. The uploader's right to delete SHALL NOT depend on still having gallery access.

#### Scenario: Uploader deletes their own photo
- **WHEN** the authenticated user who uploaded a gallery item deletes it
- **THEN** the system SHALL remove the item and its stored image, and the item SHALL no longer appear in the party media list, the user media projection, or be served individually

#### Scenario: Former attendee deletes their own photo
- **WHEN** a user who uploaded a photo to a private party and has since left it deletes that photo
- **THEN** the system SHALL remove the item and its stored image

#### Scenario: Party host deletes another user's photo
- **WHEN** the authenticated host of a party deletes a gallery item another user uploaded to that party
- **THEN** the system SHALL remove the item and its stored image

#### Scenario: Admin deletes a photo
- **WHEN** an admin deletes any gallery item through the admin moderation actions
- **THEN** the system SHALL remove the item and its stored image and notify the uploader according to the admin moderation rules

#### Scenario: Other viewer tries to delete a photo
- **WHEN** an authenticated user who can view the party, but neither uploaded the item nor hosts the party, tries to delete it
- **THEN** the system SHALL refuse the request as forbidden and SHALL keep the item and its stored image

#### Scenario: Anonymous caller tries to delete a photo
- **WHEN** an anonymous caller tries to delete a gallery item
- **THEN** the system SHALL require authentication and SHALL keep the item and its stored image

#### Scenario: Caller without party access tries to delete a photo
- **WHEN** an authenticated user who neither uploaded the item, hosts its party, nor may view its gallery tries to delete it, or the item does not exist
- **THEN** the system SHALL respond as not found without disclosing whether the item exists

#### Scenario: Backing image is already missing
- **WHEN** an authorized user deletes an item whose stored image is already missing
- **THEN** the system SHALL still remove the media record and report success
