## Why

Current phone cameras often produce photos larger than 5 MiB, so gallery, cover and profile uploads were rejected for ordinary pictures. The vorschaubilder integration (#330) already raises the limits in code, ingress and docs. The specs still say 5 MiB, which contradicts the implementation (#315).

## What Changes

- Raise the per-image limit for gallery photos, party covers and profile pictures from 5 MiB to 20 MiB.
- Allow 22 MiB for a whole multipart request at the backend (`quarkus.http.limits.max-body-size`) and the ingress (`proxy-body-size`), so one 20 MiB photo plus form fields fits.
- The browser checks the same 20 MiB limit before sending. It may convert HEIC/HEIF to JPEG first. The server still accepts only JPEG, PNG, GIF and WebP.
- The 20-file limit per gallery request and the pixel and frame limits stay unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `party-media-gallery`: per-image size boundary in the browser and server upload requirements.
- `social-and-notifications`: per-image size boundary for profile pictures.

## Impact

`ImageType.MAX_FILE_SIZE`, `application.properties`, `k8s/ingress.yaml`, `photo-upload.js`, the browser input-validation regression and the upload documentation. Larger requests need more memory and disk during processing. The existing two-job processing limit per JVM bounds this.
