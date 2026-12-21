package at.htl.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.jboss.logging.Logger;
import org.jboss.resteasy.reactive.multipart.FileUpload;

import at.htl.party.Party;
import at.htl.party.PartyRepository;
import at.htl.user.User;
import at.htl.user.UserRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.TransactionSynchronizationRegistry;
import jakarta.ws.rs.core.Response;

@ApplicationScoped
public class MediaRepository {

    @Inject ImageFiles imageFiles;

    // Who may see and add to a party's gallery: everyone for a public party, only the host and joined
    // attendees for a private one (like the bring-along list). Pending invitees can see the party
    // details but not its gallery until they join. :callerId is -1 for anonymous callers.
    private static final String GALLERY_ACCESS_PREDICATE =
            "(UPPER(p.visibility) = 'PUBLIC'" +
            " OR p.host_user.id = :callerId" +
            " OR EXISTS (SELECT u.id FROM Party p2 JOIN p2.users u WHERE p2 = p AND u.id = :callerId))";

    static final String JOIN_TO_SEE_GALLERY = "Join the party to see the gallery";

    @Inject
    ImageFocusService imageFocus;
    @Inject
    EntityManager entityManager;
    @Inject
    PartyRepository partyRepository;
    @Inject
    UserRepository userRepository;
    @Inject
    Logger logger;
    @Inject
    TransactionSynchronizationRegistry transactionRegistry;

    public record StoredImage(Path path, ImageType type) {
    }

    /** All items of a party; the caller (null = anonymous) only decides each item's canDelete flag. */
    public List<MediaDto> getMediaByParty(Long partyId, Long callerId) {
        return entityManager.createQuery(
                        "SELECT m FROM Media m WHERE m.party.id = :partyId ORDER BY m.id",
                        Media.class)
                .setParameter("partyId", partyId)
                .getResultStream()
                .map(media -> toMediaDto(media, callerId))
                .toList();
    }

    public List<MediaDto> getVisibleMediaByUser(Long userId, Long callerId) {
        return entityManager.createQuery(
                        "SELECT m FROM Media m JOIN m.party p WHERE m.user.id = :userId AND "
                                + GALLERY_ACCESS_PREDICATE + " ORDER BY m.id",
                        Media.class)
                .setParameter("userId", userId)
                .setParameter("callerId", callerId == null ? -1L : callerId)
                .getResultStream()
                .map(media -> toMediaDto(media, callerId))
                .toList();
    }

    /** Whether the caller (null = anonymous) may see and add to the gallery of a party they can view. */
    public boolean hasGalleryAccess(Party party, Long callerId) {
        if ("PUBLIC".equalsIgnoreCase(party.getVisibility())) {
            return true;
        }
        if (callerId == null) {
            return false;
        }
        if (party.getHost_user() != null && callerId.equals(party.getHost_user().getId())) {
            return true;
        }
        return entityManager.createQuery(
                        "SELECT COUNT(u) FROM Party p JOIN p.users u WHERE p.id = :partyId AND u.id = :callerId", Long.class)
                .setParameter("partyId", party.getId())
                .setParameter("callerId", callerId)
                .getSingleResult() > 0;
    }

    /** The media item, if it exists and the caller (null = anonymous) may see its party's gallery. */
    public Optional<Media> findVisibleMedia(long mediaId, Long callerId) {
        return entityManager.createQuery(
                        "SELECT m FROM Media m JOIN m.party p WHERE m.id = :mediaId AND " + GALLERY_ACCESS_PREDICATE
                                + " AND " + at.htl.moderation.SuspensionRepository.HOST_NOT_SUSPENDED,
                        Media.class)
                .setParameter("mediaId", mediaId)
                .setParameter("suspensionNow", java.time.LocalDateTime.now())
                .setParameter("callerId", callerId == null ? -1L : callerId)
                .getResultStream()
                .findFirst();
    }

    /** The uploader and the party host may delete an item; anonymous callers never. */
    public boolean canDelete(Media media, Long callerId) {
        if (callerId == null) {
            return false;
        }
        User uploader = media.getUser();
        User host = media.getParty().getHost_user();
        return (uploader != null && callerId.equals(uploader.getId()))
                || (host != null && callerId.equals(host.getId()));
    }

