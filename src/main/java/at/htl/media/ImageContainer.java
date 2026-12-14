package at.htl.media;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * Read only the orientation field and animation structure. ImageIO still decodes every frame.
 * For animations copy only rendering blocks, preserving compression, timing and disposal.
 * ByteBuffer bounds all reads and skips to the current file or chunk.
 */
record ImageContainer(byte[] bytes, int orientation, int frames) {
    static ImageContainer inspect(ImageType type, byte[] bytes) throws IOException {
        ByteBuffer data = ByteBuffer.wrap(bytes);
        return switch (type) {
            case JPEG -> jpeg(data);
            case PNG -> png(data);
            case GIF -> gif(data.order(ByteOrder.LITTLE_ENDIAN));
            case WEBP -> webp(data.order(ByteOrder.LITTLE_ENDIAN));
        };
    }

    private static ImageContainer jpeg(ByteBuffer data) {
        data.position(2);
        while (data.remaining() >= 4 && unsigned(data) == 0xff) {
            int marker = unsigned(data);
            while (marker == 0xff) marker = unsigned(data);
            if (marker == 0xda || marker == 0xd9) break;
            int length = Short.toUnsignedInt(data.getShort()) - 2;
            ByteBuffer segment = data.slice(data.position(), length);
            if (marker == 0xe1 && length >= 6 && segment.getInt(0) == 0x45786966
                    && segment.getShort(4) == 0) {
                return new ImageContainer(data.array(), orientation(segment.slice(6, length - 6)), 1);
            }
            skip(data, length);
        }
        return new ImageContainer(data.array(), 1, 1);
    }

    private static ImageContainer png(ByteBuffer data) throws IOException {
        data.position(8);
        int orientation = 1;
        while (data.hasRemaining()) {
            int length = data.getInt();
            int type = data.getInt();
            if (type == 0x6163544c) throw new IOException("Animated PNG unsupported"); // acTL
            if (type == 0x65584966) orientation = orientation(data.slice(data.position(), length)); // eXIf
            skip(data, length);
            skip(data, 4); // CRC
            if (type == 0x49454e44) return new ImageContainer(data.array(), orientation, 1); // IEND
        }
        throw new IOException("Missing PNG end");
    }

    // Only the inline SHORT in TIFF IFD0 is relevant. Never follow thumbnails, GPS or nested IFDs.
    private static int orientation(ByteBuffer tiff) {
        if (tiff.remaining() < 8) return 1;
        short order = tiff.getShort();
        if (order == 0x4949) tiff.order(ByteOrder.LITTLE_ENDIAN);
        else if (order != 0x4d4d) return 1;
        if (tiff.getShort() != 42) return 1;
        int offset = tiff.getInt();
        if (offset < 8 || offset > tiff.limit() - 2) return 1;
        tiff.position(offset);
        int count = Short.toUnsignedInt(tiff.getShort());
        for (int i = 0; i < count && tiff.remaining() >= 12; i++) {
            if (tiff.getShort() == 0x112) {
                if (tiff.getShort() != 3 || tiff.getInt() != 1) return 1;
                int value = tiff.getShort();
                return value >= 1 && value <= 8 ? value : 1;
            }
            skip(tiff, 10);
        }
        return 1;
    }

    private static ImageContainer gif(ByteBuffer data) throws IOException {
        var clean = new ByteArrayOutputStream();
        data.position(6);
        int width = Short.toUnsignedInt(data.getShort()), height = Short.toUnsignedInt(data.getShort());
        checkCanvas(width, height);
        int flags = unsigned(data);
        skip(data, 2);
        skipPalette(data, flags);
        clean.write(data.array(), 0, data.position());
        int frames = 0;
        while (data.hasRemaining()) {
            int start = data.position();
            int kind = unsigned(data);
            if (kind == 0x3b) {
                clean.write(kind);
                return new ImageContainer(clean.toByteArray(), 1, frames);
            }
            boolean retain;
            if (kind == 0x2c) {
                if (++frames > 100) throw new IOException("Too many frames");
                int x = Short.toUnsignedInt(data.getShort()), y = Short.toUnsignedInt(data.getShort());
                int w = Short.toUnsignedInt(data.getShort()), h = Short.toUnsignedInt(data.getShort());
                if (x + w > width || y + h > height) throw new IOException("Invalid GIF bounds");
                skipPalette(data, unsigned(data));
                skip(data, 1); // LZW code size
                retain = true;
            } else if (kind == 0x21) {
                int label = unsigned(data);
                retain = label == 0xf9; // graphic control
                if (label == 0xff && data.remaining() >= 17 && data.get(data.position()) == 11) {
                    String app = new String(data.array(), data.position() + 1, 11, StandardCharsets.US_ASCII);
                    retain = app.equals("NETSCAPE2.0") || app.equals("ANIMEXTS1.0");
                }
            } else throw new IOException("Invalid GIF block");
            int size;
            while ((size = unsigned(data)) != 0) skip(data, size);
            int length = data.position() - start;
            if (retain && kind == 0x21 && (length != 8 && length != 19)) throw new IOException("Invalid GIF control");
            if (retain) clean.write(data.array(), start, length);
        }
        throw new IOException("Missing GIF trailer");
    }

