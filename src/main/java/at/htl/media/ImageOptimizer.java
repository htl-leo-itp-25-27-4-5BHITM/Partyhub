package at.htl.media;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.concurrent.Semaphore;

/** Common upload boundary. No decoder or encoder runs on the read path. */
public final class ImageOptimizer {
    public enum Purpose {
        GALLERY(2048, 480), PROFILE(768, 160), COVER(1600, 640);

        final int full, preview;
        Purpose(int full, int preview) {
            this.full = full;
            this.preview = preview;
        }
    }

    public record Encoded(ImageType type, byte[] bytes) {}
    /** A null preview means the full image already fits. */
    public record Result(Encoded full, Encoded preview) {}
    record Decoded(ImageType type, BufferedImage first, int orientation, byte[] animation) {}

    private static final Semaphore SLOTS = new Semaphore(2, true);

    private ImageOptimizer() {}

    public static Optional<Result> process(Path file, Purpose purpose) throws IOException {
        SLOTS.acquireUninterruptibly();
        try {
            var decoded = decode(file);
            if (decoded.isEmpty()) return Optional.empty();
            Decoded image = decoded.get();
            BufferedImage first = image.first();
            boolean animated = image.animation() != null;
            boolean png = first.getColorModel().hasAlpha() || image.type() == ImageType.PNG
                    || image.type() == ImageType.GIF;
            Encoded full = animated ? new Encoded(image.type(), image.animation())
                    : encode(first, image.orientation(), purpose.full, png, 0.85f);
            Encoded preview = animated || Math.max(first.getWidth(), first.getHeight()) > purpose.preview
                    ? encode(first, image.orientation(), purpose.preview, png, 0.78f) : null;
            return Optional.of(new Result(full, preview));
        } finally {
            SLOTS.release();
        }
    }

    static Optional<Decoded> decode(Path file) throws IOException {
        var type = ImageType.storedType(file);
        if (type.isEmpty()) return Optional.empty();
        byte[] source = Files.readAllBytes(file);
        try {
            ImageContainer container = ImageContainer.inspect(type.get(), source);
            try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(container.bytes()))) {
                var readers = ImageIO.getImageReaders(input);
                if (!readers.hasNext()) return Optional.empty();
                var reader = readers.next();
                try {
                    reader.setInput(input, false, true);
                    int frames = reader.getNumImages(true);
                    if (frames < 1 || frames > 100 || frames != container.frames()) return Optional.empty();
                    long total = 0;
                    BufferedImage first = null;
                    for (int i = 0; i < frames; i++) {
                        int w = reader.getWidth(i), h = reader.getHeight(i);
                        long pixels = (long) w * h;
                        if (w < 1 || h < 1 || pixels > ImageType.MAX_PIXELS) return Optional.empty();
                        total += pixels;
                        if (total > 32_000_000) return Optional.empty();
                        BufferedImage frame = reader.read(i);
                        if (frame == null) return Optional.empty();
                        if (i == 0) first = frame;
                        else frame.flush();
                    }
                    if (frames > 1 && container.orientation() != 1) return Optional.empty();
                    return Optional.of(new Decoded(type.get(), first, container.orientation(),
                            frames > 1 ? container.bytes() : null));
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | RuntimeException invalid) {
            // Malformed containers and codec failures must never expose decoder details.
            return Optional.empty();
        }
    }

    private static Encoded encode(BufferedImage source, int orientation, int bound, boolean png, float quality)
            throws IOException {
        // Lossless re-encoding (especially indexed input) can grow beyond the serving limit.
        while (true) {
            BufferedImage scaled = render(source, orientation, bound);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            if (png) {
                if (!ImageIO.write(scaled, "png", bytes)) throw new IOException("Missing PNG encoder");
            } else {
                var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
                try (var output = new MemoryCacheImageOutputStream(bytes)) {
                    writer.setOutput(output);
                    var params = writer.getDefaultWriteParam();
                    params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                    params.setCompressionQuality(quality);
                    writer.write(null, new IIOImage(scaled, null, null), params);
                } finally {
                    writer.dispose();
                }
            }
            if (bytes.size() <= ImageType.MAX_FILE_SIZE) {
                return new Encoded(png ? ImageType.PNG : ImageType.JPEG, bytes.toByteArray());
            }
            bound = bound * 3 / 4;
        }
    }

    private static BufferedImage render(BufferedImage source, int orientation, int bound) {
        int w = source.getWidth(), h = source.getHeight();
        double ratio = Math.min(1, (double) bound / Math.max(w, h));
        int x = Math.max(1, (int) Math.round(w * ratio));
        int y = Math.max(1, (int) Math.round(h * ratio));
        boolean swap = orientation >= 5;
        var target = new BufferedImage(swap ? y : x, swap ? x : y, source.getColorModel().hasAlpha()
                ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        AffineTransform transform = switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, x, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, x, y);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, y);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, y, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, y, x);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, x);
            default -> new AffineTransform();
        };
        transform.scale((double) x / w, (double) y / h);
        var graphics = target.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.drawImage(source, transform, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }
}
