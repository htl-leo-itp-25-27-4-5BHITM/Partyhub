package at.htl.media;

import ai.onnxruntime.*;
import com.drew.imaging.jpeg.JpegMetadataReader;
import com.drew.imaging.jpeg.JpegProcessingException;
import com.drew.metadata.exif.ExifIFD0Directory;
import jakarta.annotation.PreDestroy;
import jakarta.enterprise.context.ApplicationScoped;
import org.jboss.logging.Logger;

import javax.imageio.ImageIO;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;

@ApplicationScoped
public class ImageFocusService {
    private static final Logger LOG = Logger.getLogger(ImageFocusService.class);
    private static final int SIZE = 320;
    private static final int AREA = SIZE * SIZE;
    private OrtSession session;
    private FaceFocus faces;
    private boolean faceUnavailable;
    private boolean unavailable;

    // Only called after ImageType.detect. Serialize inference to bound native memory per instance.
    public ImageFocus analyze(Path path) {
        return analyze(path, 16.0 / 9);
    }

    /** Stored photos fall back to the center when the analysis fails. */
    public ImageFocus analyze(Path path, double frameAspect) {
        return suggest(path, frameAspect).orElse(ImageFocus.CENTER);
    }

    /**
     * Empty when the image cannot be decoded or the models cannot run. Callers that show the
     * result as an automatic suggestion must not present a technical failure as a centered subject.
     */
    public synchronized Optional<ImageFocus> suggest(Path path, double frameAspect) {
        if (unavailable) return Optional.empty();
        try {
            var env = OrtEnvironment.getEnvironment();
            if (session == null) {
                try (var model = getClass().getResourceAsStream("/models/u2netp.onnx");
                     var options = new OrtSession.SessionOptions()) {
                    if (model == null) throw new IOException("Missing U2-NetP model");
                    options.setIntraOpNumThreads(2);
                    session = env.createSession(model.readAllBytes(), options);
                }
            }
            BufferedImage image = ImageIO.read(path.toFile());
            if (image == null) return Optional.empty();
            int rotation = orientation(path);
            double ratio = (double) image.getWidth() / image.getHeight();
            double aspect = (rotation >= 5 && rotation <= 8 ? 1 / ratio : ratio) / frameAspect;
            BufferedImage upright = thumbnail(image, rotation);
            if (!faceUnavailable) {
                try {
                    if (faces == null) faces = new FaceFocus(env);
                    ImageFocus group = faces.detect(env, upright, aspect * frameAspect, frameAspect);
                    if (group != null) return Optional.of(group);
                } catch (Exception e) {
                    faceUnavailable = faces == null;
                    LOG.warn("Face detection failed, using saliency", e);
                }
            }
            try (var tensor = OnnxTensor.createTensor(env, pixels(upright), new long[]{1, 3, SIZE, SIZE});
                 var result = session.run(Map.of(session.getInputNames().iterator().next(), tensor))) {
                return Optional.of(centroid(((OnnxTensor) result.get(0)).getFloatBuffer(), SIZE, aspect));
            }
        } catch (Exception | LinkageError e) {
            unavailable = session == null;
            LOG.warn("Image focus unavailable", e);
            return Optional.empty();
        }
    }

    // Browsers rotate phone photos according to EXIF, ImageIO returns raw pixels.
    private static int orientation(Path path) {
        try {
            if (ImageType.storedType(path).orElse(null) == ImageType.JPEG) {
                var exif = JpegMetadataReader.readMetadata(path.toFile())
                        .getFirstDirectoryOfType(ExifIFD0Directory.class);
                Integer value = exif == null ? null : exif.getInteger(ExifIFD0Directory.TAG_ORIENTATION);
                if (value != null) return value;
            }
        } catch (IOException | JpegProcessingException ignored) {
            // Missing or malformed optional metadata.
        }
        return 1;
    }

