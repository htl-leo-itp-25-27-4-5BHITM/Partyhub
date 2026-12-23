## Context

Gallery and profile records reference generated files. Cover photos live in a separate row with a cascading party foreign key. Raw uploads currently reach both stores. TwelveMonkeys provides WebP reading with the JDK ImageIO codecs.

## Goals / Non-Goals

Normalize new uploads once and serve small images without decoding on GET. Keep the same authorization, gallery deadline, file limits and fallback behavior. Existing media, mobile clients and unrelated assets need no conversion.

## Decisions

- Bound input before decoding and check every frame. Limit concurrent decoding to control heap growth. Read EXIF orientation, including reflections, before rendering to fresh pixels. Re-encode without source metadata. Use JPEG for photos and PNG for transparency and small graphics. Reduce dimensions further if encoding exceeds 5 MiB.
- Cap still images at 2048 px for gallery viewing, 1600 px for covers and 768 px for profiles. Preview long edges are 480, 640 and 160 px respectively, allowing high density displays. Preserve aspect ratio. Reuse an identical full image when already small.
- Keep supported animations compressed and strip non-rendering metadata. Generate a static first-frame preview. Reject animation variants that cannot be handled safely to prevent silent loss of motion.
- Use an optional `?variant=preview` on existing GET routes. Keep authorization before variant selection, with separate browser cache entries. Unknown variants use the full image. This avoids separate permission logic or exposing storage references.
- Store optional filesystem previews as deterministic siblings of generated names. Publish database references only after successful writes, clean new files on rollback and superseded files after commit. Add nullable preview bytes and MIME type to the cover row to share its transaction and deletion lifecycle.

## Risks / Trade-offs

- CPU and temporary memory increase on upload → bound work and process frames sequentially. Conversion can increase bytes for highly compressed inputs. Size and privacy take priority over byte-for-byte preservation.
- Filesystem and database lack a shared atomic commit → transaction callbacks handle normal failures. A process crash or failed unlink may leave unreachable files. Account cleanup retains its retry mechanism.
- Old files may still contain metadata → document the scope and allow replacement by owners.

## Migration Plan

Apply the additive Flyway migration before deploying. Old rows and absent previews use the original read path. Rollback can leave the nullable columns and generated images in place. Avoid mixed-version writes during rollback because older code cannot maintain previews.
