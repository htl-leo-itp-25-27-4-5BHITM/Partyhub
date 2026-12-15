package at.htl.media;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.HexFormat;

import static at.htl.media.ImageOptimizer.Purpose.*;
import static org.junit.jupiter.api.Assertions.*;

class ImageOptimizerTest {
    @TempDir Path dir;

    private static BufferedImage decode(ImageOptimizer.Encoded image) throws Exception {
        return ImageIO.read(new ByteArrayInputStream(image.bytes()));
    }

    private static void assertPrivateDataRemoved(ImageOptimizer.Encoded image) {
        String data = new String(image.bytes(), StandardCharsets.ISO_8859_1);
        assertFalse(data.contains("Exif"));
        assertFalse(data.contains("private"));
    }

    @Test void cameraOrientationAndMetadataAreHandledBeforeResizing() throws Exception {
        var photo = new BufferedImage(2400, 1200, BufferedImage.TYPE_INT_RGB);
        var g = photo.createGraphics();
        g.setColor(Color.RED);
        g.fillRect(0, 0, 1200, 1200);
        g.dispose();
        var raw = new ByteArrayOutputStream();
        ImageIO.write(photo, "jpg", raw);
        Path file = dir.resolve("camera.bin");
        try (var out = new DataOutputStream(Files.newOutputStream(file))) {
            out.writeShort(0xffd8);
            out.writeShort(0xffe1);
            // TIFF IFD0, orientation 6 (clockwise), followed by an opaque private payload.
            byte[] exif = HexFormat.of().parseHex("45786966000049492a0008000000010012010300010000000600000000000000");
            out.writeShort(2 + exif.length + 7);
            out.write(exif);
            out.writeBytes("private");
            out.write(raw.toByteArray(), 2, raw.size() - 2);
        }
        var result = ImageOptimizer.process(file, GALLERY).orElseThrow();
        var full = decode(result.full());
        assertEquals(1024, full.getWidth());
        assertEquals(2048, full.getHeight());
        assertTrue(new Color(full.getRGB(100, 100)).getRed() > 200);
        assertTrue(new Color(full.getRGB(100, 1900)).getRed() < 30);
        assertEquals(480, decode(result.preview()).getHeight());
        assertTrue(result.preview().bytes().length < result.full().bytes().length);
        assertPrivateDataRemoved(result.full());
        assertPrivateDataRemoved(result.preview());
    }

    @Test void preservesAlphaAndDoesNotUpscale() throws Exception {
        Path file = dir.resolve("transparent");
        var image = new BufferedImage(2000, 1000, BufferedImage.TYPE_INT_ARGB);
        ImageIO.write(image, "png", file.toFile());
        for (var purpose : ImageOptimizer.Purpose.values()) {
            var result = ImageOptimizer.process(file, purpose).orElseThrow();
            var full = decode(result.full());
            assertEquals(Math.min(2000, purpose.full), full.getWidth());
            assertEquals(0, full.getRGB(0, 0) >>> 24);
            var preview = decode(result.preview());
            assertEquals(purpose.preview / 2, preview.getHeight());
            assertEquals(0, preview.getRGB(0, 0) >>> 24);
        }
        Files.copy(getClass().getResourceAsStream("/validation/valid.webp"), dir.resolve("tiny"));
        var tiny = ImageOptimizer.process(dir.resolve("tiny"), PROFILE).orElseThrow();
        assertNull(tiny.preview());
        assertEquals(2, decode(tiny.full()).getWidth());
    }

    // Two 4x3 frames (red, blue) with a GIF comment or WebP XMP chunk.
    private static final String GIF = "R0lGODlhBAADAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh/gdwcml2YXRlACH5BAAyAAAALAAAAAAEAAMAAAgIAAEIHEhQYEAAIfkEATIAAQAsAAAAAAQAAwCBAAD/AAAAAAAAAAAACAgAAQgcSFBgQAA7";
    private static final String WEBP = "UklGRpQAAABXRUJQVlA4WAoAAAAGAAAAAwAAAgAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAAMAAAIAAPQBAAJWUDhMDwAAAC8DgAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAMAAAIAAPQBAABWUDhMDwAAAC8DgAAABxDR//4HIqL/AQBYTVAgBwAAAHByaXZhdGUA";

    @Test void retainsMotionButStripsPrivateExtensionsAndUsesStillPreview() throws Exception {
        Path file = dir.resolve("animation");
        for (String encoded : new String[]{GIF, WEBP}) {
            Files.write(file, Base64.getDecoder().decode(encoded));
            var result = ImageOptimizer.process(file, COVER).orElseThrow();
            assertPrivateDataRemoved(result.full());
            assertPrivateDataRemoved(result.preview());
            assertEquals(4, decode(result.preview()).getWidth());
            try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(result.full().bytes()))) {
                var reader = ImageIO.getImageReaders(input).next();
                try {
                    reader.setInput(input);
                    assertEquals(2, reader.getNumImages(true));
                    assertNotEquals(reader.read(0).getRGB(0, 0), reader.read(1).getRGB(0, 0));
                } finally {
                    reader.dispose();
                }
            }
        }
    }

    @Test void rejectsExcessiveFrameCountsAndLogicalCanvas() throws Exception {
        byte[] gif = Base64.getDecoder().decode(GIF);
        Path file = dir.resolve("large.gif");
        try (var out = Files.newOutputStream(file)) {
            out.write(gif, 0, 25);
            for (int i = 0; i < 51; i++) out.write(gif, 25, gif.length - 26);
            out.write(0x3b);
        }
        assertTrue(ImageOptimizer.process(file, PROFILE).isEmpty());
        java.util.Arrays.fill(gif, 6, 10, (byte) 0xff);
        Files.write(file, gif);
        assertTrue(ImageOptimizer.process(file, GALLERY).isEmpty());
    }
}
