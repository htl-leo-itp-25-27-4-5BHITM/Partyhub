package at.htl.moderation;

import at.htl.auth.CurrentUserResolver;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The one endpoint a suspended user may still call: their own suspension, for the suspension page. */
@Path("/api/account/suspension")
@Produces(MediaType.APPLICATION_JSON)
public class AccountSuspensionResource {

    @Inject CurrentUserResolver currentUserResolver;
    @Inject SuspensionRepository suspensions;
    @Inject EntityManager em;

    @GET
    @Authenticated
    @Transactional
    public Response suspension() {
        long userId = currentUserResolver.requireCurrentUserEvenIfSuspended().getId();
        LocalDateTime now = LocalDateTime.now();
        return suspensions.active(userId, now)
                .map(s -> {
                    Map<String, Object> body = new java.util.LinkedHashMap<>(AccountSuspendedException.details(s));
                    body.put("suspended", true);
                    // Lets the page check again at the end, independent of the device's clock and time zone.
                    body.put("remainingSeconds", s.getEndsAt() == null ? null
                            : Math.max(1, java.time.Duration.between(now, s.getEndsAt()).toSeconds() + 1));
                    body.put("canceledParties", canceledParties(userId, s));
                    return Response.ok(body).header("Cache-Control", "no-store").build();
                })
                .orElseGet(() -> Response.ok(Map.of("suspended", false)).header("Cache-Control", "no-store").build());
    }

    /** Titles and start times of the user's parties canceled because of this suspension. */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> canceledParties(long userId, UserSuspension suspension) {
        List<Map<String, Object>> result = new ArrayList<>();
        em.createQuery("SELECT a FROM AdminAction a WHERE a.targetType = at.htl.report.ReportTargetType.USER "
                        + "AND a.targetId = :userId AND a.action IN :actions AND a.createdAt >= :since "
                        + "ORDER BY a.createdAt, a.id", AdminAction.class)
                .setParameter("userId", userId)
                .setParameter("actions", List.of(AdminAction.Type.SUSPEND_USER, AdminAction.Type.CHANGE_SUSPENSION))
                .setParameter("since", suspension.getStartsAt())
                .getResultList()
                .forEach(action -> {
                    Object parties = action.getAffected() == null ? null : action.getAffected().get("canceledParties");
                    if (parties instanceof List<?> list) {
                        list.forEach(item -> {
                            if (item instanceof Map<?, ?> party) {
                                result.add(Map.of("title", org.owasp.encoder.Encode.forHtml(String.valueOf(party.get("title"))),
                                        "startsAt", String.valueOf(party.get("startsAt"))));
                            }
                        });
                    }
                });
        return result;
    }
}
