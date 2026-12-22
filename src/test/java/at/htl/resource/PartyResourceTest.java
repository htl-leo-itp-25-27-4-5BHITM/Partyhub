package at.htl.resource;

import at.htl.TestBase;
import at.htl.invitation.Invitation;
import at.htl.location.Location;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
@Transactional
public class PartyResourceTest extends TestBase {

    @Inject
    EntityManager entityManager;

    Location testLocation;
    User testUser;
    User otherUser;
    Long testPartyId;

    @BeforeEach
    void setUp() {
        entityManager.createQuery("DELETE FROM UserLocation").executeUpdate();
        entityManager.createQuery("DELETE FROM Notification").executeUpdate();
        entityManager.createQuery("DELETE FROM Invitation").executeUpdate();
        entityManager.createQuery("DELETE FROM Media").executeUpdate();
        entityManager.createQuery("DELETE FROM Party").executeUpdate();
        entityManager.createQuery("DELETE FROM UserNotificationSettings").executeUpdate();
        entityManager.createQuery("DELETE FROM User").executeUpdate();
        entityManager.createQuery("DELETE FROM Location").executeUpdate();

        testLocation = new Location();
        testLocation.setAddress("Test Address");
        testLocation.setLatitude(48.2082);
        testLocation.setLongitude(16.3738);
        entityManager.persist(testLocation);

        testUser = new User();
        testUser.setDisplayName("Test User");
        testUser.setDistinctName("testuser");
        testUser.setEmail("test@example.com");
        testUser.setKeycloakId("test-sub");
        entityManager.persist(testUser);

        otherUser = new User();
        otherUser.setDisplayName("Other User");
        otherUser.setDistinctName("otheruser");
        otherUser.setEmail("other@example.com");
        otherUser.setKeycloakId("other-sub");
        entityManager.persist(otherUser);

        Party party = new Party();
        party.setTitle("Test Party");
        party.setHost_user(testUser);
        party.setLocation(testLocation);
        party.setVisibility("PUBLIC");
        party.setTime_start(java.time.LocalDateTime.now());
        party.setTime_end(java.time.LocalDateTime.now().plusHours(4));
        entityManager.persist(party);

        User invUser = new User();
        invUser.setDisplayName("Invited User");
        invUser.setDistinctName("invuser");
        invUser.setEmail("inv@example.com");
        entityManager.persist(invUser);

        Invitation inv = new Invitation();
        inv.setParty(party);
        inv.setRecipient(invUser);
        inv.setSender(testUser);
        inv.setStatus("PENDING");
        entityManager.persist(inv);

        entityManager.flush();
        testPartyId = party.getId();
    }

