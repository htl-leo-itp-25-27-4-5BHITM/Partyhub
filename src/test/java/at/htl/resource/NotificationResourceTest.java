package at.htl.resource;

import at.htl.TestBase;
import at.htl.user.User;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
public class NotificationResourceTest extends TestBase {

    @Inject
    EntityManager em;
    private Long actorId;

    @BeforeEach
    @Transactional
    void createActor() {
        var actor = new User();
        actor.setUsername("notification-user-" + System.nanoTime());
        actor.setDistinctName(actor.getUsername());
        em.persist(actor);
        actorId = actor.getId();
    }

    @AfterEach
    @Transactional
    void removeActor() {
        em.remove(em.find(User.class, actorId));
    }

    @Test
    void missingFixtureCannotCreateAnIdentity() {
        given().header("X-User-Id", "999999999").get("/api/notifications").then().statusCode(401);
    }

    @Test
    void testGetNotifications_noUser() {
        given()
            .when().get("/api/notifications")
            .then()
            .statusCode(401);
    }

    @Test
    void testGetNotifications_withUser() {
        given()
            .header("X-User-Id", actorId)
            .when().get("/api/notifications")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetNotifications_filterByParty() {
        given()
            .header("X-User-Id", actorId)
            .queryParam("partyId", "4")
            .when().get("/api/notifications")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetNotifications_filterByType() {
        given()
            .header("X-User-Id", actorId)
            .queryParam("type", "INVITATION")
            .when().get("/api/notifications")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetNotifications_filterBySearch() {
        given()
            .header("X-User-Id", actorId)
            .queryParam("search", "invited")
            .when().get("/api/notifications")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testGetUnreadNotifications_noUser() {
        given()
            .when().get("/api/notifications/unread")
            .then()
            .statusCode(401);
    }

    @Test
    void testGetUnreadNotifications_withUser() {
        given()
            .header("X-User-Id", actorId)
            .when().get("/api/notifications/unread")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    void testMarkAsRead_notFound() {
        given()
            .header("X-User-Id", actorId)
            .when().post("/api/notifications/999/read")
            .then()
            .statusCode(404);
    }

    @Test
    void testMarkAsRead_noUser() {
        given()
            .when().post("/api/notifications/999/read")
            .then()
            .statusCode(401);
    }

    @Test
    void testUnreadCount_noUser() {
        given()
            .when().get("/api/notifications/unread/count")
            .then()
            .statusCode(401);
    }

    @Test
    void testUnreadCount_withUser() {
        given()
            .header("X-User-Id", actorId)
            .when().get("/api/notifications/unread/count")
            .then()
            .statusCode(200)
            .body("count", greaterThanOrEqualTo(0));
    }

    @Test
    void testMarkAllAsRead_noUser() {
        given()
            .when().post("/api/notifications/read-all")
            .then()
            .statusCode(401);
    }

    @Test
    void testMarkAllAsRead_withUser() {
        given()
            .header("X-User-Id", actorId)
            .when().post("/api/notifications/read-all")
            .then()
            .statusCode(200)
            .body("updated", greaterThanOrEqualTo(0));

        given()
            .header("X-User-Id", actorId)
            .when().get("/api/notifications/unread")
            .then()
            .statusCode(200)
            .body("size()", is(0));
    }

    @Test
    void testDeleteNotification_notFound() {
        given()
            .header("X-User-Id", actorId)
            .when().delete("/api/notifications/999")
            .then()
            .statusCode(404);
    }

    @Test
    void testDeleteNotification_noUser() {
        given()
            .when().delete("/api/notifications/999")
            .then()
            .statusCode(401);
    }
}
