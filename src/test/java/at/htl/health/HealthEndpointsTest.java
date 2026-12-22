package at.htl.health;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;

/** The Kubernetes probes in k8s/quarkus.yaml call these paths without a token. */
@QuarkusTest
class HealthEndpointsTest {

    @ParameterizedTest
    @ValueSource(strings = {"/q/health/started", "/q/health/ready", "/q/health/live"})
    void probeEndpointsAnswerUpWithoutAuthentication(String path) {
        given()
                .when().get(path)
                .then()
                .statusCode(200)
                .body("status", equalTo("UP"));
    }
}
