package at.htl.support;

import at.htl.admin.AdminIdentity;
import at.htl.auth.CurrentUserResolver;
import at.htl.moderation.AdminAction;
import at.htl.moderation.AdminAuditLog;
import at.htl.moderation.AuditTarget;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.Map;
import java.util.Optional;

/** The admins' ticket queue. Admin-only, like every {@code /api/admin} resource; every write is audited. */
@Path("/api/admin/tickets")
@RolesAllowed(CurrentUserResolver.ADMIN_ROLE)
@Produces(MediaType.APPLICATION_JSON)
public class AdminSupportResource {

    @Inject SupportService support;
    @Inject AdminIdentity admin;
    @Inject AdminAuditLog audit;

    @GET
    public Response queue(@QueryParam("status") String status,
                          @QueryParam("category") String category,
                          @QueryParam("page") @DefaultValue("0") @Min(value = 0, message = "page must not be negative")
                          @Max(value = at.htl.admin.AdminResource.MAX_PAGE, message = "page is too large") int page,
                          @QueryParam("size") @DefaultValue("20") @Min(value = 1, message = "size must be at least 1")
                          @Max(value = 50, message = "size must be at most 50") int size) {
        Optional<TicketStatus> parsedStatus = parse(TicketStatus.class, status);
        Optional<SupportCategory> parsedCategory = parse(SupportCategory.class, category);
        if ((status != null && !status.isBlank() && parsedStatus.isEmpty())
                || (category != null && !category.isBlank() && parsedCategory.isEmpty())) {
            throw SupportService.fail(Response.Status.BAD_REQUEST, "invalid_input",
                    "status must be OPEN, IN_PROGRESS, ANSWERED or CLOSED; "
                            + "category must be QUESTION, PROBLEM, ACCOUNT, OTHER or APPEAL");
        }
        return SupportResource.ok(support.queue(parsedStatus.orElse(null), parsedCategory.orElse(null), page, size));
    }

    /**
     * Open tickets for the admin area's alert. {@code since} is the {@code checkedAt} of the previous answer;
     * without it nothing counts as new.
     */
    @GET
    @Path("/attention")
    public Response attention(@QueryParam("since") String since) {
        LocalDateTime parsed = null;
        if (since != null && !since.isBlank()) {
            try {
                parsed = LocalDateTime.parse(since.trim());
            } catch (DateTimeParseException e) {
                throw SupportService.fail(Response.Status.BAD_REQUEST, "invalid_input",
                        "since must be a date and time like 2026-12-15T10:30:00");
            }
        }
        return SupportResource.ok(support.attention(parsed, LocalDateTime.now()));
    }

    @GET
    @Path("/{id}")
    @Transactional
    public Response ticket(@PathParam("id") @Positive(message = "id must be positive") long id) {
        return SupportResource.ok(support.adminView(support.find(id, false), LocalDateTime.now()));
    }

    @POST
    @Path("/{id}/messages")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response reply(@PathParam("id") @Positive(message = "id must be positive") long id,
                          @NotNull(message = "Reply is required") @Valid SupportRequests.NewMessage request) {
        LocalDateTime now = LocalDateTime.now();
        SupportTicket ticket = support.find(id, true);
        TicketStatus before = ticket.getStatus();
        support.teamReplies(ticket, admin.subject(), admin.username(), request.message(), now);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.REPLY_TICKET, AuditTarget.TICKET, id,
                SupportService.snapshot(ticket), null, null, null,
                Map.of("previousStatus", before.name(), "status", ticket.getStatus().name())), now);
        return SupportResource.ok(support.adminView(ticket, now));
    }

    @POST
    @Path("/{id}/status")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response changeStatus(@PathParam("id") @Positive(message = "id must be positive") long id,
                                 @NotNull(message = "Status is required") @Valid SupportRequests.StatusChange request) {
        LocalDateTime now = LocalDateTime.now();
        SupportTicket ticket = support.find(id, true);
        TicketStatus before = ticket.getStatus();
        support.adminChangesStatus(ticket, TicketStatus.valueOf(request.status().name()), now);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.CHANGE_TICKET_STATUS, AuditTarget.TICKET, id,
                SupportService.snapshot(ticket), null, null, null,
                Map.of("previousStatus", before.name(), "status", ticket.getStatus().name())), now);
        return SupportResource.ok(support.adminView(ticket, now));
    }

    private static <E extends Enum<E>> Optional<E> parse(Class<E> type, String value) {
        if (value == null || value.isBlank()) return Optional.empty();
        return Arrays.stream(type.getEnumConstants()).filter(e -> e.name().equalsIgnoreCase(value.trim())).findFirst();
    }
}
