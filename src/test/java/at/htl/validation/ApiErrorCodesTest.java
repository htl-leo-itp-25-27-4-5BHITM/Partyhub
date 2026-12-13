package at.htl.validation;

import at.htl.TestBase;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/** Error responses carry a stable code next to the unchanged error/message fields (design D9). */
@QuarkusTest
public class ApiErrorCodesTest extends TestBase {

    @Inject
    EntityManager em;

    Long userId;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        QuarkusTransaction.requiringNew().run(() -> {
            User user = new User();
            user.setUsername("codes-" + n);
            user.setDistinctName("codes_" + n);
            em.persist(user);
            userId = user.getId();
        });
    }

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> at.htl.TestCleanup.removeUsers(em, List.of(userId)));
    }

    @Test
    void sentenceErrorsKeepTheirErrorFieldAndGainACode() {
        given().queryParam("user_latitude", 48.3)
                .when().get("/api/parties")
                .then().statusCode(400)
                .body("error", is("user_longitude is required when user_latitude is provided"))
                .body("code", is("location_longitude_required"))
                .body("message", is("user_longitude is required when user_latitude is provided"));
    }

    @Test
    void codeErrorsDoNotEchoTheRejectedValue() {
        given().header("X-User-Id", userId.toString()).queryParam("range", "<script>99y")
                .when().get("/api/dashboard")
                .then().statusCode(400)
                .body("code", is("range_invalid"))
                .body(not(containsString("<script>")));
    }

    @Test
    void notFoundHasAStableCode() {
        given().header("X-User-Id", userId.toString())
                .when().post("/api/parties/999999999/join")
                .then().statusCode(404)
                .body("code", is("party_not_found"));
    }

    @Test
    void validationErrorsListFieldCodesWithoutValues() {
        given().header("X-User-Id", userId.toString()).contentType("application/json")
                .body("{\"title\":\"   \",\"description\":\"secret-value-123\"}")
                .when().post("/api/parties")
                .then().statusCode(400)
                .body("error", is("invalid_input"))
                .body("code", is("invalid_input"))
                .body("fields.findAll { it.field == 'title' }.code", hasItem("not_blank"))
                .body(not(containsString("secret-value-123")));
    }

    @Test
    void malformedJsonHasTheGenericCode() {
        given().header("X-User-Id", userId.toString()).contentType("application/json")
                .body("{\"title\": ")
                .when().post("/api/parties")
                .then().statusCode(400)
                .body("code", is("invalid_input"))
                .body("$", not(hasKey("fields")));
    }
}
