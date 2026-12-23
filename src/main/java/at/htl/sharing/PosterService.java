package at.htl.sharing;

import at.htl.media.ImageType;
import at.htl.party.Party;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;

/** Call only after checking public visibility on this request. Null selects the generic invitation. */
@ApplicationScoped
public class PosterService {
    private static final int WIDTH = 1200, HEIGHT = 630;
    private final LinkedHashMap<String, byte[]> cache = new LinkedHashMap<>(64, 0.75f, true);
    private final Font display = loadFont();

    @Inject EntityManager em;

    public String version(Party party) {
        return version(party, cover(party));
    }

    public byte[] render(Party party) {
        byte[] cover = cover(party);
        String key = version(party, cover);
        // Serialize misses to bound the number of decoded images and canvases in memory.
        synchronized (cache) {
            byte[] jpg = cache.computeIfAbsent(key, ignored -> draw(party, cover));
            if (cache.size() > 64) cache.pollFirstEntry();
            return jpg;
        }
    }

    byte[] cover(Party party) {
        if (party == null || !party.getHasCoverPhoto()) return null;
        return em.createQuery("""
                select c.imageBytes from PartyCoverPhoto c
                where c.partyId = :id
                """, byte[].class).setParameter("id", party.getId()).getResultList()
                .stream().findFirst().orElse(null);
    }

    private static String version(Party party, byte[] cover) {
        if (party == null) return "private-v2";
        // Cover-only edits do not necessarily change the party's update timestamp.
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            String fields = "v2|" + party.getId() + "|" + party.getTime_start() + "|" + party.getTitle() + "\0";
            hash.update(fields.getBytes(StandardCharsets.UTF_8));
            if (cover != null) hash.update(cover);
            return HexFormat.of().formatHex(hash.digest(), 0, 12);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static Font loadFont() {
        try (InputStream file = PosterService.class.getResourceAsStream(
                "/META-INF/resources/fonts/LuckiestGuy-Regular.ttf")) {
            if (file != null) return Font.createFont(Font.TRUETYPE_FONT, file);
        } catch (FontFormatException | IOException ignored) {
            // Use the system fallback when the packaged font cannot be loaded.
        }
        return new Font(Font.SANS_SERIF, Font.BOLD, 1);
    }

    private static BufferedImage decode(byte[] bytes) {
        if (bytes == null || bytes.length > ImageType.MAX_FILE_SIZE) return null;
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return null;
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > ImageType.MAX_PIXELS) return null;
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException unreadable) {
            return null;
        }
    }

    private byte[] draw(Party party, byte[] bytes) {
        BufferedImage canvas = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            BufferedImage cover = decode(bytes);
            if (cover != null) {
                // Keep the host's artwork clear. The title and time are already in the card text.
                double scale = Math.max((double) WIDTH / cover.getWidth(), (double) HEIGHT / cover.getHeight());
                int w = (int) Math.ceil(scale * cover.getWidth()), h = (int) Math.ceil(scale * cover.getHeight());
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                g.drawImage(cover, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h, new Color(0x1a1040), null);
            } else {
                drawDefault(g, party == null);
            }
        } finally {
            g.dispose();
        }
        try (var output = new ByteArrayOutputStream()) {
            ImageIO.write(canvas, "jpg", output);
            return output.toByteArray();
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    private void drawDefault(Graphics2D g, boolean restricted) {
        try (InputStream photo = PosterService.class.getResourceAsStream("/invitation-default.jpg")) {
            if (photo == null) throw new FileNotFoundException("invitation-default.jpg");
            g.drawImage(ImageIO.read(photo), 0, 0, WIDTH, HEIGHT, null);
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
        g.setFont(display.deriveFont(54f));
        g.setColor(Color.WHITE);
        g.drawString("Party", 48, 581);
        g.setColor(new Color(0xff5483));
        g.drawString("Hub", 48 + g.getFontMetrics().stringWidth("Party"), 581);
        if (restricted) {
            g.setColor(Color.WHITE);
            g.setStroke(new BasicStroke(6));
            g.drawArc(1099, 530, 34, 48, 0, 180);
            g.fillRoundRect(1088, 552, 56, 38, 9, 9);
        }
    }
}
