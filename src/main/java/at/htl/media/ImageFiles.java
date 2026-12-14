package at.htl.media;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Status;
import jakarta.transaction.Synchronization;
import jakarta.transaction.TransactionSynchronizationRegistry;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.UUID;

/** Generated references are published by the database transaction only after both writes succeed. */
@ApplicationScoped
public class ImageFiles {
    @Inject TransactionSynchronizationRegistry transactions;
    @Inject Logger logger;
    @ConfigProperty(name = "partyhub.media.upload-dir", defaultValue = "uploads/media") String gallery;
    @ConfigProperty(name = "partyhub.profile-picture.upload-dir", defaultValue = "uploads/profiles") String profiles;

    private static Path resolve(String directory, String reference) throws IOException {
        Path root = Path.of(directory).toAbsolutePath().normalize();
        if (reference == null || reference.isBlank() || Files.isSymbolicLink(root)) {
            throw new IOException("Invalid upload reference");
        }
        Path path = root.resolve(reference).normalize();
        if (!path.startsWith(root) || path.equals(root)) throw new IOException("Invalid upload reference");
        for (Path parent = path.getParent(); !parent.equals(root); parent = parent.getParent()) {
            if (Files.isSymbolicLink(parent)) throw new IOException("Invalid upload directory");
        }
        return path;
    }

    private static Path preview(Path full) {
        return full.resolveSibling(full.getFileName() + ".preview");
    }

    public Path readMedia(String reference, boolean small) throws IOException {
        return read(gallery, reference, small);
    }

    public Path readProfile(String reference, boolean small) throws IOException {
        return read(profiles, reference, small);
    }

    static Path read(String directory, String reference, boolean small) throws IOException {
        Path full = resolve(directory, reference);
        if (!Files.isRegularFile(full, LinkOption.NOFOLLOW_LINKS)) return null;
        Path preview = preview(full);
        if (small && Files.isRegularFile(preview, LinkOption.NOFOLLOW_LINKS)
                && ImageType.storedType(preview).isPresent()) return preview;
        return full;
    }

    public String storeMedia(long partyId, ImageOptimizer.Result result) throws IOException {
        return store(gallery, "party" + partyId + "/", result);
    }

    public String storeProfile(long userId, ImageOptimizer.Result result) throws IOException {
        return store(profiles, "profile_" + userId + "_", result);
    }

    private String store(String directory, String prefix, ImageOptimizer.Result result) throws IOException {
        String reference = prefix + UUID.randomUUID() + "." + result.full().type().extension();
        Path full = resolve(directory, reference);
        Files.createDirectories(full.getParent());
        Files.createFile(full);
        try {
            whenComplete(directory, reference, false);
            Files.write(full, result.full().bytes(), StandardOpenOption.WRITE, LinkOption.NOFOLLOW_LINKS);
            if (result.preview() != null) {
                Files.write(preview(full), result.preview().bytes(), StandardOpenOption.CREATE_NEW);
            }
            return reference;
        } catch (IOException | RuntimeException failure) {
            removeQuietly(directory, reference);
            throw failure;
        }
    }

    public void removeMediaAfterCommit(Media media) {
        whenComplete(gallery, media.getFile(), true);
    }

    public void removeProfileAfterCommit(String reference) {
        whenComplete(profiles, reference, true);
    }

    private void whenComplete(String directory, String reference, boolean onCommit) {
        if (reference == null) return;
        transactions.registerInterposedSynchronization(new Synchronization() {
            @Override public void beforeCompletion() {}
            @Override public void afterCompletion(int status) {
                if ((status == Status.STATUS_COMMITTED) == onCommit) removeQuietly(directory, reference);
            }
        });
    }

    private void removeQuietly(String directory, String reference) {
        try {
            remove(directory, reference);
        } catch (IOException | RuntimeException failure) {
            logger.warn("Failed to remove stored image", failure);
        }
    }

    /** Account cleanup retries on I/O failure, including when only one variant remains. */
    public void removeAccountFile(String reference) throws IOException {
        remove(reference.startsWith("party") ? gallery : profiles, reference);
    }

    static void remove(String directory, String reference) throws IOException {
        Path full = resolve(directory, reference);
        Files.deleteIfExists(preview(full));
        Files.deleteIfExists(full);
    }
}
