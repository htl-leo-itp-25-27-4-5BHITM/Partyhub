package at.htl.media;

import org.junit.jupiter.api.Test;
import java.nio.FloatBuffer;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ImageFocusServiceTest {
    @Test
    void centersOnForegroundAndIgnoresNoise() {
        assertEquals(new ImageFocus(.75, .25),
                ImageFocusService.centroid(FloatBuffer.wrap(new float[]{.01f, 1, 0, 0}), 2));
        assertEquals(ImageFocus.CENTER, ImageFocusService.centroid(FloatBuffer.allocate(4), 2));
    }

    @Test
    void rotatesPhonePhotoClockwise() {
        assertEquals(new ImageFocus(.75, .5), ImageFocusService.orient(new ImageFocus(.5, .25), 6));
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