    /**
     * Deletes a gallery item for its uploader or the party host. Items the caller cannot view are
     * reported as 404 so the response does not reveal private media. The row is removed inside the
     * caller's transaction and the file only after commit, so a rollback never leaves a listed item
     * without its image. Must run inside a transaction.
     */
    public Response delete(long mediaId, long callerId) {
        Media media = entityManager.find(Media.class, mediaId);
        if (media == null) {
            return error(Response.Status.NOT_FOUND, "media_not_found", "Media not found");
        }
        // The uploader keeps the right to delete their photo even after leaving a private party.
        if (!canDelete(media, callerId)) {
            if (findVisibleMedia(mediaId, callerId).isEmpty()) {
                return error(Response.Status.NOT_FOUND, "media_not_found", "Media not found");
            }
            return error(Response.Status.FORBIDDEN, "media_delete_forbidden", "Only the uploader or the party host can delete this photo");
        }

        remove(media);
        logger.infof("Deleted gallery media %d by user %d", mediaId, callerId);
        return Response.noContent().build();
    }

    /**
     * Removes the media row inside the caller's transaction and its file only after commit, so a rollback never
     * leaves a listed item without its image. Used by the uploader/host deletion and by admins.
     */
    public void remove(Media media) {
        imageFiles.removeMediaAfterCommit(media);
        // Party.media cascades ALL and is loaded eagerly; without this the flush would re-persist the item
        media.getParty().getMedia().remove(media);
        entityManager.remove(media);
        entityManager.flush();
    }

    public Optional<StoredImage> resolveStoredImage(Media media) {
        return resolveStoredImage(media, false);
    }

    public Optional<StoredImage> resolveStoredImage(Media media, boolean preview) {
        try {
            Path path = "party14/spring-party-photo.jpg".equals(media.getFile())
                    ? Paths.get("deployment/gallery/spring-party-photo.jpg").toAbsolutePath()
                    : imageFiles.readMedia(media.getFile(), preview);
            if (path == null || !Files.isRegularFile(path)) return Optional.empty();
            return ImageType.storedType(path).map(type -> new StoredImage(path, type));
        } catch (IOException | java.nio.file.InvalidPathException e) {
            logger.warnf("Backing image for media %d is unavailable", media.getId());
            return Optional.empty();
        }
    }

    /** Process one file at a time. Any failure rolls back the whole request and its files. */
    public Response upload(FileUploadInput input, long partyId, long userId) {
        Party party = partyRepository.getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return error(Response.Status.NOT_FOUND, "party_not_found", "Party not found");
        }
        if (!hasGalleryAccess(party, userId)) {
            return error(Response.Status.FORBIDDEN, "gallery_members_only", JOIN_TO_SEE_GALLERY);
        }
        Instant deadline = party.getGalleryUploadDeadline();
        if (deadline != null && !Instant.now().isBefore(deadline)) {
            return error(Response.Status.CONFLICT, "gallery_upload_closed", "Photo uploads close 48 hours after the party ends");
        }
        User user = userRepository.getUser(userId);

        List<Media> created = new ArrayList<>();
        boolean complete = false;
        try {
            for (FileUpload file : input.file) {
                if (file == null || file.uploadedFile() == null || file.size() == 0) {
                    return error(Response.Status.BAD_REQUEST, "image_empty", "Empty files are not allowed");
                }
                if (file.size() > ImageType.MAX_FILE_SIZE) {
                    return error(Response.Status.BAD_REQUEST, "image_too_large", "File size must be at most 20 MiB");
                }
                var result = ImageOptimizer.process(file.uploadedFile(), ImageOptimizer.Purpose.GALLERY);
                if (result.isEmpty()) {
                    return error(Response.Status.BAD_REQUEST, "image_type_unsupported", "Only image files (JPEG, PNG, GIF, WebP) are allowed");
                }
                String reference = imageFiles.storeMedia(partyId, result.get());
                Media item = new Media(party, user, reference);
                item.focus = imageFocus.analyze(file.uploadedFile(), 1);
                created.add(item);
            }
            created.forEach(entityManager::persist);
            entityManager.flush();
            complete = true;
            return Response.ok(created.stream().map(media -> toMediaDto(media, userId)).toList()).build();
        } catch (IOException e) {
            logger.errorf(e, "Failed to store gallery upload for party %d", partyId);
            return error(Response.Status.INTERNAL_SERVER_ERROR, "image_store_failed", "Failed to store the uploaded image");
        } finally {
            if (!complete) transactionRegistry.setRollbackOnly();
        }
    }

    private Response error(Response.Status status, String code, String message) {
        return Response.status(status).entity(at.htl.validation.ApiError.legacy(code, message)).build();
    }

    private MediaDto toMediaDto(Media media, Long callerId) {
        User uploader = media.getUser();
        return new MediaDto(media.getId(), media.getParty().getId(), canDelete(media, callerId),
                uploader == null ? null : uploader.getId(),
                uploader == null ? null : uploader.getDistinctName(),
                uploader == null ? null : uploader.getDisplayName(),
                media.getUploadedAt(), media.focus);
    }
}
