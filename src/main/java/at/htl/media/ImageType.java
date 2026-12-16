package at.htl.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

/**
 * Gallery image formats, detected from the file's leading bytes rather than
 * the client-supplied content type or filename extension.
 */
public enum ImageType {
    JPEG("image/jpeg", "jpg"),
    PNG("image/png", "png"),
    GIF("image/gif", "gif"),
    WEBP("image/webp", "webp");

    private final String mediaType;
    private final String extension;

    ImageType(String mediaType, String extension) {
        this.mediaType = mediaType;
        this.extension = extension;
    }

    public String mediaType() {
        return mediaType;
    }

    public String extension() {
        return extension;
    }

    public static final long MAX_FILE_SIZE = 20L * 1024 * 1024;
    public static final long MAX_PIXELS = 16_000_000;

    /** Cheap content-type check for serving: nosniff + a raster MIME type prevents active content.
     * Full decode is performed once, on upload, rather than on every public image request.
     */
    public static Optional<ImageType> storedType(Path file) throws IOException {
        if (Files.size(file) == 0 || Files.size(file) > MAX_FILE_SIZE) return Optional.empty();
        return signature(file);
    }

    /** Fully decode only bounded raster content; a magic prefix alone is not an image. */
    public static Optional<ImageType> detect(Path file) throws IOException {
        if (Files.size(file) == 0 || Files.size(file) > MAX_FILE_SIZE) return Optional.empty();
        Optional<ImageType> type = signature(file);
        if (type.isEmpty()) return type;
        try (var input = javax.imageio.ImageIO.createImageInputStream(file.toFile())) {
            if (input == null) return Optional.empty();
            var readers = javax.imageio.ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return Optional.empty();
            var reader = readers.next();
            try {
                reader.setInput(input, false, true);
                int frames = reader.getNumImages(true);
                if (frames < 1 || frames > 100) return Optional.empty();
                long totalPixels = 0;
                for (int frame = 0; frame < frames; frame++) {
                    int width = reader.getWidth(frame), height = reader.getHeight(frame);
                    long pixels = (long) width * height;
                    if (width < 1 || height < 1 || pixels > MAX_PIXELS) return Optional.empty();
                    totalPixels += pixels;
                    if (totalPixels > 32_000_000) return Optional.empty();
                    var decoded = reader.read(frame);
                    if (decoded == null) return Optional.empty();
                    decoded.flush();
                }
                return type;
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    private static Optional<ImageType> signature(Path file) throws IOException {
        byte[] head = new byte[12];
        int read;
        try (InputStream in = Files.newInputStream(file)) {
            read = in.readNBytes(head, 0, head.length);
        }
        if (read >= 3 && (head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xD8 && (head[2] & 0xFF) == 0xFF) {
            return Optional.of(JPEG);
        }
        if (read >= 8 && (head[0] & 0xFF) == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G'
                && head[4] == 0x0D && head[5] == 0x0A && head[6] == 0x1A && head[7] == 0x0A) {
            return Optional.of(PNG);
        }
        if (read >= 6 && head[0] == 'G' && head[1] == 'I' && head[2] == 'F' && head[3] == '8'
                && (head[4] == '7' || head[4] == '9') && head[5] == 'a') {
            return Optional.of(GIF);
        }
        if (read >= 12 && head[0] == 'R' && head[1] == 'I' && head[2] == 'F' && head[3] == 'F'
                && head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P') {
            return Optional.of(WEBP);
        }
        return Optional.empty();
    }
}
