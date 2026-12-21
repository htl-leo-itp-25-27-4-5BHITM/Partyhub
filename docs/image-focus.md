# Automatic preview focus

PartyHub runs U²-NetP locally on new gallery and cover uploads. The JVM container uses a glibc-based Temurin image for ONNX Runtime. No external inference service or runtime download is required.

The bundled [U²-NetP weights](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) come from [rembg](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py), based on [U²-Net](https://github.com/xuebinqin/U-2-Net). SHA-256 of the ONNX file is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.

The service applies JPEG orientation before inference. [YuNet 2023mar](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) runs locally and estimates a combined rectangle for human faces. Its MIT license accompanies the model. The service stores no face boxes, landmarks or identities.

When upright detection is uncertain, PartyHub checks the other three quarter turns. It estimates finer corrections from the eye positions and rechecks a single face at a larger scale. The correction is skipped for small angles, low confidence or conflicting group angles. A tilted head can be mistaken for a tilted camera. Images without detectable human faces keep their EXIF orientation.

When no face qualifies, the service uses the weighted centroid and bounds of foreground pixels scoring at least 0.5 in the first U²-NetP mask. For a tall subject, the crop favors the upper part. Coordinates run from 0 to 1 from the top left. An empty mask or inference failure uses the center.

Flyway V22 stores the focus point. V23 adds zoom. V24 adds clockwise rotation in degrees, defaulting to zero for existing photos. Automatic framing allows up to 1.4× for a 16:9 cover or a square gallery thumbnail. Gallery JSON includes focus.x, focus.y, focus.zoom and focus.rotation. Covers return X-Focus-X, X-Focus-Y, X-Focus-Zoom and X-Focus-Rotation. Web previews adapt to the available frame on resize.

The party editor opens a single editable frame. New covers start centered and the editor sends the photo for analysis only when AI crop is pressed. An explicit crop is submitted even for untouched photos. Existing covers start from the saved crop. Users can drag, tap to focus, pinch to zoom, or use arrow keys. Dragging against an edge zooms just enough to avoid empty space, up to 3×. Center preserves zoom and rotation. Reset returns to the neutral crop. Rotate in quarter turns and use Tilt to fine-tune by up to 45° either way. Undo and Redo track up to 50 actions for the current photo, including AI suggestions. Saving a manual crop sends the original cover and an optional JSON multipart field named crop containing x, y, zoom and rotation. This preserves the source photo and allows later adjustments. Different card proportions can show different edges.

## Apple photos and upload size

The web cover editor, gallery and profile uploader accept HEIC and HEIF still photos up to 20 MiB. The browser decodes them natively when possible or loads the bundled [heic-to 1.6.7](https://www.npmjs.com/package/heic-to/v/1.6.7) CSP build ([source](https://github.com/hoppergee/heic-to), LGPL-3.0-or-later). To replace the decoder, extract package/dist/csp/heic-to.min.js and package/LICENSE from the npm archive into vendor/heic-to and update the import in photo-upload.js.

The server receives JPEG for Apple photos. JPEG and HEIC/HEIF photos above 16 megapixels are scaled down in the browser. The original Apple file, Live Photo motion and metadata are not retained by PartyHub. Direct API clients must supply JPEG, PNG, GIF or WebP. The server validates raster data and allows 20 MiB per photo and 22 MiB per request.
