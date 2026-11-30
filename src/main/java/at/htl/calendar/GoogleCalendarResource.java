package at.htl.calendar;

import at.htl.auth.CurrentUserResolver;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.NewCookie;
import jakarta.ws.rs.core.Response;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;

@Path("/api/integrations/google-calendar")
@Produces(MediaType.APPLICATION_JSON)
public class GoogleCalendarResource {
    private static final String COOKIE_PATH = "/api/integrations/google-calendar";
    private static final String VERIFIER_COOKIE = "partyhub_calendar_verifier";
    private static final String RESULT_COOKIE = "partyhub_calendar_result";
    private static final URI SETTINGS_RETURN = URI.create("/settings/index.html#google-calendar-return");

    @Inject CurrentUserResolver users;
    @Inject GoogleCalendarConfig config;
    @Inject GoogleCalendarProvider provider;
    @Inject GoogleCalendarService calendar;

    @GET
    @Authenticated
    public Response status() {
        long actor = users.requireCurrentUserId();
        boolean enabled = config.enabled();
        return privateResponse(Response.ok(Map.of("enabled", enabled, "connected", enabled && calendar.connected(actor)))).build();
    }

    @POST
    @Path("/connect")
    @Authenticated
    public Response connect() {
        if (!config.enabled()) return Response.status(Response.Status.NOT_FOUND).build();
        long actor = users.requireCurrentUserId();
        String verifier = CalendarSecrets.randomValue();
        String url = calendar.begin(actor, verifier);
        if (url == null) return Response.status(Response.Status.CONFLICT).build();
        return privateResponse(Response.ok(Map.of("authorizationUrl", url)))
                .cookie(cookie(VERIFIER_COOKIE, verifier, GoogleCalendarService.STATE_SECONDS),
                        cookie(RESULT_COOKIE, "", 0))
                .build();
    }

    @GET
    @Path("/callback")
    public Response callback(@QueryParam("state") String state, @QueryParam("code") String code,
                             @QueryParam("error") String error, @CookieParam(VERIFIER_COOKIE) String verifier) {
        if (!config.enabled()) return Response.status(Response.Status.NOT_FOUND).build();
        // Navigation from Google has no PartyHub bearer header. Relay the result in a
        // short-lived HttpOnly cookie and complete from the authenticated settings page.
        Response.ResponseBuilder response = privateResponse(Response.seeOther(SETTINGS_RETURN));
        byte[] codeBytes = code == null || error != null ? new byte[0] : code.getBytes(StandardCharsets.UTF_8);
        if (validRandom(state) && validRandom(verifier) && codeBytes.length <= 2048) {
            String encodedCode = Base64.getUrlEncoder().withoutPadding().encodeToString(codeBytes);
            response.cookie(cookie(RESULT_COOKIE, state + "." + encodedCode, 120));
        } else {
            response.cookie(cookie(RESULT_COOKIE, "", 0));
        }
        return response.build();
    }

    @POST
    @Path("/complete")
    @Authenticated
    public Response complete(@CookieParam(VERIFIER_COOKIE) String verifier, @CookieParam(RESULT_COOKIE) String result) {
        if (!config.enabled()) return Response.status(Response.Status.NOT_FOUND).build();
        long actor = users.requireCurrentUserId();
        boolean success = false;
        if (validRandom(verifier) && result != null && result.matches("[a-zA-Z0-9_-]{43}\\.[a-zA-Z0-9_-]{0,2731}")) {
            String state = result.substring(0, 43);
            String code = decodeCode(result.substring(44));
            success = calendar.complete(actor, state, verifier, code);
        }
        return clearCookies(privateResponse(success ? Response.noContent() :
                Response.status(Response.Status.BAD_REQUEST).entity(Map.of("error", "calendar_connection_failed")))).build();
    }

    @DELETE
    @Authenticated
    public Response disconnect() {
        long actor = users.requireCurrentUserId();
        calendar.disconnect(actor);
        return config.enabled() ? clearCookies(privateResponse(Response.noContent())).build() : Response.noContent().build();
    }

    private static boolean validRandom(String value) {
        return value != null && value.matches("[a-zA-Z0-9_-]{43}");
    }

    private static String decodeCode(String value) {
        try {
            return new String(Base64.getUrlDecoder().decode(value), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private static Response.ResponseBuilder privateResponse(Response.ResponseBuilder response) {
        return response.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
    }

    private Response.ResponseBuilder clearCookies(Response.ResponseBuilder response) {
        return response.cookie(cookie(VERIFIER_COOKIE, "", 0), cookie(RESULT_COOKIE, "", 0));
    }

    private NewCookie cookie(String name, String value, int lifetime) {
        return new NewCookie.Builder(name).value(value).path(COOKIE_PATH).httpOnly(true)
                .secure("https".equals(provider.redirectUri().getScheme())).sameSite(NewCookie.SameSite.LAX)
                .maxAge(lifetime).build();
    }
}
