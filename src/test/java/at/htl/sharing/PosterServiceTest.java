package at.htl.sharing;

import at.htl.party.Party;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.*;

class PosterServiceTest {
    private final Party party = new Party();
    private byte[] cover;
    private final PosterService posters = new PosterService() {
        @Override byte[] cover(Party p) { return p == null ? null : cover; }
    };

    @Test
    void privateAndPublicArtworkAreDistinctJpegs() throws IOException {
        party.setTitle("Danube Disco");
        party.setTime_start(LocalDateTime.of(2027, 7, 24, 20, 0));
        byte[] generic = posters.render(null);
        byte[] event = posters.render(party);
        assertFalse(Arrays.equals(generic, event));
        for (byte[] bytes : new byte[][]{generic, event}) {
            assertEquals(0xff, Byte.toUnsignedInt(bytes[0]));
            assertEquals(0xd8, Byte.toUnsignedInt(bytes[1]));
            var image = ImageIO.read(new ByteArrayInputStream(bytes));
            assertEquals(1200, image.getWidth());
            assertEquals(630, image.getHeight());
        }
    }

    @Test
    void uploadedCoverHasNoWatermarkOrTextOverlay() throws IOException {
        var solid = new java.awt.image.BufferedImage(1200, 630, java.awt.image.BufferedImage.TYPE_INT_RGB);
        var output = new java.io.ByteArrayOutputStream();
        ImageIO.write(solid, "png", output);
        cover = output.toByteArray();
        party.setTitle("Do not paint this over the cover");
        var image = ImageIO.read(new ByteArrayInputStream(posters.render(party)));
        assertTrue(Arrays.stream(image.getRGB(0, 0, 1200, 630, null, 0, 1200))
                .allMatch(pixel -> pixel == java.awt.Color.BLACK.getRGB()));
    }

    @Test
    void coverOnlyUpdateInvalidatesAndCorruptCoverFallsBack() throws IOException {
        party.setTitle("🌅".repeat(75));
        String original = posters.version(party);
        byte[] fallback = posters.render(party);
        assertSame(fallback, posters.render(party));
        cover = new byte[]{1, 2, 3};
        assertArrayEquals(fallback, posters.render(party));
        try (var file = getClass().getResourceAsStream("/validation/valid.jpg")) {
            assertNotNull(file);
            cover = file.readAllBytes();
        }
        assertNotEquals(original, posters.version(party));
        assertFalse(Arrays.equals(fallback, posters.render(party)));
        String beforeRename = posters.version(party);
        party.setTitle("New title");
        assertNotEquals(beforeRename, posters.version(party));
    }
}
