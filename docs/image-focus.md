# Automatic preview focus

PartyHub runs U²-NetP locally on new gallery and cover uploads. The JVM container uses a glibc-based Temurin image for ONNX Runtime. No external inference service or runtime download is required.

The bundled [U²-NetP weights](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) come from [rembg](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py), based on [U²-Net](https://github.com/xuebinqin/U-2-Net). SHA-256 of the ONNX file is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.

The service applies JPEG orientation before inference. [UltraFace RFB-320](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB/blob/master/models/onnx/version-RFB-320.onnx) runs locally and estimates a combined rectangle for human faces with scores of at least 0.9. Its MIT license accompanies the model. The service stores no face boxes or identities.

When no face qualifies, the service uses the weighted centroid and bounds of foreground pixels scoring at least 0.5 in the first U²-NetP mask. For a tall subject, the crop favors the upper part. Coordinates run from 0 to 1 from the top left. An empty mask or inference failure uses the center.

Flyway V22 stores the focus point. V23 adds zoom. Existing previews stay at 1×. Automatic framing allows up to 1.4× for a 16:9 cover or a square gallery thumbnail. Gallery JSON includes focus.x, focus.y and focus.zoom. Covers return X-Focus-X, X-Focus-Y and X-Focus-Zoom. Web previews adapt to the available frame on resize.

In the party editor, drag the image or use arrow keys and adjust zoom between 1× and 3×. Auto crop restores the recommendation. Saving a manual crop sends the original cover and an optional JSON multipart field named crop containing x, y and zoom. This preserves the source photo and allows later adjustments. Different card proportions can show different edges.

## Apple photos and upload size

The web cover editor, gallery and profile uploader accept HEIC and HEIF still photos up to 20 MiB. The browser decodes them natively when possible or loads the bundled [heic-to 1.6.7](https://www.npmjs.com/package/heic-to/v/1.6.7) CSP build ([source](https://github.com/hoppergee/heic-to), LGPL-3.0-or-later). To replace the decoder, extract package/dist/csp/heic-to.min.js and package/LICENSE from the npm archive into vendor/heic-to and update the import in photo-upload.js.

The server receives JPEG for Apple photos. JPEG and HEIC/HEIF photos above 16 megapixels are scaled down in the browser. The original Apple file, Live Photo motion and metadata are not retained by PartyHub. Direct API clients must supply JPEG, PNG, GIF or WebP. The server validates raster data and allows 20 MiB per photo and 22 MiB per request.
