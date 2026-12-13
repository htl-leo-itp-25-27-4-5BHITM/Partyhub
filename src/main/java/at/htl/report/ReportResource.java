package at.htl.report;

import at.htl.auth.CurrentUserResolver;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Users report users, parties and photos to the admins. */
@Path("/api/reports")
@Produces(MediaType.APPLICATION_JSON)
public class ReportResource {

    public record CategoryOption(ReportCategory value, String label, boolean requiresText) {}

    @Inject
    CurrentUserResolver currentUserResolver;

    @Inject
    ReportService reportService;

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Authenticated
    @Transactional
    public Response report(@NotNull(message = "Report is required") @Valid ReportRequest request) {
        // Admins are refused here by the resolver: they are not party users and cannot report.
        var reporter = currentUserResolver.requireCurrentUser();
        return switch (reportService.report(reporter, request, LocalDateTime.now())) {
            case CREATED -> Response.status(Response.Status.CREATED).entity(Map.of("status", "REPORTED")).build();
            case ALREADY_REPORTED -> Response.ok(Map.of("status", "ALREADY_REPORTED")).build();
            case NOT_FOUND -> Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.of("not_found", "This content is not available")).build();
            case OWN_CONTENT -> Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.of("own_content", "You cannot report yourself or your own content"))
                    .build();
            case TOO_MANY -> Response.status(429)
                    .entity(at.htl.validation.ApiError.of("too_many_reports", "You have sent too many reports today"))
                    .build();
        };
    }

    /** The categories offered per target type, so clients never drift from the server's list. */
    @GET
    @Path("/categories")
    @Authenticated
    public Map<ReportTargetType, List<CategoryOption>> categories() {
        Map<ReportTargetType, List<CategoryOption>> result = new LinkedHashMap<>();
        Arrays.stream(ReportTargetType.values()).forEach(type -> result.put(type, ReportCategory.forTarget(type).stream()
                .map(c -> new CategoryOption(c, c.label(), c.requiresText()))
                .toList()));
        return result;
    }
}
