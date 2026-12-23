# uploaded-image-optimization Specification

## Purpose
Normalizes uploaded gallery photos, profile pictures and party covers on the server, removes their metadata, serves smaller previews and keeps both representations under the same access rules and lifecycle.

## Requirements

### Requirement: Bounded processing of new uploads

For new gallery, profile and cover images the server SHALL validate JPEG, PNG, GIF or WebP content independent of the client filename and MIME type. It SHALL retain the 5 MiB file, 8 MiB multipart, 16 million pixels per frame, 100 frames and 32 million cumulative pixel limits. It SHALL remove private metadata from both outputs and apply EXIF orientation before sizing still images.

#### Scenario: Camera photo with location
- **WHEN** an authorized caller uploads a rotated photo with GPS metadata
- **THEN** the full image and preview display upright and neither contains the private metadata

#### Scenario: Transparent still
- **WHEN** a caller uploads a still with transparency
- **THEN** both representations preserve transparency and aspect ratio without upscaling

#### Scenario: Animation
- **WHEN** a caller uploads an animation
- **THEN** the full representation preserves motion or the upload is explicitly rejected if unsupported, while a preview may be static

#### Scenario: Invalid batch
- **WHEN** an item fails validation or processing in a gallery request
- **THEN** no new images or records from that request remain

### Requirement: Preview delivery

The system SHALL limit still image long edges to 2048, 768 and 1600 pixels for gallery, profile and cover respectively and provide previews up to 480, 160 and 640 pixels respectively. The same access rules SHALL apply to both variants.

#### Scenario: Browser requests smaller images
- **WHEN** the browser displays gallery tiles, avatars or party cover cards
- **THEN** it requests previews and the gallery viewer independently requests the full image

#### Scenario: Existing content
- **WHEN** a readable image has no preview
- **THEN** both the original URL and preview request serve the available image with its actual media type

#### Scenario: Restricted content
- **WHEN** a caller without access requests a preview
- **THEN** the result matches the denial for the full image

### Requirement: Consistent lifecycle

The server SHALL associate both representations with the same record, constrain file operations to server-owned storage and maintain both through replacement, moderation, deletion and account cleanup.

#### Scenario: Replacement rolls back
- **WHEN** saving a replacement fails
- **THEN** the previous image and preview remain available and new files are removed

#### Scenario: Removal commits
- **WHEN** an authorized deletion commits or account cleanup completes
- **THEN** both representations are removed
