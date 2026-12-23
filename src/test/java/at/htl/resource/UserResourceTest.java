package at.htl.resource;

import at.htl.security.KeycloakAccountService;
import io.quarkus.test.junit.QuarkusMock;
import at.htl.TestBase;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;


import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

@QuarkusTest
public class UserResourceTest extends TestBase {

    @jakarta.inject.Inject
    jakarta.persistence.EntityManager em;

    @org.junit.jupiter.api.BeforeAll
    static void mockRegistrationProviderLookup() {
        QuarkusMock.installMockForType(org.mockito.Mockito.mock(KeycloakAccountService.class), KeycloakAccountService.class);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetAllUsers_empty() {
        given()
            .when().get("/api/users")
            .then()
            .statusCode(200)
            .body("$", is(notNullValue()));
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetUserById_notFound() {
        given()
            .when().get("/api/users/999999999")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetUserByHandle_notFound() {
        given()
            .when().get("/api/users/handle/nonexistent")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetUserByUsername_notFound() {
        given()
            .when().get("/api/users/username/nonexistent")
            .then()
            .statusCode(404);
    }

    @Test
    void testGetCurrentUser_noUserId() {
        given()
            .when().get("/api/users/me")
            .then()
            .statusCode(401);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testGetCurrentUser_notFound() {
        given()
            .when().get("/api/users/me")
            .then()
            .statusCode(200);
    }

    @Test
    @TestSecurity(user = "onboarding-new")
    void startsOnboardingOnlyOnceForNewAccount() {
        given().when().get("/api/users/me").then().statusCode(200);
        given().when().post("/api/users/me/onboarding/start").then()
                .statusCode(200).body("started", is(true));
        given().when().post("/api/users/me/onboarding/start").then()
                .statusCode(200).body("started", is(false));
    }

    @Test
    void anonymousUserCannotStartOnboarding() {
        given().when().post("/api/users/me/onboarding/start").then().statusCode(401);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowersCount_notFound() {
        given()
            .when().get("/api/users/999999999/followers/count")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowingCount_notFound() {
        given()
            .when().get("/api/users/999999999/following/count")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowers_notFound() {
        given()
            .when().get("/api/users/999999999/followers")
            .then()
            .statusCode(200);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowing_notFound() {
        given()
            .when().get("/api/users/999999999/following")
            .then()
            .statusCode(200);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowRequests_otherUser_isForbidden() {
        given()
            .when().get("/api/users/999999999/follow-requests")
            .then()
            .statusCode(403);
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowStatus_ownRelationshipToMissingUser() {
        int ownId = given().when().get("/api/users/me").then().statusCode(200).extract().path("id");
        given()
            .when().get("/api/users/" + ownId + "/followers/999999/status")
            .then()
            .statusCode(200)
            .body(is("false"));
    }

    @Test
    @TestSecurity(user = "test-user", roles = "user")
    void testGetFollowStatus_otherUsersRelationshipIsForbidden() {
        given()
            .when().get("/api/users/999998/followers/999999/status")
            .then()
            .statusCode(403);
    }

    @Test
    void testFollowUser_noTargetUser() {
        given()
            .when().post("/api/users/1/follow")
            .then()
            .statusCode(401);
    }

    @Test
    void testAcceptFollow_notFound() {
        given()
            .when().put("/api/users/999999999/followers/1")
            .then()
            .statusCode(401);
    }

    @Test
    void testUnfollowUser_notFound() {
        given()
            .when().delete("/api/users/999999999/followers/1")
            .then()
            .statusCode(401);
    }

    @Test
    void testUserLocationIsNotExposed_anonymous() {
        given()
            .when().get("/api/users/location/1")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testUserLocationIsNotExposed_authenticated() {
        given()
            .when().get("/api/users/location/1")
            .then()
            .statusCode(404);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testUserLocationIsNotStored() {
        given()
            .contentType(ContentType.JSON)
            .body("{\"latitude\": 48.3, \"longitude\": 14.3}")
            .when().put("/api/users/location")
            .then()
            .statusCode(anyOf(is(404), is(405)));
    }

    @Test
    void testGetUserMedia_notFound() {
        given()
            .when().get("/api/users/999999999/media")
            .then()
            .statusCode(200);
    }

    @Test
    void testUpdateDeviceToken_noUser() {
        given()
            .queryParam("token", "test-token")
            .when().put("/api/users/device-token")
            .then()
            .statusCode(401);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void testUpdateDeviceToken_noToken() {
        given()
            .when().put("/api/users/device-token")
            .then()
            .statusCode(400);
    }

    @Test
    @TestSecurity(user = "test-sub")
    void deviceTokenRejectsBlankOverlongAndNonHexValues() {
        for (String token : new String[]{"", " ", "a".repeat(63), "a".repeat(256), "g".repeat(64), "abc/../../target"}) {
            given()
                .queryParam("token", token)
                .when().put("/api/users/device-token")
                .then()
                .statusCode(400);
        }
    }

    @Test
    @TestSecurity(user = "device-token-owner")
    void deviceTokenIsStoredOnlyOnTheCallersRow() {
        given().when().get("/api/users/me").then().statusCode(200);
        String token = "ab".repeat(32);
        given()
            .queryParam("token", token)
            .when().put("/api/users/device-token")
            .then()
            .statusCode(200);
        io.quarkus.narayana.jta.QuarkusTransaction.requiringNew().run(() -> {
            var owner = em.createQuery("SELECT u FROM User u WHERE u.keycloakId = :sub", at.htl.user.User.class)
                    .setParameter("sub", "device-token-owner").getSingleResult();
            org.junit.jupiter.api.Assertions.assertEquals(token, owner.getDeviceToken());
            long others = em.createQuery("SELECT count(u) FROM User u WHERE u.deviceToken = :token AND u.id <> :id", Long.class)
                    .setParameter("token", token).setParameter("id", owner.getId()).getSingleResult();
            org.junit.jupiter.api.Assertions.assertEquals(0, others);
        });
    }

    @Test
    void testGetProfilePicture_notFound() {
        given()
            .when().get("/api/users/999999999/profile-picture")
            .then()
            .statusCode(404);
    }

    @Test
    void testGetProfilePictureFilename_notFound() {
        given()
            .when().get("/api/users/999999999/profile-picture-filename")
            .then()
            .statusCode(404);
    }
    @Test
    void anonymousProfileAccessIsRejected() {
        for (String path : new String[]{"/api/users", "/api/users/999999999", "/api/users/handle/nonexistent", "/api/users/999999999/followers"}) {
            given().when().get(path).then().statusCode(401);
        }
    }

}
