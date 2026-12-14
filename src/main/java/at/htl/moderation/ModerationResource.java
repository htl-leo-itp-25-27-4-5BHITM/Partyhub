package at.htl.moderation;

import at.htl.auth.CurrentUserResolver;
import at.htl.media.Media;
import at.htl.media.MediaRepository;
import at.htl.report.ReportTargetType;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.owasp.encoder.Encode;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Admin moderation and the audit log. Admin-only, like every {@code /api/admin} resource. */
@Path("/api/admin")
@RolesAllowed(CurrentUserResolver.ADMIN_ROLE)
@Produces(MediaType.APPLICATION_JSON)
public class ModerationResource {

    public record SuspensionView(long id, SuspensionDuration duration, Integer customAmount,
                                 SuspensionLength.Unit customUnit, String durationLabel, LocalDateTime startsAt,
                                 LocalDateTime endsAt, boolean active, String category, String categoryLabel,
                                 String userMessage, String internalNote, String createdBy, LocalDateTime liftedAt,
                                 String liftedBy, String liftNote) {}

    public record GalleryItem(long id, String uploaderHandle, LocalDateTime uploadedAt) {}

    public record AuditView(long id, String admin, AdminAction.Type action, ReportTargetType targetType, long targetId,
                            Map<String, Object> snapshot, String category, String userMessage, String internalNote,
                            Map<String, Object> affected, LocalDateTime createdAt) {}

    @Inject ModerationService moderation;
    @Inject SuspensionRepository suspensions;
    @Inject AdminAuditLog audit;
    @Inject MediaRepository mediaRepository;
    @Inject EntityManager em;

    // ---------- suspensions ----------

