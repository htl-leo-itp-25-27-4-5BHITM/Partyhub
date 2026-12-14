package at.htl.admin;

import at.htl.auth.CurrentUserResolver;
import at.htl.security.KeycloakAccountService;
import at.htl.security.KeycloakAccountService.AccountSession;
import at.htl.security.KeycloakAccountService.Authenticator;
import at.htl.security.KeycloakAccountService.KeycloakUnavailableException;
import at.htl.security.ReauthPolicy;
import at.htl.validation.ApiError;
import jakarta.annotation.security.RolesAllowed;
import jakarta.inject.Inject;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Sessions and authenticator devices of the signed-in admin's own Keycloak account. The account always comes from the
 * token, and an ID is only used after it was found in that account's own list.
 */
@Path("/api/admin/account")
@RolesAllowed(CurrentUserResolver.ADMIN_ROLE)
@Produces(MediaType.APPLICATION_JSON)
public class AdminAccountResource {

    public record AccountSecurity(String username, List<AccountSession> sessions, List<Authenticator> authenticators) {}

    /** Serialises "is it the last one?" and the removal. */
    private static final Object REMOVAL = new Object();

    @Inject AdminIdentity admin;
    @Inject KeycloakAccountService keycloak;
    @Inject ReauthPolicy reauthPolicy;

    @GET
    @Path("/security")
    public Response security() {
        return withKeycloak(() -> Response.ok(new AccountSecurity(admin.username(), keycloak.sessions(admin.accessToken()),
                keycloak.authenticators(admin.subject()))).build());
    }

    /** Signs out every other session; the current one stays. */
    @DELETE
    @Path("/sessions")
    public Response endOtherSessions() {
        return withKeycloak(() -> {
            List<AccountSession> others = keycloak.sessions(admin.accessToken()).stream().filter(s -> !s.current()).toList();
            others.forEach(s -> keycloak.endSession(s.id()));
            return Response.ok(Map.of("ended", others.size())).build();
        });
    }

    @DELETE
    @Path("/sessions/{id}")
    public Response endSession(@PathParam("id") String id) {
        return withKeycloak(() -> {
            AccountSession session = keycloak.sessions(admin.accessToken()).stream()
                    .filter(s -> s.id().equals(id)).findFirst().orElse(null);
            if (session == null) {
                return error(Response.Status.NOT_FOUND, "not_found", "Session not found");
            }
            if (session.current()) {
                return error(Response.Status.CONFLICT, "current_session", "Use log out to end the current session");
            }
            keycloak.endSession(id);
            return Response.ok(Map.of("ended", 1)).build();
        });
    }

    @DELETE
    @Path("/authenticators/{id}")
    public Response removeAuthenticator(@PathParam("id") String id) {
        if (!reauthPolicy.recentlyAuthenticated()) {
            return error(Response.Status.CONFLICT, "reauth_required", "Please sign in again first");
        }
        synchronized (REMOVAL) {
            return withKeycloak(() -> {
                List<Authenticator> registered = keycloak.authenticators(admin.subject());
                if (registered.stream().noneMatch(a -> a.id().equals(id))) {
                    return error(Response.Status.NOT_FOUND, "not_found", "Device not found");
                }
                if (registered.size() == 1) {
                    return error(Response.Status.CONFLICT, "last_authenticator", "The last device cannot be removed");
                }
                keycloak.removeCredential(admin.subject(), id);
                return Response.ok(Map.of("remaining", registered.size() - 1)).build();
            });
        }
    }

    private static Response withKeycloak(Supplier<Response> action) {
        Response response;
        try {
            response = action.get();
        } catch (KeycloakUnavailableException e) {
            response = error(Response.Status.SERVICE_UNAVAILABLE, "keycloak_unavailable", "The login service is not available");
        }
        return Response.fromResponse(response).header("Cache-Control", "private, no-store").build();
    }

    private static Response error(Response.Status status, String code, String message) {
        return Response.status(status).entity(ApiError.of(code, message)).build();
    }
}
