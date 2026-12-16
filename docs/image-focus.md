# Automatic preview focus

PartyHub runs U²-NetP locally on new gallery and cover uploads. The JVM container uses a glibc-based Temurin image for ONNX Runtime. No external inference service or runtime download is required.

The bundled [U²-NetP weights](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) come from [rembg](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py), based on [U²-Net](https://github.com/xuebinqin/U-2-Net). SHA-256 of the ONNX file is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.

The service uses the weighted centroid of foreground pixels with scores of at least 0.5 in the first output mask. Coordinates range from 0 to 1 from the top left of the displayed image. JPEG orientation is applied before saving. An empty mask or inference failure uses the center. Separate subjects can produce a point between them.

Flyway V22 adds nullable coordinates. Existing rows retain centered previews. Gallery JSON includes `focus.x` and `focus.y`. Cover responses include `X-Focus-X` and `X-Focus-Y`. Web previews clamp the crop to the image edges on load and resize. Originals remain intact.

## Apple photos and upload size

The web cover editor, gallery and profile uploader accept HEIC and HEIF still photos up to 20 MiB. The browser decodes them natively when possible or loads the bundled [heic-to 1.6.7](https://www.npmjs.com/package/heic-to/v/1.6.7) CSP build ([source](https://github.com/hoppergee/heic-to), LGPL-3.0-or-later). To replace the decoder, extract package/dist/csp/heic-to.min.js and package/LICENSE from the npm archive into vendor/heic-to and update the import in photo-upload.js.

The server receives JPEG for Apple photos. JPEG and HEIC/HEIF photos above 16 megapixels are scaled down in the browser. The original Apple file, Live Photo motion and metadata are not retained by PartyHub. Direct API clients must supply JPEG, PNG, GIF or WebP. The server validates raster data and allows 20 MiB per photo and 22 MiB per request.
