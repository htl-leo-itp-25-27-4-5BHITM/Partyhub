package at.htl.media;

import ai.onnxruntime.*;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.util.Map;

/** UltraFace RFB-320. Only the combined face bounds are used, no identity data. */
final class FaceFocus implements AutoCloseable {
    private static final int WIDTH = 320, HEIGHT = 240, AREA = WIDTH * HEIGHT;
    private final OrtSession session;

    FaceFocus(OrtEnvironment env) throws IOException, OrtException {
        try (var model = getClass().getResourceAsStream("/models/ultraface.onnx");
             var options = new OrtSession.SessionOptions()) {
            if (model == null) throw new IOException("Missing UltraFace model");
            options.setIntraOpNumThreads(2);
            session = env.createSession(model.readAllBytes(), options);
        }
    }

    ImageFocus detect(OrtEnvironment env, BufferedImage image, double aspect) throws OrtException {
        var resized = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        var g = resized.createGraphics();
        try {
            g.drawImage(image, 0, 0, WIDTH, HEIGHT, null);
        } finally {
            g.dispose();
        }
        float[] data = new float[AREA * 3];
        for (int i = 0; i < AREA; i++) {
            int p = resized.getRGB(i % WIDTH, i / WIDTH);
            for (int c = 0; c < 3; c++) {
                data[c * AREA + i] = (((p >> (16 - c * 8)) & 255) - 127) / 128f;
            }
        }
        try (var input = OnnxTensor.createTensor(env, FloatBuffer.wrap(data), new long[]{1, 3, HEIGHT, WIDTH});
             var result = session.run(Map.of(session.getInputNames().iterator().next(), input))) {
            return group(((OnnxTensor) result.get("scores").orElseThrow()).getFloatBuffer(),
                    ((OnnxTensor) result.get("boxes").orElseThrow()).getFloatBuffer(), aspect);
        }
    }

    static ImageFocus group(FloatBuffer scores, FloatBuffer boxes, double aspect) {
        double left = 1, right = 0, top = 1, bottom = 0;
        for (int i = 0; i < scores.limit() / 2; i++) {
            if (!(scores.get(2 * i + 1) >= .9f)) continue;
            left = Math.min(left, Math.max(0, boxes.get(i * 4)));
            top = Math.min(top, Math.max(0, boxes.get(i * 4 + 1)));
            right = Math.max(right, Math.min(1, boxes.get(i * 4 + 2)));
            bottom = Math.max(bottom, Math.min(1, boxes.get(i * 4 + 3)));
        }
        if (!(left < right && top < bottom)) return null;
        return new ImageFocus((left + right) / 2, (top + bottom) / 2,
                ImageFocusService.zoom(right - left, bottom - top, aspect, .72));
    }

    public void close() throws OrtException {
        session.close();
    }
}
