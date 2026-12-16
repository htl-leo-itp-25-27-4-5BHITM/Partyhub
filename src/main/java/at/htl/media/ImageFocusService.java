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

@ApplicationScoped
public class ImageFocusService {
    private static final Logger LOG = Logger.getLogger(ImageFocusService.class);
    private static final int SIZE = 320;
    private static final int AREA = SIZE * SIZE;
    private OrtSession session;
    private boolean unavailable;

    // Only called after ImageType.detect. Serialize inference to bound native memory per instance.
    public synchronized ImageFocus analyze(Path path) {
        if (unavailable) return ImageFocus.CENTER;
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
            if (image == null) return ImageFocus.CENTER;
            try (var tensor = OnnxTensor.createTensor(env, pixels(image), new long[]{1, 3, SIZE, SIZE});
                 var result = session.run(Map.of(session.getInputNames().iterator().next(), tensor))) {
                var raw = centroid(((OnnxTensor) result.get(0)).getFloatBuffer(), SIZE);
                return orient(raw, orientation(path));
            }
        } catch (Exception | LinkageError e) {
            unavailable = session == null;
            LOG.warn("Image focus unavailable, using center", e);
            return ImageFocus.CENTER;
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

    private static FloatBuffer pixels(BufferedImage source) {
        var scaled = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_RGB);
        var graphics = scaled.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            graphics.drawImage(source, 0, 0, SIZE, SIZE, null);
        } finally {
            graphics.dispose();
        }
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

    static ImageFocus centroid(FloatBuffer mask, int size) {
        double x = 0, y = 0, weight = 0;
        for (int i = 0; i < size * size; i++) {
            float score = mask.get(i);
            if (!Float.isFinite(score) || score < 0.5f) continue;
            x += (i % size + 0.5) * score;
            y += (i / size + 0.5) * score;
            weight += score;
        }
        return weight == 0 ? ImageFocus.CENTER : new ImageFocus(x / weight / size, y / weight / size);
    }

    @PreDestroy
    void close() throws OrtException {
        if (session != null) session.close();
    }
}
