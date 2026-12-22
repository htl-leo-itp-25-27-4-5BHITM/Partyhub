## MODIFIED Requirements

### Requirement: Party gallery upload is target behavior for the user interface
A client that presents PartyHub party-gallery content SHALL distinguish the shared server-backed gallery from device-local photos. The browser SHALL provide a UI flow that lets an authenticated party Viewer select one or more gallery images, upload them, and refresh the server-backed result. Other clients MAY offer the flow later, and their controls need not match the browser's.

#### Scenario: Gallery upload capability is described for future work
- **WHEN** a supported client exposes the accepted gallery-upload target
- **THEN** it SHALL submit the selected image through the authenticated server gallery contract and refresh the shared gallery after success

#### Scenario: Logged-in viewer uploads from the browser gallery
- **WHEN** an authenticated party Viewer selects one or more images in the browser gallery and confirms the upload
- **THEN** the browser SHALL submit them through the authenticated upload contract, show how many of the selected images have been processed while uploading, and afterwards show the refreshed shared gallery including the new items

#### Scenario: Browser rejects an upload before sending it
- **WHEN** a selection contains a file that is not JPEG, PNG, GIF, or WebP, is larger than 20 MiB, or the selection has more than 20 files
- **THEN** the browser SHALL show which file and constraint failed and SHALL NOT send the selection, while the server boundary remains authoritative

#### Scenario: Server rejects some images of a browser upload
- **WHEN** the server rejects or fails one or more images of a browser gallery upload
- **THEN** the browser SHALL name each image that was not uploaded with its error, SHALL show only the images the server stored as uploaded, and SHALL refresh the shared gallery from the server

#### Scenario: Anonymous visitor opens the browser gallery
- **WHEN** an anonymous visitor opens a public party's browser gallery
- **THEN** the browser SHALL show the gallery without an upload control and SHALL offer a way to log in in order to add photos

#### Scenario: Browser opens the shared gallery
- **WHEN** the browser opens a party gallery
- **THEN** it SHALL render the server-returned media collection, modal viewing, empty state, and load errors without presenting a local-only collection as shared media

#### Scenario: Client gallery load fails
- **WHEN** a gallery client cannot load the party, media list, or an individual image
- **THEN** it SHALL present an error or unavailable state and SHALL NOT report the missing content as a successful empty upload

#### Scenario: iOS stores photos only on the device
- **WHEN** an iOS photo surface adds, shares, or removes a file only from local device storage
- **THEN** it SHALL treat that file as local content and SHALL NOT represent it as uploaded PartyHub gallery media

### Requirement: Party gallery uploads are available to party viewers
The system SHALL allow an authenticated user to upload valid gallery images at any time to a public party they can view, and to a private party they host or have joined. Each uploaded item SHALL be non-empty JPEG, PNG, GIF, or WebP content no larger than 20 MiB. The server SHALL assign a safe opaque storage reference and SHALL NOT expose a usable media record when the corresponding image was not stored successfully.

#### Scenario: Party viewer uploads a photo
- **WHEN** an authenticated party Viewer uploads a valid image to that party's gallery
- **THEN** the system SHALL accept the upload without requiring the party end time to have passed and SHALL make the stored item available through the authorized gallery

#### Scenario: Anonymous public-party viewer uploads a photo
- **WHEN** an anonymous caller who may view a public party attempts to upload gallery media
- **THEN** the system SHALL require authentication and SHALL NOT create a media record or stored gallery file

#### Scenario: Pending invitee uploads to a private party
- **WHEN** an authenticated user with a pending invitation who has not joined a private party attempts to upload a photo to its gallery
- **THEN** the system SHALL reject the upload as forbidden without creating media or storage state

#### Scenario: User without party access uploads a photo
- **WHEN** an authenticated user who cannot view a party attempts to upload a photo to that party's gallery
- **THEN** the system SHALL reject the upload without creating media or storage state

#### Scenario: Upload contains no image
- **WHEN** an upload contains no file or an empty image item
- **THEN** the system SHALL reject it without creating media or storage state

#### Scenario: Upload uses an unsupported image type
- **WHEN** an upload is not JPEG, PNG, GIF, or WebP image content
- **THEN** the system SHALL reject it without trusting only the client-supplied filename extension

#### Scenario: Upload exceeds the file-size boundary
- **WHEN** an uploaded image is larger than 20 MiB
- **THEN** the system SHALL reject it without creating media or storage state

#### Scenario: Valid upload uses an unsafe client filename
- **WHEN** a valid image has a client filename containing path or unsupported filename characters
- **THEN** the system SHALL store it under a server-owned safe reference and SHALL NOT allow the client filename to select an arbitrary storage path

#### Scenario: Gallery image storage fails
- **WHEN** the system cannot persist the accepted image and its media metadata consistently
- **THEN** it SHALL report failure and SHALL NOT expose a gallery item whose backing image is unavailable because of that failed upload
