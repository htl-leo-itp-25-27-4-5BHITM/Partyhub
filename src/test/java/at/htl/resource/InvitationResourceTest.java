package at.htl.resource;

import at.htl.TestBase;
import at.htl.invitation.Invitation;
import at.htl.invitation.InvitationRepository;
import at.htl.location.Location;
import at.htl.party.Party;
import at.htl.user.User;
import at.htl.user.UserRepository;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
@Transactional
public class InvitationResourceTest extends TestBase {


    @Inject
    EntityManager em;

    @Inject
    UserRepository userRepository;

    private Long senderId;
    private Long recipientId;
    private Long invitationId;
    private Long otherId;
    private Long partyId;

    @BeforeEach
    void setUp() {
        em.createQuery("DELETE FROM UserNotificationSettings").executeUpdate();
        em.createQuery("DELETE FROM Notification").executeUpdate();
        em.createQuery("DELETE FROM Invitation").executeUpdate();
        em.createQuery("DELETE FROM Media").executeUpdate();
        em.createQuery("DELETE FROM BringAlongPledge").executeUpdate();
        em.createQuery("DELETE FROM BringAlongItem").executeUpdate();
        em.createNativeQuery("DELETE FROM party_user").executeUpdate();
        em.createQuery("DELETE FROM Party").executeUpdate();
        em.createQuery("DELETE FROM Location").executeUpdate();
        em.createQuery("DELETE FROM User").executeUpdate();

        User sender = new User();
        sender.setUsername("invite-sender-" + System.nanoTime());
        sender.setDistinctName("invite-sender");
        userRepository.persist(sender);

        User recipient = new User();
        recipient.setUsername("invite-recipient-" + System.nanoTime());
        recipient.setDistinctName("invite-recipient");
        userRepository.persist(recipient);

        User other = new User();
        other.setUsername("invite-other-" + System.nanoTime());
        other.setDistinctName("invite-other");
        userRepository.persist(other);

        em.flush();
        otherId = other.getId();
        senderId = sender.getId();
        recipientId = recipient.getId();

        Location loc = new Location();
        loc.setLatitude(48.3);
        loc.setLongitude(14.3);
        loc.setAddress("Test Address");
        em.persist(loc);
        em.flush();

        Party party = new Party();
        party.setTitle("Test Party");
        party.setHost_user(sender);
        party.setLocation(loc);
        party.setVisibility("PUBLIC");
        em.persist(party);
        em.flush();

        Invitation invitation = new Invitation();
        invitation.setParty(party);
        invitation.setRecipient(recipient);
        invitation.setSender(sender);
        invitation.setStatus("PENDING");
        em.persist(invitation);
        em.flush();

        invitationId = invitation.getId();
        partyId = party.getId();
    }

    @Test
    void hostCannotInviteThemselves() {
        given()
            .header("X-User-Id", senderId.toString())
            .contentType("application/json")
            .body("{\"recipient\":" + senderId + ",\"partyId\":" + partyId + "}")
            .when().post("/api/invitations")
            .then()
            .statusCode(400)
            .body("code", is("invitation_self"));
    }

    @Test
    void declinedInvitationCannotBeAcceptedWithoutRenewal() {
        given().header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/decline")
            .then().statusCode(200);

        given().header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/accept")
            .then().statusCode(409)
            .body("code", is("invitation_not_pending"));

        given().header("X-User-Id", recipientId.toString())
            .when().get("/api/parties/" + partyId + "/join/status")
            .then().statusCode(200)
            .body("attending", is(false));
    }

    @Test
    void decliningAfterJoiningFreesBringAlongPledges() {
        given().header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/accept")
            .then().statusCode(200);

        int itemId = given().header("X-User-Id", senderId.toString())
            .contentType("application/json")
            .body("{\"name\":\"Chips\",\"quantity\":2}")
            .when().post("/api/parties/" + partyId + "/bring-along/items")
            .then().statusCode(201)
            .extract().path("id");

        given().header("X-User-Id", recipientId.toString())
            .contentType("application/json")
            .body("{\"quantity\":2}")
            .when().put("/api/parties/" + partyId + "/bring-along/items/" + itemId + "/pledge")
            .then().statusCode(200)
            .body("pledged", is(2));

        given().header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/decline")
            .then().statusCode(200);

        given().header("X-User-Id", senderId.toString())
            .when().get("/api/parties/" + partyId + "/bring-along")
            .then().statusCode(200)
            .body("[0].pledged", is(0))
            .body("[0].remaining", is(2));
    }

    @Test
    void testGetReceivedInvites() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().get("/api/invitations")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetSentInvites() {
        given()
            .header("X-User-Id", senderId.toString())
            .queryParam("direction", "sent")
            .when().get("/api/invitations")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testDeleteInvite_notFound() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().delete("/api/invitations/999")
            .then()
            .statusCode(404);
    }

    @Test
    void testGetReceivedInvites_noUser() {
        given()
            .when().get("/api/invitations")
            .then()
            .statusCode(401);
    }

    @Test
    void testGetInvitationDetails_recipient() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().get("/api/invitations/" + invitationId + "/details")
            .then()
            .statusCode(200)
            .body("invitationId", is(invitationId.intValue()));
    }

    @Test
    void testGetInvitationDetails_sender() {
        given()
            .header("X-User-Id", senderId.toString())
            .when().get("/api/invitations/" + invitationId + "/details")
            .then()
            .statusCode(200)
            .body("invitationId", is(invitationId.intValue()));
    }

    @Test
    void testGetInvitationDetails_unauthorized() {
        given()
            .header("X-User-Id", otherId.toString())
            .when().get("/api/invitations/" + invitationId + "/details")
            .then()
            .statusCode(403);
    }

    @Test
    void testGetInvitationDetails_notFound() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().get("/api/invitations/99999/details")
            .then()
            .statusCode(404);
    }

    @Test
    void testAcceptInvitation() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/accept")
            .then()
            .statusCode(200);
    }

    @Test
    void testAcceptInvitation_unauthorized() {
        given()
            .header("X-User-Id", otherId.toString())
            .when().post("/api/invitations/" + invitationId + "/accept")
            .then()
            .statusCode(403);
    }

    @Test
    void testDeclineInvitation() {
        given()
            .header("X-User-Id", recipientId.toString())
            .when().post("/api/invitations/" + invitationId + "/decline")
            .then()
            .statusCode(200);
    }

    @Test
    void testDeclineInvitation_unauthorized() {
        given()
            .header("X-User-Id", otherId.toString())
            .when().post("/api/invitations/" + invitationId + "/decline")
            .then()
            .statusCode(403);
    }
}
