package at.htl.user;

import at.htl.auth.CurrentUserResolver;
import at.htl.party.Party;
import at.htl.security.ReauthPolicy;
import io.quarkus.security.Authenticated;
import jakarta.inject.Inject;
import jakarta.persistence.*;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.*;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.time.*;
import java.util.*;

@Path("/api/users")
@Authenticated
@Produces(MediaType.APPLICATION_JSON)
public class AccountDeletionResource {
    @Inject EntityManager em;
    @Inject at.htl.location.LocationRepository locations;
    @Inject at.htl.security.KeycloakAccountService keycloak;
    @Inject CurrentUserResolver current;
    @Inject ReauthPolicy reauth;
    @ConfigProperty(name = "partyhub.keycloak.issuer") String issuer;

    public record Hosted(long id, String title, LocalDateTime start) {}
    public record Preview(String handle, List<Hosted> blockers, boolean google) {}

    @GET @Path("/me/deletion")
    @Transactional
    public Response preview() {
        User user = current.requireCurrentUser();
        var parties = blockers(user, false);
        boolean google;
        try {
            google = parties.isEmpty() && current.registeredWithGoogle();
        } catch (at.htl.security.KeycloakAccountService.KeycloakUnavailableException unavailable) {
            return Response.status(503).build();
        }
        return Response.ok(new Preview(user.getDistinctName(), parties, google))
                .header("Cache-Control", "no-store").build();
    }

    private List<Hosted> blockers(User user, boolean lock) {
        var query = em.createQuery("from Party p where p.host_user = :user order by p.time_start, p.id", Party.class)
                .setParameter("user", user);
        if (lock) query.setLockMode(LockModeType.PESSIMISTIC_WRITE);
        return query.getResultList().stream().filter(p -> !p.isPast())
                .map(p -> new Hosted(p.getId(), p.getTitle(), p.getTime_start())).toList();
    }

    @DELETE @Path("/me")
    @Transactional
    public Response delete(@HeaderParam("X-Confirm-Deletion") String confirmation) {
        if (!"permanent".equals(confirmation)) return Response.status(400).build();
        if (!reauth.recentlyAuthenticated()) return Response.status(403).entity(Map.of("code", "REAUTH_REQUIRED")).build();
        User user = current.requireCurrentUser();
        String subject = user.getKeycloakId();
        if (subject == null || !subject.equals(current.authenticatedSubject()) || !subject.matches("[a-zA-Z0-9_-]+")) return Response.status(403).build();
        try {
            keycloak.requireDeletionAccess(subject);
        } catch (at.htl.security.KeycloakAccountService.KeycloakUnavailableException unavailable) {
            return Response.status(503).entity(Map.of("code", "IDENTITY_UNAVAILABLE")).build();
        }
        em.lock(user, LockModeType.PESSIMISTIC_WRITE);
        var active = blockers(user, true);
        if (!active.isEmpty()) return Response.status(409).entity(new Preview(user.getDistinctName(), active, false)).build();

        long id = user.getId();
        List<Long> locationIds = em.createQuery(
                "select distinct p.location.id from Party p where p.host_user.id = :id", Long.class)
                .setParameter("id", id).getResultList();
        AccountDeletion job = new AccountDeletion();
        job.digest = AccountDeletion.digest(subject);
        job.subject = subject;
        job.issuer = issuer;
        job.files = files(id);
        job.nextAttempt = Instant.now();
        // The owning side of party_user is Party. Remove joined memberships before deleting the user.
        for (Party party : user.getParty()) {
            party.getUsers().remove(user);
        }
        em.persist(job);
        em.flush();
        em.clear();
        // Clear dependent rows explicitly so the H2 schema and production cascades agree.
        for (String statement : CLEANUP) {
            em.createQuery(statement).setParameter("id", id).executeUpdate();
        }
        locations.removeUnused(locationIds);
        return Response.accepted(Map.of("status", "pending")).build();
    }

    private String files(long id) {
        List<String> names = new ArrayList<>();
        em.createQuery("select m.file from Media m where m.user.id = :id or m.party.id in " +
                        "(select p.id from Party p where p.host_user.id = :id)", String.class)
                .setParameter("id", id).getResultList().stream()
                .filter(f -> f != null && f.matches("party[0-9]+/[a-zA-Z0-9_.-]+[.][a-zA-Z]+")).forEach(names::add);
        em.createQuery("select p.picture_name from ProfilePicture p where p.user.id = :id", String.class)
                .setParameter("id", id).getResultList().stream()
                .filter(f -> f != null && f.matches("profile_" + id + "_[a-zA-Z0-9-]+[.][a-zA-Z]+")).forEach(names::add);
        return String.join("\n", names);
    }

    private static final String HOSTED = " (select p.id from Party p where p.host_user.id = :id)";
    private static final List<String> CLEANUP = List.of(
            "delete from Notification where sender.id = :id or recipient.id = :id or party.id in" + HOSTED,
            "delete from Invitation where sender.id = :id or recipient.id = :id or party.id in" + HOSTED,
            "delete from BringAlongPledge where user.id = :id or item.id in (select i.id from BringAlongItem i where i.party.id in" + HOSTED + ")",
            "delete from BringAlongItem where party.id in" + HOSTED,
            "delete from Favorite where user.id = :id or party.id in" + HOSTED,
            "delete from AttendanceEvent where user.id = :id or party.id in" + HOSTED,
            "delete from Media where user.id = :id or party.id in" + HOSTED,
            "delete from PartyCoverPhoto where partyId in" + HOSTED,
            "delete from Party where host_user.id = :id",
            "delete from Follow where user1_id = :id or user2_id = :id",
            "delete from FollowEvent where follower.id = :id or followed.id = :id",
            "delete from UserBlock where blockerId = :id or blockedId = :id",
            "delete from ContentReport where reporter.id = :id",
            "delete from SupportMessage where ticket.id in (select t.id from SupportTicket t where t.user.id = :id)",
            "delete from SupportTicket where user.id = :id",
            "delete from UserSuspension where user.id = :id",
            "delete from QrLogin where userId = :id",
            "delete from EmailChangeAttempt where userId = :id",
            "delete from EmailChangeRequest where user.id = :id",
            "delete from CalendarSubscription where userId = :id",
            "delete from UserSettings where userId = :id",
            "delete from UserNotificationSettings where id = :id",
            "delete from UserLocation where user.id = :id",
            "delete from ProfilePicture where user.id = :id",
            "delete from User where id = :id");
}
