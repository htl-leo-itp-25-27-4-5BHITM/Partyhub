# Uploaded images

New uploads pass through the same server-side processing for profiles, gallery items and party covers. The upload forms and response fields are unchanged. Clients should use the response content type since the stored format may change.

| GET route | Full still, longest edge | Preview, longest edge |
| --- | ---: | ---: |
| `/api/media/{id}` | 2048 px | 480 px |
| `/api/users/{id}/profile-picture` | 768 px | 160 px |
| `/api/parties/{id}/cover` | 1600 px | 640 px |

Append `?variant=preview` for the smaller image. All other requests use the full representation. Both variants use the same permission checks. Small stills and legacy images without a preview return the available image. The browser requests previews for gallery tiles, avatars and cover cards. The gallery viewer and party detail page fetch the full image. Administrators reviewing a moderation report still see the full image, including animation.

## Processing

- The server checks raster signatures and decodes each frame. It accepts JPEG, PNG, GIF and WebP within 20 MiB per file, 22 MiB per multipart request and 20 files per gallery request. The limits are 16 million pixels per frame, 100 frames and 32 million cumulative pixels. Two processing jobs can run concurrently in each JVM. Gallery batches process files sequentially.
- Stills are rendered into new pixels using EXIF orientation, including mirrored orientations. Resizing preserves aspect ratio and never enlarges. No EXIF, GPS, text, thumbnails or other source metadata are copied into re-encoded images.
- JPEG and opaque WebP photos use JPEG quality 0.85 for full images and 0.78 for previews. PNG, GIF stills and alpha-bearing images use lossless PNG. The encoder reduces the size further if necessary to meet the 20 MiB serving limit. Highly compressed inputs can grow on conversion. The service keeps no raw upload for later recovery.
- Animated GIF and WebP retain compressed frame data, timing, disposal and loop behavior at their original dimensions. The server strips non-rendering extension blocks and metadata chunks, and generates a static preview from the first decoded frame. Animated PNG and animated WebP requiring EXIF rotation are rejected with HTTP 400. These codecs cannot reproduce that motion correctly after conversion. No external executable is required.

## Storage and rollout

Flyway V32 adds nullable preview fields to the existing cover row. Cover replacement updates both variants in one transaction. File-backed previews are siblings named `<generated-name>.preview` under the configured upload directories. Keep directories private to the application, writable and free of symlinks. Include both files in backups.

Gallery and profile references become visible at commit. A failed batch or transaction removes new files. Replacement, deletion and moderation schedule old files for removal after commit. Account deletion retries failed cleanup through the existing job. A process crash between file and database operations or a failed unlink can leave unreachable files. Investigate cleanup warnings before removing any files manually.

No backfill runs. Older images can retain metadata until replaced. Keep the nullable columns on rollback and avoid concurrent writes from older application versions that cannot maintain previews.

## Browser regression check

With the disposable local realm, app and Playwright setup described in [security hardening](security-hardening.md), run `node scripts/browser/image-optimization.cjs`. It creates a private party, uploads a generated camera photo, compares the cover and gallery variants, checks unauthenticated access and deletes the test data.
