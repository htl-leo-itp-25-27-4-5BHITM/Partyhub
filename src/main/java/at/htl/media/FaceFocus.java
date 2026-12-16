package at.htl.media;

import ai.onnxruntime.*;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** YuNet 2023mar. Landmark coordinates exist only during inference. */
final class FaceFocus implements AutoCloseable {
    private static final int SIZE = 640, AREA = SIZE * SIZE;
    private final OrtSession session;

    FaceFocus(OrtEnvironment env) throws IOException, OrtException {
        try (var model = getClass().getResourceAsStream("/models/yunet.onnx");
             var options = new OrtSession.SessionOptions()) {
            if (model == null) throw new IOException("Missing YuNet model");
            options.setIntraOpNumThreads(2);
            session = env.createSession(model.readAllBytes(), options);
        }
    }

    record Face(double x, double y, double width, double height, double tilt, double score) {}

    ImageFocus detect(OrtEnvironment env, BufferedImage image, double ratio, double frame) throws OrtException {
        List<Face> best = List.of();
        int turn = 0;
        double confidence = 0;
        for (int angle : new int[]{0, 90, -90, 180}) {
            List<Face> found = scan(env, image, ratio, angle);
            if (found.isEmpty()) continue;
            double score = found.getFirst().score();
            // Require strong evidence to override the camera's orientation.
            if (angle != 0 && score < .85) continue;
            if (score > confidence + .025) {
                best = found;
                confidence = score;
                turn = angle;
            }
            if (angle == 0 && score >= .9) break;
        }
        if (best.size() == 1 && confidence >= .85) {
            var face = best.getFirst();
            double uprightRatio = Math.abs(turn) == 90 ? 1 / ratio : ratio;
            double side = 2.4 * Math.max(face.width * uprightRatio, face.height);
            if (side > .04 && side < Math.max(1, uprightRatio)) {
                var detail = new BufferedImage(320, 320, BufferedImage.TYPE_INT_RGB);
                var g = detail.createGraphics();
                try {
                    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    g.translate(160, 160);
                    g.rotate(Math.toRadians(-face.tilt));
                    g.scale(uprightRatio / side, 1 / side);
                    g.translate((.5 - face.x) * 320, (.5 - face.y) * 320);
                    g.rotate(Math.toRadians(turn));
                    g.drawImage(image, -160, -160, 320, 320, null);
                } finally {
                    g.dispose();
                }
                for (Face enlarged : scan(env, detail, 1, 0)) {
                    if (enlarged.score >= .85 && Math.hypot(enlarged.x - .5, enlarged.y - .5) < .12) {
                        best = List.of(new Face(face.x, face.y, face.width, face.height, face.tilt + enlarged.tilt, confidence));
                        break;
                    }
                }
            }
        }
        return group(best, turn, ratio, frame);
    }

    private List<Face> scan(OrtEnvironment env, BufferedImage image, double ratio, int turn) throws OrtException {
        int w = Math.max(1, (int) Math.round(SIZE * Math.min(1, ratio)));
        int h = Math.max(1, (int) Math.round(SIZE * Math.min(1, 1 / ratio)));
        var input = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_RGB);
        var g = input.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.rotate(Math.toRadians(turn), SIZE / 2., SIZE / 2.);
            g.drawImage(image, (SIZE - w) / 2, (SIZE - h) / 2, w, h, null);
        } finally {
            g.dispose();
        }
        float[] data = new float[AREA * 3];
        int[] rgb = input.getRGB(0, 0, SIZE, SIZE, null, 0, SIZE);
        for (int i = 0; i < AREA; i++) {
            for (int c = 0; c < 3; c++) data[c * AREA + i] = (rgb[i] >> (8 * c)) & 255;
        }
        var faces = new ArrayList<Face>();
        try (var tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(data), new long[]{1, 3, SIZE, SIZE});
             var result = session.run(Map.of("input", tensor))) {
            for (int stride : new int[]{8, 16, 32}) {
                int grid = SIZE / stride;
                var cls = output(result, "cls_" + stride);
                var obj = output(result, "obj_" + stride);
                var box = output(result, "bbox_" + stride);
                var points = output(result, "kps_" + stride);
                for (int i = 0; i < grid * grid; i++) {
                    double score = Math.sqrt(cls.get(i) * obj.get(i));
                    if (!(score >= .78)) continue;
                    int k = i * 10;
                    double dx = points.get(k + 2) - points.get(k);
                    double dy = points.get(k + 3) - points.get(k + 1);
                    double mouth = points.get(k + 7) + points.get(k + 9);
                    if (dx * stride < 5 || mouth <= points.get(k + 1) + points.get(k + 3)) continue;
                    double tilt = Math.toDegrees(Math.atan2(dy, dx));
                    if (Math.abs(tilt) > 48) continue;
                    int sw = Math.abs(turn) == 90 ? h : w, sh = Math.abs(turn) == 90 ? w : h;
                    double x = .5 + ((i % grid + box.get(i * 4)) * stride - SIZE / 2.) / sw;
                    double y = .5 + ((i / grid + box.get(i * 4 + 1)) * stride - SIZE / 2.) / sh;
                    if (x < 0 || x > 1 || y < 0 || y > 1) continue;
                    faces.add(new Face(x, y, Math.exp(box.get(i * 4 + 2)) * stride / sw,
                            Math.exp(box.get(i * 4 + 3)) * stride / sh, tilt, score));
                }
            }
        }
        faces.sort(java.util.Comparator.comparingDouble(Face::score).reversed());
        var unique = new ArrayList<Face>();
        for (var face : faces) {
            if (unique.stream().noneMatch(f -> Math.abs(f.x - face.x) < f.width * .45
                    && Math.abs(f.y - face.y) < f.height * .45)) unique.add(face);
        }
        return unique;
    }

    private static FloatBuffer output(OrtSession.Result result, String key) {
        return ((OnnxTensor) result.get(key).orElseThrow()).getFloatBuffer();
    }

    static ImageFocus group(List<Face> faces, int turn, double ratio, double frame) {
        if (faces.isEmpty()) return null;
        double left = 1, right = 0, top = 1, bottom = 0;
        var angles = new java.util.DoubleSummaryStatistics();
        for (Face f : faces) {
            left = Math.min(left, Math.max(0, f.x - f.width / 2));
            top = Math.min(top, Math.max(0, f.y - f.height / 2));
            right = Math.max(right, Math.min(1, f.x + f.width / 2));
            bottom = Math.max(bottom, Math.min(1, f.y + f.height / 2));
            angles.accept(f.tilt);
        }
        int tilt = (int) Math.round(angles.getAverage());
        if (angles.getMax() - angles.getMin() > 10 || Math.abs(tilt) < 4 || faces.getFirst().score < .85) tilt = 0;
        int rotation = Math.floorMod(turn - tilt + 180, 360) - 180;
        double x = (left + right) / 2, y = (top + bottom) / 2;
        double aspect = (Math.abs(turn) == 90 ? 1 / ratio : ratio) / frame;
        double zoom = ImageFocusService.zoom(right - left, bottom - top, aspect, .72);
        // Keep the focus in EXIF-corrected source coordinates, independent of the display angle.
        return switch (turn) {
            case 90 -> new ImageFocus(y, 1 - x, zoom, rotation);
            case -90 -> new ImageFocus(1 - y, x, zoom, rotation);
            case 180 -> new ImageFocus(1 - x, 1 - y, zoom, rotation);
            default -> new ImageFocus(x, y, zoom, rotation);
        };
    }

    public void close() throws OrtException {
        session.close();
    }
}