    private static void skipPalette(ByteBuffer data, int flags) {
        if ((flags & 128) != 0) skip(data, 6 << (flags & 7));
    }

    private static ImageContainer webp(ByteBuffer data) throws IOException {
        int length = data.getInt(4);
        if (length < 4 || length > data.limit() - 8) throw new IOException("Invalid WebP size");
        data.limit(length + 8).position(12);
        var clean = new ByteArrayOutputStream();
        clean.write(data.array(), 0, 12);
        int orientation = 1, frames = 0;
        boolean animation = false;
        while (data.hasRemaining()) {
            int start = data.position();
            String tag = tag(data);
            int size = data.getInt();
            ByteBuffer body = data.slice(data.position(), size).order(ByteOrder.LITTLE_ENDIAN);
            skip(data, size + (size & 1));
            switch (tag) {
                case "VP8X" -> {
                    if (size != 10) throw new IOException("Invalid WebP header");
                    animation = (body.get(0) & 2) != 0;
                    checkCanvas(1 + uint24(body, 4), 1 + uint24(body, 7));
                    body.put(0, (byte) (body.get(0) & ~0x2c)); // clear ICC, EXIF and XMP flags
                }
                case "ANIM" -> {
                    if (size != 6) throw new IOException("Invalid WebP animation");
                }
                case "ANMF" -> {
                    if (++frames > 100) throw new IOException("Too many frames");
                    checkCanvas(1 + uint24(body, 6), 1 + uint24(body, 9));
                    body.position(16);
                    while (body.hasRemaining()) {
                        String chunk = tag(body);
                        if (!isRaster(chunk)) throw new IOException("Unexpected frame chunk");
                        int n = body.getInt();
                        skip(body, n + (n & 1));
                    }
                }
                case "EXIF" -> {
                    if (size >= 6 && body.getInt(0) == 0x66697845 && body.getShort(4) == 0) skip(body, 6);
                    orientation = orientation(body.slice());
                    continue;
                }
                default -> {
                    if (!isRaster(tag)) continue;
                }
            }
            clean.write(data.array(), start, data.position() - start);
        }
        if (animation != (frames > 0)) throw new IOException("Invalid animation");
        byte[] bytes = clean.toByteArray();
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).putInt(4, bytes.length - 8);
        return new ImageContainer(bytes, orientation, Math.max(1, frames));
    }

    private static String tag(ByteBuffer data) {
        String tag = new String(data.array(), data.arrayOffset() + data.position(), 4, StandardCharsets.US_ASCII);
        skip(data, 4);
        return tag;
    }

    private static boolean isRaster(String tag) {
        return tag.equals("VP8 ") || tag.equals("VP8L") || tag.equals("ALPH");
    }

    private static int uint24(ByteBuffer data, int offset) {
        return Short.toUnsignedInt(data.getShort(offset)) | Byte.toUnsignedInt(data.get(offset + 2)) << 16;
    }

    private static void checkCanvas(int w, int h) throws IOException {
        if (w < 1 || h < 1 || (long) w * h > ImageType.MAX_PIXELS) throw new IOException("Invalid canvas");
    }

    private static int unsigned(ByteBuffer data) {
        return Byte.toUnsignedInt(data.get());
    }

    private static void skip(ByteBuffer data, int length) {
        if (length < 0 || length > data.remaining()) throw new IllegalArgumentException("Invalid block length");
        data.position(data.position() + length);
    }
}