    static ImageFocus orient(ImageFocus point, int orientation) {
        double x = point.x(), y = point.y();
        return switch (orientation) {
            case 2 -> new ImageFocus(1 - x, y);
            case 3 -> new ImageFocus(1 - x, 1 - y);
            case 4 -> new ImageFocus(x, 1 - y);
            case 5 -> new ImageFocus(y, x);
            case 6 -> new ImageFocus(1 - y, x);
            case 7 -> new ImageFocus(1 - y, 1 - x);
            case 8 -> new ImageFocus(y, 1 - x);
            default -> point;
        };
    }

    private static BufferedImage thumbnail(BufferedImage source, int rotation) {
        var scaled = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_RGB);
        var graphics = scaled.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            var origin = orient(new ImageFocus(0, 0), rotation);
            var x = orient(new ImageFocus(1, 0), rotation);
            var y = orient(new ImageFocus(0, 1), rotation);
            graphics.transform(new java.awt.geom.AffineTransform(
                    x.x() - origin.x(), x.y() - origin.y(), y.x() - origin.x(), y.y() - origin.y(),
                    SIZE * origin.x(), SIZE * origin.y()));
            graphics.drawImage(source, 0, 0, SIZE, SIZE, null);
        } finally {
            graphics.dispose();
        }
        return scaled;
    }

    private static FloatBuffer pixels(BufferedImage scaled) {
        int[] rgb = scaled.getRGB(0, 0, SIZE, SIZE, null, 0, SIZE);
        float max = 1;
        for (int p : rgb) {
            max = Math.max(max, Math.max((p >> 16) & 255, Math.max((p >> 8) & 255, p & 255)));
        }
        float[] data = new float[3 * AREA];
        for (int i = 0; i < AREA; i++) {
            int p = rgb[i];
            data[i] = (((p >> 16) & 255) / max - .485f) / .229f;
            data[i + AREA] = (((p >> 8) & 255) / max - .456f) / .224f;
            data[i + 2 * AREA] = ((p & 255) / max - .406f) / .225f;
        }
        return FloatBuffer.wrap(data);
    }

    // aspect is the upright photo ratio divided by the destination ratio.
    static double zoom(double width, double height, double aspect, double fill) {
        double extent = Math.max(width * Math.max(1, aspect), height * Math.max(1, 1 / aspect));
        return Math.clamp(fill / extent, 1, 1.4);
    }

    static ImageFocus centroid(FloatBuffer mask, int size, double aspect) {
        int left = size, top = size, right = 0, bottom = 0;
        double x = 0, y = 0, weight = 0;
        for (int i = 0; i < size * size; i++) {
            float score = mask.get(i);
            if (!Float.isFinite(score) || score < 0.5f) continue;
            x += (i % size + 0.5) * score;
            y += (i / size + 0.5) * score;
            weight += score;
            left = Math.min(left, i % size);
            right = Math.max(right, i % size + 1);
            top = Math.min(top, i / size);
            bottom = Math.max(bottom, i / size + 1);
        }
        if (weight == 0) return ImageFocus.CENTER;
        double width = (right - left) / (double) size;
        double height = (bottom - top) / (double) size;
        double z = zoom(width, height, aspect, .88);
        double cx = x / weight / size, cy = y / weight / size;
        // A tall subject already exceeds the crop. Allow limited lateral movement
        // without cutting into its horizontal bounds.
        if (height > aspect && aspect < 1 && width < .8) {
            double offset = Math.abs(cx - .5);
            double panZoom = Math.min(1.15, 1 / Math.max(.01, 1 - 2 * offset));
            z = Math.max(z, Math.min(.9 / width, panZoom));
        }
        // Keep the entire foreground in frame when possible. For tall subjects
        // favor the upper portion over the center of the torso.
        double halfW = Math.min(1, 1 / aspect) / (2 * z);
        double halfH = Math.min(1, aspect) / (2 * z);
        if (width < 2 * halfW) cx = Math.clamp(cx, right / (double) size - halfW, left / (double) size + halfW);
        if (height < 2 * halfH) cy = Math.clamp(cy, bottom / (double) size - halfH, top / (double) size + halfH);
        else cy = Math.min(cy, top / (double) size + .95 * halfH);
        return new ImageFocus(cx, cy, z);
    }

    @PreDestroy
    void close() throws OrtException {
        if (faces != null) faces.close();
        if (session != null) session.close();
    }
}
