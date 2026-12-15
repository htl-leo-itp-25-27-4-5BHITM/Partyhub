package at.htl.support;

import at.htl.auth.CurrentUserResolver;
import at.htl.moderation.SuspensionRepository;
import at.htl.user.User;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.CacheControl;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Users' support tickets and the appeal of a suspension. Users only reach their own tickets; suspended users only
 * their appeals. Admin accounts are refused by the resolver: they have no PartyHub user.
 */
@Path("/api/support")
@Produces(MediaType.APPLICATION_JSON)
@Authenticated
public class SupportResource {

    @Inject CurrentUserResolver currentUserResolver;
    @Inject SupportService support;
    @Inject SuspensionRepository suspensions;

    @GET
    @Path("/tickets")
    public Response tickets() {
        return ok(support.list(currentUserResolver.requireCurrentUser().getId()));
    }

    @POST
    @Path("/tickets")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response open(@NotNull(message = "Ticket is required") @Valid SupportRequests.NewTicket request) {
        User user = currentUserResolver.requireCurrentUser();
        LocalDateTime now = LocalDateTime.now();
        SupportTicket ticket = support.open(user, request.category(), request.subject(), request.message(), now);
        return Response.status(Response.Status.CREATED).entity(support.userView(ticket)).cacheControl(noStore()).build();
    }

    @GET
    @Path("/tickets/{id}")
    @Transactional
    public Response ticket(@PathParam("id") @Positive(message = "id must be positive") long id) {
        User user = currentUserResolver.requireCurrentUserEvenIfSuspended();
        return ok(support.userView(support.owned(user, id, false, LocalDateTime.now())));
    }

    @POST
    @Path("/tickets/{id}/messages")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response write(@PathParam("id") @Positive(message = "id must be positive") long id,
                          @NotNull(message = "Message is required") @Valid SupportRequests.NewMessage request) {
        User user = currentUserResolver.requireCurrentUserEvenIfSuspended();
        LocalDateTime now = LocalDateTime.now();
        SupportTicket ticket = support.owned(user, id, true, now);
        support.userWrites(ticket, request.message(), now);
        return ok(support.userView(ticket));
    }

    @POST
    @Path("/tickets/{id}/close")
    @Transactional
    public Response close(@PathParam("id") @Positive(message = "id must be positive") long id) {
        User user = currentUserResolver.requireCurrentUserEvenIfSuspended();
        LocalDateTime now = LocalDateTime.now();
        SupportTicket ticket = support.owned(user, id, true, now);
        support.userCloses(ticket, now);
        return ok(support.userView(ticket));
    }

    /** For the suspension page: whether the user is suspended and the appeal of that suspension, if any. */
    @GET
    @Path("/appeal")
    @Transactional
    public Response appeal() {
        User user = currentUserResolver.requireCurrentUserEvenIfSuspended();
        Map<String, Object> body = new LinkedHashMap<>();
        var suspension = suspensions.active(user.getId(), LocalDateTime.now());
        body.put("suspended", suspension.isPresent());
        body.put("appeal", suspension.flatMap(s -> support.appealOf(s.getId())).map(support::userView).orElse(null));
        return ok(body);
    }

    @POST
    @Path("/appeal")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public Response sendAppeal(@NotNull(message = "Appeal is required") @Valid SupportRequests.NewMessage request) {
        User user = currentUserResolver.requireCurrentUserEvenIfSuspended();
        SupportTicket ticket = support.appeal(user, request.message(), LocalDateTime.now());
        return Response.status(Response.Status.CREATED).entity(support.userView(ticket)).cacheControl(noStore()).build();
    }

    static CacheControl noStore() {
        CacheControl noStore = new CacheControl();
        noStore.setNoStore(true);
        noStore.setPrivate(true);
        return noStore;
    }

    static Response ok(Object entity) {
        return Response.ok(entity).cacheControl(noStore()).build();
    }
}
