package at.htl.report;

import at.htl.admin.AdminIdentity;
import at.htl.auth.CurrentUserResolver;
import at.htl.moderation.AdminAction;
import at.htl.moderation.AdminAuditLog;
import at.htl.validation.StrictTextDeserializer;
import at.htl.validation.TextInput;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Map;
import java.util.Optional;

/** The admins' report queue. Admin-only, like every {@code /api/admin} resource. */
@Path("/api/admin/reports")
@RolesAllowed(CurrentUserResolver.ADMIN_ROLE)
@Produces(MediaType.APPLICATION_JSON)
public class AdminReportResource {

    public enum Outcome { DISMISSED, ACTION_TAKEN }

    public record ResolveRequest(
            @NotNull(message = "outcome is required")
            Outcome outcome,

            @Size(max = 1000, message = "note must be at most 1000 characters")
            @TextInput(multiline = true, message = "note contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class)
            String note) {}

    /** AUTOMATIC returns to the priority of the report reasons. */
    public enum PriorityChoice { HIGH, NORMAL, LOW, AUTOMATIC }

    public record PriorityRequest(@NotNull(message = "priority is required") PriorityChoice priority) {}

    @Inject
    ReportReviewService reviewService;

    @Inject
    AdminIdentity admin;

    @Inject
    AdminAuditLog audit;

    @GET
    public Response queue(@QueryParam("targetType") String targetType,
                          @QueryParam("status") String status,
                          @QueryParam("priority") String priority,
                          @QueryParam("page") @DefaultValue("0")
                          @Min(value = 0, message = "page must not be negative")
                             @Max(value = at.htl.admin.AdminResource.MAX_PAGE, message = "page is too large") int page,
                          @QueryParam("size") @DefaultValue("20")
                          @Min(value = 1, message = "size must be at least 1")
                          @Max(value = 50, message = "size must be at most 50") int size) {
        Optional<ReportTargetType> type = parse(ReportTargetType.class, targetType);
        Optional<ReportStatus> pendingStatus = parse(ReportStatus.class, status).filter(ReportStatus::isPending);
        Optional<ReportPriority> urgency = parse(ReportPriority.class, priority);
        if ((targetType != null && type.isEmpty()) || (status != null && pendingStatus.isEmpty())
                || (priority != null && urgency.isEmpty())) {
            return invalid("targetType must be USER, PARTY or MEDIA; status must be OPEN or IN_REVIEW; "
                    + "priority must be HIGH, NORMAL or LOW");
        }
        return ok(reviewService.queue(type.orElse(null), pendingStatus.orElse(null), urgency.orElse(null), page, size));
    }

    @GET
    @Path("/{targetType}/{targetId}")
    public Response detail(@PathParam("targetType") String targetType,
                           @PathParam("targetId") @Positive(message = "targetId must be positive") long targetId) {
        Optional<ReportTargetType> type = parse(ReportTargetType.class, targetType);
        if (type.isEmpty()) {
            return invalid("targetType must be USER, PARTY or MEDIA");
        }
        return reviewService.detail(type.get(), targetId)
                .map(AdminReportResource::ok)
                .orElseGet(() -> Response.status(Response.Status.NOT_FOUND).build());
    }

    @POST
    @Path("/{targetType}/{targetId}/review")
    @Transactional
    public Response startReview(@PathParam("targetType") String targetType,
                                @PathParam("targetId") @Positive(message = "targetId must be positive") long targetId) {
        Optional<ReportTargetType> type = parse(ReportTargetType.class, targetType);
        if (type.isEmpty()) {
            return invalid("targetType must be USER, PARTY or MEDIA");
        }
        LocalDateTime now = LocalDateTime.now();
        int inReview = reviewService.startReview(type.get(), targetId, admin.subject(), admin.username(), now);
        if (inReview == 0) {
            return nothingPending();
        }
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.START_REPORT_REVIEW, at.htl.moderation.AuditTarget.of(type.get()), targetId,
                reviewService.snapshot(type.get(), targetId), null, null, null, Map.of("reports", inReview)), now);
        return ok(Map.of("inReview", inReview));
    }

    @POST
    @Path("/{targetType}/{targetId}/priority")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response setPriority(@PathParam("targetType") String targetType,
                                @PathParam("targetId") @Positive(message = "targetId must be positive") long targetId,
                                @NotNull(message = "Priority is required") @Valid PriorityRequest request) {
        Optional<ReportTargetType> type = parse(ReportTargetType.class, targetType);
        if (type.isEmpty()) {
            return invalid("targetType must be USER, PARTY or MEDIA");
        }
        ReportPriority priority = request.priority() == PriorityChoice.AUTOMATIC ? null
                : ReportPriority.valueOf(request.priority().name());
        Optional<ReportReviewService.PriorityChange> change = reviewService.setPriority(type.get(), targetId, priority);
        if (change.isEmpty()) {
            return nothingPending();
        }
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.SET_REPORT_PRIORITY, at.htl.moderation.AuditTarget.of(type.get()), targetId,
                reviewService.snapshot(type.get(), targetId), null, null, null,
                Map.of("previousPriority", change.get().previous().name(), "priority", change.get().priority().name(),
                        "manual", change.get().manual())), LocalDateTime.now());
        return ok(change.get());
    }

    @POST
    @Path("/{targetType}/{targetId}/resolve")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response resolve(@PathParam("targetType") String targetType,
                            @PathParam("targetId") @Positive(message = "targetId must be positive") long targetId,
                            @NotNull(message = "Resolution is required") @Valid ResolveRequest request) {
        Optional<ReportTargetType> type = parse(ReportTargetType.class, targetType);
        if (type.isEmpty()) {
            return invalid("targetType must be USER, PARTY or MEDIA");
        }
        String note = request.note() == null || request.note().isBlank() ? null : request.note().strip();
        LocalDateTime now = LocalDateTime.now();
        int resolved = reviewService.resolve(type.get(), targetId, ReportStatus.valueOf(request.outcome().name()), note,
                admin.subject(), admin.username(), now);
        if (resolved == 0) {
            return nothingPending();
        }
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.RESOLVE_REPORTS, at.htl.moderation.AuditTarget.of(type.get()), targetId,
                reviewService.snapshot(type.get(), targetId), null, null, note,
                Map.of("reports", resolved, "outcome", request.outcome().name())), now);
        return ok(Map.of("resolved", resolved));
    }

    private static <E extends Enum<E>> Optional<E> parse(Class<E> type, String value) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        return Arrays.stream(type.getEnumConstants()).filter(e -> e.name().equalsIgnoreCase(value.trim())).findFirst();
    }

    private static Response invalid(String message) {
        return Response.status(Response.Status.BAD_REQUEST).entity(at.htl.validation.ApiError.of("invalid_input", message)).build();
    }

    private static Response nothingPending() {
        return Response.status(Response.Status.CONFLICT)
                .entity(at.htl.validation.ApiError.of("nothing_pending", "This target has no open reports")).build();
    }

    private static Response ok(Object entity) {
        CacheControl noStore = new CacheControl();
        noStore.setNoStore(true);
        noStore.setPrivate(true);
        return Response.ok(entity).cacheControl(noStore).build();
    }
}
