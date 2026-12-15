package at.htl.resource;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

final class ImageFixtures {
    private ImageFixtures() {}

    static byte[] png(int width) {
        try {
            var out = new ByteArrayOutputStream();
            var image = new BufferedImage(width, Math.max(1, width / 2), BufferedImage.TYPE_INT_ARGB);
            image.setRGB(0, 0, 0xffff0000);
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new AssertionError(e);
        }
    }

    static BufferedImage decode(byte[] bytes) {
        try {
            return ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (IOException e) {
            throw new AssertionError(e);
        }
    }
}