    @GET
    @Path("/users/{id}/suspensions")
    public Response suspensions(@PathParam("id") @Positive(message = "id must be positive") long id) {
        if (em.find(at.htl.user.User.class, id) == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        LocalDateTime now = LocalDateTime.now();
        return ok(suspensions.history(id).stream().map(s -> view(s, now)).toList());
    }

    @GET
    @Path("/users/{id}/suspension-preview")
    public Response suspensionPreview(@PathParam("id") @Positive(message = "id must be positive") long id,
                                      @QueryParam("duration") @NotNull(message = "duration is required") String duration,
                                      @QueryParam("customAmount") String customAmount,
                                      @QueryParam("customUnit") String customUnit) {
        Optional<SuspensionDuration> parsed = parse(SuspensionDuration.class, duration);
        if (parsed.isEmpty()) {
            throw ModerationService.fail(Response.Status.BAD_REQUEST, "invalid_input",
                    "duration must be DAYS_7, MONTH_1, MONTHS_6, YEAR_1, PERMANENT or CUSTOM");
        }
        Optional<SuspensionLength.Unit> unit = parse(SuspensionLength.Unit.class, customUnit);
        if (customUnit != null && unit.isEmpty()) {
            throw ModerationService.fail(Response.Status.BAD_REQUEST, "invalid_input",
                    "customUnit must be MINUTES, HOURS, DAYS or MONTHS");
        }
        SuspensionLength length = new SuspensionLength(parsed.get(), wholeNumber(customAmount), unit.orElse(null));
        return ok(moderation.suspensionPreview(id, length, LocalDateTime.now()));
    }

    @POST
    @Path("/users/{id}/suspensions")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response suspend(@PathParam("id") @Positive(message = "id must be positive") long id,
                            @NotNull(message = "Suspension is required") @Valid ModerationRequests.Suspend request) {
        return Response.status(Response.Status.CREATED).entity(moderation.suspend(id, request, LocalDateTime.now())).build();
    }

    @PATCH
    @Path("/users/{id}/suspensions/active")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response change(@PathParam("id") @Positive(message = "id must be positive") long id,
                           @NotNull(message = "Change is required") @Valid ModerationRequests.ChangeSuspension request) {
        return ok(moderation.change(id, request, LocalDateTime.now()));
    }

    @POST
    @Path("/users/{id}/suspensions/active/lift")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response lift(@PathParam("id") @Positive(message = "id must be positive") long id,
                         @NotNull(message = "Body is required") @Valid ModerationRequests.Lift request) {
        return ok(moderation.lift(id, request, LocalDateTime.now()));
    }

    // ---------- parties ----------

    @GET
    @Path("/parties/{id}/cancel-preview")
    public Response cancelPreview(@PathParam("id") @Positive(message = "id must be positive") long id) {
        return ok(moderation.cancelPreview(id));
    }

    @POST
    @Path("/parties/{id}/cancel")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response cancelParty(@PathParam("id") @Positive(message = "id must be positive") long id,
                                @NotNull(message = "Cancellation is required") @Valid ModerationRequests.CancelParty request) {
        return ok(moderation.cancelParty(id, request, LocalDateTime.now()));
    }

    /** The party's photos, so an admin can look at them before removing one. */
    @GET
    @Path("/parties/{id}/media")
    public Response partyMedia(@PathParam("id") @Positive(message = "id must be positive") long id) {
        if (em.find(at.htl.party.Party.class, id) == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        return ok(em.createQuery("SELECT m FROM Media m LEFT JOIN FETCH m.user WHERE m.party.id = :id "
                        + "ORDER BY m.uploadedAt DESC, m.id DESC", Media.class)
                .setParameter("id", id).getResultList().stream()
                .map(m -> new GalleryItem(m.getId(), m.getUser() == null ? null : Encode.forHtml(m.getUser().getDistinctName()),
                        m.getUploadedAt()))
                .toList());
    }

    // ---------- photos ----------

    /** The stored image, for the admin's preview before removal. */
    @GET
    @Path("/media/{id}/image")
    @Produces({"image/jpeg", "image/png", "image/webp", "image/gif", MediaType.APPLICATION_JSON})
    public Response mediaImage(@PathParam("id") @Positive(message = "id must be positive") long id) {
        Media media = em.find(Media.class, id);
        if (media == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        return mediaRepository.resolveStoredImage(media)
                .map(image -> Response.ok(image.path().toFile(), image.type().mediaType())
                        .header("X-Content-Type-Options", "nosniff")
                        .header("Cache-Control", "private, no-store")
                        .build())
                .orElseGet(() -> Response.status(Response.Status.NOT_FOUND).build());
    }

    @POST
    @Path("/media/{id}/remove")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response removeMedia(@PathParam("id") @Positive(message = "id must be positive") long id,
                                @NotNull(message = "Removal is required") @Valid ModerationRequests.RemoveMedia request) {
        return ok(moderation.removeMedia(id, request, LocalDateTime.now()));
    }

    // ---------- audit log ----------

    @GET
    @Path("/audit")
    public Response auditLog(@QueryParam("action") String action,
                             @QueryParam("targetType") String targetType,
                             @QueryParam("targetId") @Positive(message = "targetId must be positive") Long targetId,
                             @QueryParam("admin") @Size(max = 100, message = "admin must be at most 100 characters") String adminName,
                             @QueryParam("page") @DefaultValue("0") @Min(value = 0, message = "page must not be negative")
                             @Max(value = at.htl.admin.AdminResource.MAX_PAGE, message = "page is too large") int page,
                             @QueryParam("size") @DefaultValue("20") @Min(value = 1, message = "size must be at least 1")
                             @Max(value = 50, message = "size must be at most 50") int size) {
        Optional<AdminAction.Type> type = parse(AdminAction.Type.class, action);
        Optional<ReportTargetType> target = parse(ReportTargetType.class, targetType);
        if ((action != null && !action.isBlank() && type.isEmpty()) || (targetType != null && !targetType.isBlank() && target.isEmpty())) {
            throw ModerationService.fail(Response.Status.BAD_REQUEST, "invalid_input", "Unknown action or targetType");
        }
        String admin = adminName == null || adminName.isBlank() ? null : adminName.trim();
        AdminAuditLog.Page result = audit.list(new AdminAuditLog.Filter(type.orElse(null), target.orElse(null), targetId, admin), page, size);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("page", result.page());
        body.put("size", result.size());
        body.put("total", result.total());
        body.put("items", result.items().stream().map(ModerationResource::view).toList());
        return ok(body);
    }

    // ---------- mapping ----------

    private static SuspensionView view(UserSuspension s, LocalDateTime now) {
        return new SuspensionView(s.getId(), s.getLength().duration(), s.getLength().amount(), s.getLength().unit(),
                s.getLength().label(), s.getStartsAt(), s.getEndsAt(),
                s.isActive(now), s.getCategory().name(), s.getCategory().label(), enc(s.getUserMessage()),
                enc(s.getInternalNote()), enc(s.getCreatedByName()), s.getLiftedAt(), enc(s.getLiftedByName()),
                enc(s.getLiftNote()));
    }

    private static AuditView view(AdminAction a) {
        return new AuditView(a.getId(), enc(a.getAdminUsername()), a.getAction(), a.getTargetType(), a.getTargetId(),
                encode(a.getSnapshot()), a.getCategory() == null ? null : a.getCategory().label(), enc(a.getUserMessage()),
                enc(a.getInternalNote()), encode(a.getAffected()), a.getCreatedAt());
    }

    /** HTML-encodes text values of a stored JSON map, recursively. */
    @SuppressWarnings("unchecked")
    static Map<String, Object> encode(Map<String, Object> map) {
        if (map == null) return null;
        Map<String, Object> result = new LinkedHashMap<>();
        map.forEach((key, value) -> result.put(key, encodeValue(value)));
        return result;
    }

    @SuppressWarnings("unchecked")
    private static Object encodeValue(Object value) {
        if (value instanceof String text) return Encode.forHtml(text);
        if (value instanceof Map<?, ?> nested) return encode((Map<String, Object>) nested);
        if (value instanceof List<?> list) return list.stream().map(ModerationResource::encodeValue).toList();
        return value;
    }

    private static String enc(String value) {
        return value == null ? null : Encode.forHtml(value);
    }

    private static Integer wholeNumber(String value) {
        if (value == null) return null;
        try {
            return Integer.valueOf(value.trim());
        } catch (NumberFormatException e) {
            throw ModerationService.fail(Response.Status.BAD_REQUEST, "invalid_input", "customAmount must be a whole number");
        }
    }

    private static <E extends Enum<E>> Optional<E> parse(Class<E> type, String value) {
        if (value == null || value.isBlank()) return Optional.empty();
        return Arrays.stream(type.getEnumConstants()).filter(e -> e.name().equalsIgnoreCase(value.trim())).findFirst();
    }

    private static Response ok(Object entity) {
        CacheControl noStore = new CacheControl();
        noStore.setNoStore(true);
        noStore.setPrivate(true);
        return Response.ok(entity).cacheControl(noStore).build();
    }
}
