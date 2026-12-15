package at.htl.moderation;

import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

import java.util.LinkedHashMap;
import java.util.Map;

/** Thrown for every party-user request of a suspended account; answered with the suspension details. */
public class AccountSuspendedException extends RuntimeException {

    private final transient UserSuspension suspension;

    public AccountSuspendedException(UserSuspension suspension) {
        super("Account suspended");
        this.suspension = suspension;
    }

    /**
     * What the suspended user may see: duration, end, reason and the admin's message to them. Never the internal
     * note or which admin acted.
     */
    public static Map<String, Object> details(UserSuspension s) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", "ACCOUNT_SUSPENDED");
        body.put("permanent", s.getLength().isPermanent());
        body.put("duration", s.getLength().duration().name());
        body.put("customAmount", s.getLength().amount());
        body.put("customUnit", s.getLength().unit());
        body.put("durationLabel", s.getLength().label());
        body.put("startsAt", s.getStartsAt());
        body.put("endsAt", s.getEndsAt());
        body.put("category", s.getCategory().name());
        body.put("categoryLabel", s.getCategory().label());
        body.put("message", s.getUserMessage() == null ? null : org.owasp.encoder.Encode.forHtml(s.getUserMessage()));
        return body;
    }

    public static class Mapper {
        @ServerExceptionMapper
        public Response toResponse(AccountSuspendedException exception) {
            return Response.status(Response.Status.FORBIDDEN).type(MediaType.APPLICATION_JSON_TYPE)
                    .header("Cache-Control", "no-store")
                    .entity(details(exception.suspension)).build();
        }
    }
}
