package at.htl.notification;

import at.htl.i18n.ServerMessages;
import at.htl.notificationsettings.UserNotificationSettings;
import io.quarkus.qute.Template;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.util.Map;
import java.util.UUID;

/** The opaque link authorizes only disabling this subscription. Mail scanners may prefetch GET. */
@Path(RecommendationUnsubscribeResource.PATH + "/{token}")
@ApplicationScoped
public class RecommendationUnsubscribeResource {
    static final String PATH = "/api/recommendations/unsubscribe";

    @Inject EntityManager em;
    @Inject ServerMessages messages;
    @Inject Template recommendationUnsubscribe;

    @GET
    @Transactional
    public Response confirm(@PathParam("token") UUID token) {
        return page(token, false);
    }

    @POST
    @Transactional
    @Consumes({MediaType.APPLICATION_FORM_URLENCODED, MediaType.MULTIPART_FORM_DATA})
    public Response unsubscribe(@PathParam("token") UUID token, @FormParam("List-Unsubscribe") String action) {
        if (!"One-Click".equals(action)) return Response.status(400).build();
        return page(token, true);
    }

    private Response page(UUID token, boolean unsubscribe) {
        var query = em.createQuery("""
                SELECT s FROM UserNotificationSettings s WHERE s.recommendationToken = :token
                """, UserNotificationSettings.class).setParameter("token", token);
        if (unsubscribe) query.setLockMode(LockModeType.PESSIMISTIC_WRITE);
        var settings = query.getResultStream().findFirst().orElse(null);
        var t = messages.forUser(settings == null ? null : settings.getUser(), Map.of());
        if (unsubscribe && settings != null) settings.setRecommendedParties(false);
        String html = recommendationUnsubscribe.data("t", t, "expired", settings == null,
                "unsubscribed", unsubscribe).render();
        return Response.status(settings == null ? 410 : 200).entity(html).type(MediaType.TEXT_HTML)
                .header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .header("Content-Security-Policy", "default-src 'none'; form-action 'self'; frame-ancestors 'none'")
                .build();
    }
}
