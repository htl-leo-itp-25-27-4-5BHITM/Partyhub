package at.htl.notification;

import at.htl.TestBase;
import at.htl.follow.FollowRepository;
import at.htl.invitation.Invitation;
import at.htl.location.Location;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** New notifications carry a translation key and parameters next to the English message (design D9). */
@QuarkusTest
public class NotificationMessageKeysTest extends TestBase {

    @Inject
    EntityManager em;

    @Inject
    FollowRepository followRepository;

    Long hostId;
    Long guestId;
    Long partyId;
    Long invitationId;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM UserNotificationSettings").executeUpdate();
            em.createQuery("DELETE FROM Notification").executeUpdate();
            em.createQuery("DELETE FROM Invitation").executeUpdate();
            User host = user("Hanna Host", "host_" + n);
            User guest = user(null, "guest_" + n);
            Location location = new Location();
            location.setLatitude(48.3);
            location.setLongitude(14.3);
            location.setAddress("Test Address");
            em.persist(location);
            Party party = new Party();
            party.setTitle("Sommerfest <b>");
            party.setHost_user(host);
            party.setLocation(location);
            party.setVisibility("PUBLIC");
            em.persist(party);
            Invitation invitation = new Invitation();
            invitation.setParty(party);
            invitation.setRecipient(guest);
            invitation.setSender(host);
            invitation.setStatus("PENDING");
            em.persist(invitation);
            em.flush();
            hostId = host.getId();
            guestId = guest.getId();
            partyId = party.getId();
            invitationId = invitation.getId();
        });
    }

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM Invitation i WHERE i.sender.id IN :ids OR i.recipient.id IN :ids")
                    .setParameter("ids", List.of(hostId, guestId)).executeUpdate();
            at.htl.TestCleanup.removeUsers(em, List.of(hostId, guestId));
        });
    }

    private User user(String displayName, String name) {
        User user = new User();
        user.setUsername(name);
        user.setDistinctName(name);
        user.setDisplayName(displayName);
        em.persist(user);
        return user;
    }

    private List<Notification> notificationsFor(Long recipientId) {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT n FROM Notification n WHERE n.recipient.id = :id ORDER BY n.id", Notification.class)
                .setParameter("id", recipientId).getResultList());
    }

    @Test
    void acceptedInvitationIsKeyedAndExposedByTheApi() {
        given().header("X-User-Id", guestId.toString())
                .when().post("/api/invitations/" + invitationId + "/accept").then().statusCode(200);

        Notification stored = notificationsFor(hostId).getLast();
        assertEquals("notifications.invitation.accepted", stored.getMessageKey());
        assertEquals("Sommerfest <b>", stored.getMessageParams().get("party"));

        given().header("X-User-Id", hostId.toString())
                .when().get("/api/notifications")
                .then().statusCode(200)
                .body("find { it.messageKey == 'notifications.invitation.accepted' }.messageParams.party", is("Sommerfest <b>"))
                .body("find { it.messageKey == 'notifications.invitation.accepted' }.message",
                        containsString("accepted your invitation"));
    }

    @Test
    void declinedInvitationIsKeyed() {
        given().header("X-User-Id", guestId.toString())
                .when().post("/api/invitations/" + invitationId + "/decline").then().statusCode(200);
        assertEquals("notifications.invitation.declined", notificationsFor(hostId).getLast().getMessageKey());
    }

    @Test
    void cancellationIsKeyedWithThePartyTitle() {
        // Public parties notify guests who joined.
        given().header("X-User-Id", guestId.toString())
                .when().post("/api/invitations/" + invitationId + "/accept").then().statusCode(200);
        given().header("X-User-Id", hostId.toString())
                .when().delete("/api/parties/" + partyId).then().statusCode(anyOf(is(200), is(204)));
        Notification canceled = notificationsFor(guestId).stream()
                .filter(n -> "notifications.party.canceled".equals(n.getMessageKey())).findFirst().orElseThrow();
        assertEquals(Map.of("party", "Sommerfest <b>"), canceled.getMessageParams());
    }

    @Test
    void followAndUnfollowAreKeyedWithTheActor() {
        QuarkusTransaction.requiringNew().run(() -> followRepository.createFollowRequest(guestId, hostId));
        Notification follow = notificationsFor(hostId).getLast();
        assertEquals("notifications.follow.followsYou", follow.getMessageKey());
        assertEquals(follow.getMessageParams().get("actor"), follow.getMessage().replace(" follows you now.", ""));

        QuarkusTransaction.requiringNew().run(() -> followRepository.removeFollow(guestId, hostId, true));
        assertEquals("notifications.follow.unfollowed", notificationsFor(hostId).getLast().getMessageKey());
    }

    @Test
    void oldNotificationsWithoutKeyStillReadTheirMessage() {
        QuarkusTransaction.requiringNew().run(() -> em.persist(
                new Notification(em.find(User.class, guestId), null, null, "Legacy text")));
        given().header("X-User-Id", guestId.toString())
                .when().get("/api/notifications")
                .then().statusCode(200)
                .body("find { it.message == 'Legacy text' }.messageKey", nullValue());
    }
}