    @Test
    void testGetAllParties() {
        given()
            .when().get("/api/parties")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetPartyById_notFound() {
        given()
            .when().get("/api/parties/999")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testDeleteParty_notFound() {
        given()
            .when().delete("/api/parties/999")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testDeleteParty_owner() {
        given()
            .when().delete("/api/parties/{id}", testPartyId)
            .then()
            .statusCode(204);
    }

    @Test
    @TestSecurity(user = "other-sub")
    void testDeleteParty_notOwner() {
        given()
            .when().delete("/api/parties/{id}", testPartyId)
            .then()
            .statusCode(403);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testUpdateParty_notFound() {
        String requestBody = """
            {
                "title": "Updated Party",
                "description": "Updated Description",
                "fee": 20.0,
                "time_start": "2027-05-01T20:00:00",
                "latitude": 48.2,
                "longitude": 16.3
            }
            """;

        given()
            .contentType(ContentType.JSON)
            .body(requestBody)
            .when().put("/api/parties/999")
            .then()
            .statusCode(404);
    }

    private static String partyAt(double latitude, double longitude, String address) {
        return "{\"title\":\"Test Party\",\"visibility\":\"PUBLIC\",\"time_start\":\"2027-05-01T20:00:00\","
                + "\"latitude\":" + latitude + ",\"longitude\":" + longitude + ",\"location_address\":\"" + address + "\"}";
    }

    @Test
    @TestSecurity(user = "test-sub")
    void addressChangeAtTheSameCoordinatesIsSaved() {
        given().contentType(ContentType.JSON)
            .body(partyAt(48.2082, 16.3738, "Corrected Street 5"))
            .when().put("/api/parties/" + testPartyId)
            .then().statusCode(200)
            .body("location.address", is("Corrected Street 5"));

        given().when().get("/api/parties/" + testPartyId)
            .then().statusCode(200)
            .body("location.address", is("Corrected Street 5"));
    }

    @Test
    @TestSecurity(user = "test-sub")
    void partiesAtTheSameCoordinatesKeepTheirOwnAddress() {
        String location = given().contentType(ContentType.JSON)
            .body(partyAt(48.2082, 16.3738, "Side Entrance"))
            .when().post("/api/parties")
            .then().statusCode(201)
            .extract().header("Location");

        given().when().get(java.net.URI.create(location).getPath())
            .then().statusCode(200)
            .body("location.address", is("Side Entrance"));
        given().when().get("/api/parties/" + testPartyId)
            .then().statusCode(200)
            .body("location.address", is("Test Address"));
    }

    @Test
    void testSortParties_asc() {
        given()
            .queryParam("sort", "asc")
            .when().get("/api/parties")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testSortParties_desc() {
        given()
            .queryParam("sort", "desc")
            .when().get("/api/parties")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    @TestSecurity(user = "test-sub")
    void hostCannotJoinOwnParty() {
        given().when().post("/api/parties/{id}/join", testPartyId)
            .then().statusCode(403);
        given().when().get("/api/parties/{id}/join/status", testPartyId)
            .then().statusCode(200).body("attending", is(false)).body("count", is(0));
    }

    @Test
    @TestSecurity(user = "other-sub")
    void guestCanJoinIdempotentlyAndLeave() {
        for (int attempt = 0; attempt < 2; attempt++) {
            given().when().post("/api/parties/{id}/join", testPartyId)
                .then().statusCode(204);
        }
        given().when().get("/api/parties/{id}/join/status", testPartyId)
            .then().statusCode(200).body("attending", is(true)).body("count", is(1));
        given().when().delete("/api/parties/{id}/join", testPartyId)
            .then().statusCode(200);
        given().when().get("/api/parties/{id}/join/status", testPartyId)
            .then().statusCode(200).body("attending", is(false)).body("count", is(0));
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testJoinParty_notFound() {
        given()
            .when().post("/api/parties/999/join")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testLeaveParty_notFound() {
        given()
            .when().delete("/api/parties/999/join")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testJoinStatus_notFound() {
        given()
            .when().get("/api/parties/999/join/status")
            .then()
            .statusCode(404);
    }

    @Test
    void testJoinParty_noUser() {
        given()
            .when().post("/api/parties/999/join")
            .then()
            .statusCode(401);
    }

    @Test
    void testLeaveParty_noUser() {
        given()
            .when().delete("/api/parties/999/join")
            .then()
            .statusCode(401);
    }

    @Test
    void testJoinStatus_noUser() {
        given()
            .when().get("/api/parties/999/join/status")
            .then()
            .statusCode(401);
    }

    @Test
    void testCreateParty_noUser() {
        String requestBody = """
            {
                "title": "New Party",
                "description": "Test",
                "fee": 10.0,
                "time_start": "2024-12-01T20:00:00",
                "time_end": "2024-12-01T23:00:00",
                "max_people": 50,
                "min_age": 18,
                "max_age": 35,
                "latitude": 48.2,
                "longitude": 16.3,
                "address": "Test Address",
                "theme": "Test Theme",
                "visibility": "PUBLIC",
                "selectedUsers": []
            }
            """;

        given()
            .contentType(ContentType.JSON)
            .body(requestBody)
            .when().post("/api/parties")
            .then()
            .statusCode(401);
    }

    @Test
    void testDeleteParty_noUser() {
        given()
            .when().delete("/api/parties/{id}", testPartyId)
            .then()
            .statusCode(401);
    }

    @Test
    void testUpdateParty_noUser() {
        String requestBody = """
            {
                "title": "Updated Party"
            }
            """;

        given()
            .contentType(ContentType.JSON)
            .body(requestBody)
            .when().put("/api/parties/999")
            .then()
            .statusCode(401);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testCanEditParty_notFound() {
        given()
            .when().get("/api/parties/999/can-edit")
            .then()
            .statusCode(404);
    }

    @Test
    void testCanEditParty_noUser() {
        given()
            .when().get("/api/parties/999/can-edit")
            .then()
            .statusCode(401);
    }

    @Test
    void testPartyAttendeeLocationsAreNotExposed_anonymous() {
        given()
            .when().get("/api/parties/{id}/locations", testPartyId)
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testPartyAttendeeLocationsAreNotExposed_host() {
        given()
            .when().get("/api/parties/{id}/locations", testPartyId)
            .then()
            .statusCode(404);
    }

    @Test
    void testGetPartyMedia_notFound() {
        given()
            .when().get("/api/parties/999/media")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testInvitedMembers_notFound() {
        given()
            .when().get("/api/parties/999/invited-members")
            .then()
            .statusCode(404);
    }

    @Test
    void testInvitedMembers_noUser() {
        given()
            .when().get("/api/parties/999/invited-members")
            .then()
            .statusCode(401);
    }

    @Test
    void testUpdateDeviceToken_noUser() {
        given()
            .queryParam("token", "test-token")
            .when().put("/api/parties/device-token")
            .then()
            .statusCode(401);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testUpdateDeviceToken_noToken() {
        given()
            .when().put("/api/parties/device-token")
            .then()
            .statusCode(400);
    }

    @Test
    void testFilterByTitle() {
        given()
            .queryParam("q", "nonexistent")
            .when().get("/api/parties")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testFilterByTheme() {
        given()
            .queryParam("theme", "nonexistent")
            .when().get("/api/parties")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetInvitationStats() {
        given()
            .header("X-User-Id", testUser.getId().toString())
            .when().get("/api/parties/" + testPartyId + "/invitation-stats")
            .then()
            .statusCode(200)
            .body("totalInvited", is(greaterThan(0)))
            .body("acceptedRatio", is(greaterThan(0.0f)));
    }

    @Test
    void testGetInvitationStats_notFound() {
        given()
            .header("X-User-Id", testUser.getId().toString())
            .when().get("/api/parties/99999/invitation-stats")
            .then()
            .statusCode(404);
    }

    @Test
    void testGetInvitationStats_noAuth() {
        given()
            .when().get("/api/parties/" + testPartyId + "/invitation-stats")
            .then()
            .statusCode(401);
    }

    private static final String VALID_FIELDS = "\"title\":\"Checked Party\",\"time_start\":\"2027-05-01T20:00:00\"";

    @Test
    @TestSecurity(user = "test-sub")
    void createWithoutCoordinatesIsRejected() {
        given().contentType(ContentType.JSON)
            .body("{" + VALID_FIELDS + ",\"location_address\":\"Nowhere\"}")
            .when().post("/api/parties")
            .then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void createWithEndBeforeStartIsRejected() {
        given().contentType(ContentType.JSON)
            .body("{" + VALID_FIELDS + ",\"time_end\":\"2027-04-30T20:00:00\",\"latitude\":48.2,\"longitude\":16.3}")
            .when().post("/api/parties")
            .then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void createWithMinAgeAboveMaxAgeIsRejected() {
        given().contentType(ContentType.JSON)
            .body("{" + VALID_FIELDS + ",\"min_age\":30,\"max_age\":18,\"latitude\":48.2,\"longitude\":16.3}")
            .when().post("/api/parties")
            .then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void createWithValidRangesSucceeds() {
        given().contentType(ContentType.JSON)
            .body("{" + VALID_FIELDS + ",\"time_end\":\"2027-05-02T02:00:00\",\"min_age\":18,\"max_age\":18,\"latitude\":48.2,\"longitude\":16.3}")
            .when().post("/api/parties")
            .then().statusCode(201);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void updateWithoutStartTimeIsRejectedAndKeepsStart() {
        given().contentType(ContentType.JSON)
            .body("{\"title\":\"Test Party\",\"latitude\":48.2082,\"longitude\":16.3738}")
            .when().put("/api/parties/" + testPartyId)
            .then().statusCode(400);

        given().when().get("/api/parties/" + testPartyId)
            .then().statusCode(200)
            .body("time_start", notNullValue());
    }
}
