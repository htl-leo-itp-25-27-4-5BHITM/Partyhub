package at.htl.moderation;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.mockito.Mockito;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/** The moderation endpoints over HTTP: role checks, validation and the audit log. */
@QuarkusTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ModerationResourceTest extends TestBase {

    static final List<String> GET_ENDPOINTS = List.of(
            "/api/admin/users/1/suspensions", "/api/admin/users/1/suspension-preview?duration=DAYS_7",
            "/api/admin/parties/1/cancel-preview", "/api/admin/parties/1/media", "/api/admin/media/1/image", "/api/admin/audit");
    static final List<String> POST_ENDPOINTS = List.of(
            "/api/admin/users/1/suspensions", "/api/admin/users/1/suspensions/active/lift",
            "/api/admin/parties/1/cancel", "/api/admin/media/1/remove");

    @Inject EntityManager em;

    final String tag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    Long user;

    @BeforeAll
    void fixtures() {
        user = QuarkusTransaction.requiringNew().call(() -> {
            User u = new User();
            u.setUsername("modres_" + tag);
            u.setDistinctName("modres_" + tag);
            u.setDisplayName("Person modres");
            em.persist(u);
            em.flush();
            return u.getId();
        });
    }

    @BeforeEach
    void keycloak() {
        QuarkusMock.installMockForType(Mockito.mock(KeycloakAccountService.class), KeycloakAccountService.class);
    }

    @AfterEach
    void resetModeration() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM UserSuspension s WHERE s.user.id = :id").setParameter("id", user).executeUpdate();
            em.createQuery("DELETE FROM AdminAction a").executeUpdate();
        });
    }

    @AfterAll
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> {
            TestCleanup.removeUsers(em, List.of(user));
        });
    }

    @Test
    void anonymousAndPartyUsersAreRefused() {
        Map<String, Object> body = Map.of("duration", "DAYS_7", "category", "SPAM");
        for (String path : GET_ENDPOINTS) {
            given().get(path).then().statusCode(401);
            given().header("X-User-Id", user).get(path).then().statusCode(403);
        }
        for (String path : POST_ENDPOINTS) {
            given().contentType("application/json").body(body).post(path).then().statusCode(401);
            given().header("X-User-Id", user).contentType("application/json").body(body).post(path).then().statusCode(403);
        }
        given().header("X-User-Id", user).contentType("application/json").body(Map.of("duration", "YEAR_1"))
                .patch("/api/admin/users/1/suspensions/active").then().statusCode(403);
    }

    @Test
    @TestSecurity(user = "modres-admin", roles = "admin")
    void invalidRequestsAreRejected() {
        String suspend = "/api/admin/users/" + user + "/suspensions";
        given().contentType("application/json").body(Map.of("duration", "DAYS_3", "category", "SPAM"))
                .post(suspend).then().statusCode(400);
        given().contentType("application/json").body(Map.of("duration", "DAYS_7", "category", "PRIVACY_VIOLATION"))
                .post(suspend).then().statusCode(400);
        given().contentType("application/json").body(Map.of("duration", "DAYS_7", "category", "SPAM", "userMessage", "x".repeat(501)))
                .post(suspend).then().statusCode(400);
        given().contentType("application/json").body(Map.of("category", "SPAM")).post(suspend).then().statusCode(400);
        given().get("/api/admin/users/" + user + "/suspension-preview?duration=FOREVER").then().statusCode(400);
        given().contentType("application/json").body(Map.of("duration", "DAYS_7", "category", "SPAM"))
                .post("/api/admin/users/999999999/suspensions").then().statusCode(404);
        given().contentType("application/json").body(Map.of("category", "SCAM_PARTY"))
                .post("/api/admin/parties/999999999/cancel").then().statusCode(404);
        given().contentType("application/json").body(Map.of("category", "FAKE_PROFILE"))
                .post("/api/admin/media/999999999/remove").then().statusCode(400);
        given().contentType("application/json").body(Map.of()).post("/api/admin/users/" + user + "/suspensions/active/lift")
                .then().statusCode(409);
        given().get("/api/admin/audit?action=EXPLODE").then().statusCode(400);
        given().get("/api/admin/audit?size=51").then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "modres-admin", roles = "admin")
    void suspendingOverHttpIsAuditedAndListed() {
        given().contentType("application/json")
                .body(Map.of("duration", "DAYS_7", "category", "SPAM", "userMessage", "Stop <b>spamming</b>", "internalNote", "seen twice"))
                .post("/api/admin/users/" + user + "/suspensions").then().statusCode(201)
                .body("duration", is("DAYS_7")).body("keycloak", is("NOT_NEEDED"));
        given().get("/api/admin/users/" + user + "/suspensions").then().statusCode(200)
                .header("Cache-Control", containsString("no-store"))
                .body("[0].active", is(true)).body("[0].durationLabel", is("7 days"))
                .body("[0].userMessage", is("Stop &lt;b&gt;spamming&lt;/b&gt;"))
                .body("[0].createdBy", is("modres-admin"));
        given().get("/api/admin/audit?action=SUSPEND_USER&targetType=USER&targetId=" + user).then().statusCode(200)
                .body("total", is(1)).body("items[0].admin", is("modres-admin"))
                .body("items[0].snapshot.handle", is("modres_" + tag))
                .body("items[0].internalNote", is("seen twice"));
        given().get("/api/admin/audit?admin=nobody").then().statusCode(200).body("total", is(0));

        given().contentType("application/json").body(Map.of("duration", "DAYS_7", "category", "SPAM"))
                .post("/api/admin/users/" + user + "/suspensions").then().statusCode(409);
        given().contentType("application/json").body(Map.of("duration", "MONTH_1"))
                .patch("/api/admin/users/" + user + "/suspensions/active").then().statusCode(200).body("duration", is("MONTH_1"));
        given().contentType("application/json").body(Map.of("internalNote", "resolved"))
                .post("/api/admin/users/" + user + "/suspensions/active/lift").then().statusCode(200);
        given().get("/api/admin/audit?targetType=USER&targetId=" + user).then().statusCode(200)
                .body("items.action", contains("LIFT_SUSPENSION", "CHANGE_SUSPENSION", "SUSPEND_USER"));
    }

    @Test
    @TestSecurity(user = "modres-admin", roles = "admin")
    void invalidCustomLengthsAreRejectedAndChangeNothing() {
        String suspend = "/api/admin/users/" + user + "/suspensions";
        for (String length : List.of(
                "\"duration\":\"CUSTOM\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":5",
                "\"duration\":\"CUSTOM\",\"customUnit\":\"MINUTES\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":0,\"customUnit\":\"MINUTES\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":-5,\"customUnit\":\"MINUTES\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":1.5,\"customUnit\":\"HOURS\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":\"5\",\"customUnit\":\"HOURS\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":99999999999,\"customUnit\":\"MINUTES\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":2147483647,\"customUnit\":\"MONTHS\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":61,\"customUnit\":\"MONTHS\"",
                "\"duration\":\"CUSTOM\",\"customAmount\":5,\"customUnit\":\"SECONDS\"",
                "\"duration\":\"DAYS_7\",\"customAmount\":5,\"customUnit\":\"MINUTES\"")) {
            given().contentType("application/json").body("{" + length + ",\"category\":\"SPAM\"}")
                    .post(suspend).then().statusCode(400);
        }
        String preview = "/api/admin/users/" + user + "/suspension-preview?duration=CUSTOM";
        for (String query : List.of("", "&customAmount=5", "&customAmount=1.5&customUnit=HOURS", "&customAmount=x&customUnit=HOURS",
                "&customAmount=0&customUnit=HOURS", "&customAmount=5&customUnit=SECONDS", "&customAmount=61&customUnit=MONTHS")) {
            given().get(preview + query).then().statusCode(400);
        }
        given().get(preview + "&customAmount=5&customUnit=MINUTES").then().statusCode(200).body("parties", is(0));
        given().get("/api/admin/users/" + user + "/suspensions").then().statusCode(200).body("findAll { it.active }", hasSize(0));
    }

    @Test
    @TestSecurity(user = "modres-admin", roles = "admin")
    void customLengthOverHttpIsListedAndAudited() {
        String suspensions = "/api/admin/users/" + user + "/suspensions";
        given().contentType("application/json").body(Map.of("duration", "CUSTOM", "customAmount", 5, "customUnit", "MINUTES", "category", "SPAM"))
                .post(suspensions).then().statusCode(201).body("duration", is("CUSTOM")).body("durationLabel", is("5 minutes"));
        given().contentType("application/json").body(Map.of("duration", "CUSTOM", "customAmount", 1, "customUnit", "HOURS"))
                .patch(suspensions + "/active").then().statusCode(200).body("durationLabel", is("1 hour"));
        given().get(suspensions).then().statusCode(200)
                .body("[0].customAmount", is(1)).body("[0].customUnit", is("HOURS")).body("[0].durationLabel", is("1 hour"));
        given().get("/api/admin/audit?action=CHANGE_SUSPENSION&targetType=USER&targetId=" + user).then().statusCode(200)
                .body("items[0].affected.customAmount", is(1)).body("items[0].affected.customUnit", is("HOURS"))
                .body("items[0].affected.previousCustomAmount", is(5)).body("items[0].affected.previousCustomUnit", is("MINUTES"));
        given().contentType("application/json").body(Map.of()).post(suspensions + "/active/lift").then().statusCode(200);
    }
}
