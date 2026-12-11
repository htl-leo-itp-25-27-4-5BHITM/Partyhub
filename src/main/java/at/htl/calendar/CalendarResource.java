package at.htl.calendar;

import at.htl.auth.CurrentUserResolver;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.util.Map;

@Path("/api/calendar")
@Produces(MediaType.APPLICATION_JSON)
public class CalendarResource {
    @Inject CurrentUserResolver users;
    @Inject CalendarSubscriptions subscriptions;

    @GET
    @Path("/subscription")
    @Authenticated
    public Response status() {
        return privateResponse(Response.ok(Map.of("active", subscriptions.active(users.requireCurrentUserId()))));
    }

    @POST
    @Path("/subscription")
    @Authenticated
    public Response replace() {
        return privateResponse(Response.ok(Map.of("url", subscriptions.replace(users.requireCurrentUserId()))));
    }

    @DELETE
    @Path("/subscription")
    @Authenticated
    public Response revoke() {
        subscriptions.revoke(users.requireCurrentUserId());
        return privateResponse(Response.noContent());
    }

    @GET
    @Path("/feed/{token}.ics")
    @Produces("text/calendar; charset=UTF-8")
    public Response feed(@PathParam("token") String token) {
        return privateResponse(subscriptions.feed(token).map(Response::ok)
                .orElseGet(() -> Response.status(Response.Status.NOT_FOUND)));
    }

    private static Response privateResponse(Response.ResponseBuilder response) {
        return response.header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .header("X-Robots-Tag", "noindex, nofollow")
                .header("X-Content-Type-Options", "nosniff")
                .build();
    }
}
