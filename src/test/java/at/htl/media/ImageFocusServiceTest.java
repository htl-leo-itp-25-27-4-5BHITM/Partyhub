package at.htl.media;

import org.junit.jupiter.api.Test;
import java.nio.FloatBuffer;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ImageFocusServiceTest {
    @Test
    void centersOnForegroundAndIgnoresNoise() {
        assertEquals(new ImageFocus(.75, .25, 1.4),
                ImageFocusService.centroid(FloatBuffer.wrap(new float[]{.01f, 1, 0, 0}), 2, 1));
        assertEquals(ImageFocus.CENTER, ImageFocusService.centroid(FloatBuffer.allocate(4), 2, 1));
    }

    @Test
    void rotatesPhonePhotoClockwise() {
        assertEquals(new ImageFocus(.75, .5), ImageFocusService.orient(new ImageFocus(.5, .25), 6));
    }

    @Test
    void framesMultipleFacesWithoutStraighteningConflictingTilts() {
        var first = new FaceFocus.Face(.1875, .375, .125, .25, 12, .95);
        var second = new FaceFocus.Face(.5625, .375, .125, .25, -7, .93);
        assertEquals(new ImageFocus(.375, .375, 1.4), FaceFocus.group(java.util.List.of(first, second), 0, 1, 1));
        assertEquals(new ImageFocus(.375, .8125, 1.4, 78), FaceFocus.group(java.util.List.of(first), 90, 1, 1));
        assertFalse(new ImageFocus(.5, .5, 1, 181).valid());
        assertEquals(1, ImageFocusService.zoom(.9, .8, .5, .88));
        assertFalse(new ImageFocus(.5, .5, 4).valid());
    }

    @Test
    void allowsHorizontalPanForTallOffCenterObject() {
        var mask = FloatBuffer.wrap(new float[]{1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0});
        var result = ImageFocusService.centroid(mask, 4, .45);
        assertEquals(1.15, result.zoom());
        assertTrue(result.x() < .5 && result.y() < .5);
    }

    @Test
    void reportsUndecodableImageAsUnavailableInsteadOfCenter() throws Exception {
        var service = new ImageFocusService();
        var file = java.nio.file.Files.createTempFile("focus", ".png");
        try {
            java.nio.file.Files.write(file, new byte[]{1, 2, 3});
            assertTrue(service.suggest(file, 1).isEmpty());
            assertEquals(ImageFocus.CENTER, service.analyze(file, 1));
        } finally {
            java.nio.file.Files.deleteIfExists(file);
            service.close();
        }
    }

    @Test
    void runsBundledModel() throws Exception {
        var service = new ImageFocusService();
        try {
            var focus = service.analyze(Path.of("deployment/gallery/spring-party-photo.jpg"));
            assertNotSame(ImageFocus.CENTER, focus);
            assertTrue(focus.x() > 0 && focus.x() < 1 && focus.y() > 0 && focus.y() < 1);
        } finally {
            service.close();
        }
    }
}
