package at.htl.admin;

import at.htl.auth.CurrentUserResolver;
import at.htl.dashboard.DashboardRange;
import at.htl.validation.TextInput;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;

/**
 * Read-only admin API. The class-level role check covers every method, so a new endpoint cannot forget it.
 * Anonymous callers get 401, authenticated callers without the {@code admin} realm role 403.
 */
@Path("/api/admin")
@RolesAllowed(CurrentUserResolver.ADMIN_ROLE)
@Produces(MediaType.APPLICATION_JSON)
public class AdminResource {

    static final int MAX_LIMIT = 50;
    /** Far beyond any real list, but page * size still fits into an int. */
    public static final int MAX_PAGE = 10_000_000;

    @Inject
    AdminService adminService;

    @GET
    @Path("/stats/overview")
    public Response overview(@QueryParam("range") String range) {
        return withRange(range, r -> adminService.overview(r, LocalDateTime.now()));
    }

    /** The overview tab: totals, series and rankings of the same moment. */
    @GET
    @Path("/stats/dashboard")
    public Response dashboard(@QueryParam("range") String range,
                              @QueryParam("limit") @DefaultValue("10")
                              @Min(value = 1, message = "limit must be at least 1")
                              @Max(value = MAX_LIMIT, message = "limit must be at most 50") int limit) {
        return withRange(range, r -> adminService.dashboard(r, LocalDateTime.now(), limit));
    }

    @GET
    @Path("/rankings/hosts")
    public Response topHosts(@QueryParam("range") String range,
                             @QueryParam("limit") @DefaultValue("10")
                             @Min(value = 1, message = "limit must be at least 1")
                             @Max(value = MAX_LIMIT, message = "limit must be at most 50") int limit) {
        return withRange(range, r -> new AdminDto.Ranking<>(r.key(), limit,
                adminService.topHosts(r, LocalDateTime.now(), limit)));
    }

    @GET
    @Path("/rankings/parties")
    public Response topParties(@QueryParam("range") String range,
                               @QueryParam("limit") @DefaultValue("10")
                               @Min(value = 1, message = "limit must be at least 1")
                               @Max(value = MAX_LIMIT, message = "limit must be at most 50") int limit) {
        return withRange(range, r -> new AdminDto.Ranking<>(r.key(), limit,
                adminService.topParties(r, LocalDateTime.now(), limit)));
    }

    @GET
    @Path("/rankings/followed")
    public Response mostFollowed(@QueryParam("limit") @DefaultValue("10")
                                 @Min(value = 1, message = "limit must be at least 1")
                                 @Max(value = MAX_LIMIT, message = "limit must be at most 50") int limit) {
        return ok(new AdminDto.Ranking<>(null, limit, adminService.mostFollowed(limit)));
    }

    @GET
    @Path("/users")
    public Response searchUsers(@QueryParam("q") @DefaultValue("")
                                @Size(max = 100, message = "q must be at most 100 characters") @TextInput String query,
                                @QueryParam("page") @DefaultValue("0")
                                @Min(value = 0, message = "page must not be negative")
                             @Max(value = MAX_PAGE, message = "page is too large") int page,
                                @QueryParam("size") @DefaultValue("20")
                                @Min(value = 1, message = "size must be at least 1")
                                @Max(value = MAX_LIMIT, message = "size must be at most 50") int size) {
        return ok(adminService.searchUsers(query, page, size));
    }

    @GET
    @Path("/users/{id}")
    public Response user(@PathParam("id") @Positive(message = "id must be positive") long id) {
        return found(adminService.user(id));
    }

    @GET
    @Path("/parties")
    public Response searchParties(@QueryParam("q") @DefaultValue("")
                                  @Size(max = 100, message = "q must be at most 100 characters") @TextInput String query,
                                  @QueryParam("page") @DefaultValue("0")
                                  @Min(value = 0, message = "page must not be negative")
                             @Max(value = MAX_PAGE, message = "page is too large") int page,
                                  @QueryParam("size") @DefaultValue("20")
                                  @Min(value = 1, message = "size must be at least 1")
                                  @Max(value = MAX_LIMIT, message = "size must be at most 50") int size) {
        return ok(adminService.searchParties(query, page, size));
    }

    @GET
    @Path("/parties/{id}")
    public Response party(@PathParam("id") @Positive(message = "id must be positive") long id) {
        return found(adminService.party(id));
    }

    private Response withRange(String range, java.util.function.Function<DashboardRange, Object> body) {
        Optional<DashboardRange> parsed = DashboardRange.parse(range);
        if (parsed.isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("range_invalid", "range must be one of 7d, 30d, 3m, 6m"))
                    .build();
        }
        return ok(body.apply(parsed.get()));
    }

    private static Response found(Optional<?> entity) {
        return entity.isPresent() ? ok(entity.get()) : Response.status(Response.Status.NOT_FOUND).build();
    }

    /** Admin data is personal data about many users: never cache it. */
    private static Response ok(Object entity) {
        CacheControl noStore = new CacheControl();
        noStore.setNoStore(true);
        noStore.setPrivate(true);
        return Response.ok(entity).cacheControl(noStore).build();
    }
}
