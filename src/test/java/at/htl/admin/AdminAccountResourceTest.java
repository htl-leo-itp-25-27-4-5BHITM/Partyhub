package at.htl.admin;

import at.htl.TestBase;
import at.htl.security.KeycloakAccountService;
import at.htl.security.KeycloakAccountService.AccountSession;
import at.htl.security.KeycloakAccountService.Authenticator;
import at.htl.security.ReauthPolicy;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.Instant;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Sessions and authenticator devices of the admin's own account, with Keycloak stubbed. */
@QuarkusTest
class AdminAccountResourceTest extends TestBase {

    static final String BASE = "/api/admin/account";

    KeycloakAccountService keycloak;
    ReauthPolicy reauth;

    @BeforeEach
    void stubs() {
        AdminIdentity admin = Mockito.mock(AdminIdentity.class);
        when(admin.subject()).thenReturn("kc-admin");
        when(admin.username()).thenReturn("partyhub-admin");
        when(admin.accessToken()).thenReturn("own-token");
        QuarkusMock.installMockForType(admin, AdminIdentity.class);
        reauth = Mockito.mock(ReauthPolicy.class);
        when(reauth.recentlyAuthenticated()).thenReturn(true);
        QuarkusMock.installMockForType(reauth, ReauthPolicy.class);
        keycloak = Mockito.mock(KeycloakAccountService.class);
        when(keycloak.sessions("own-token")).thenReturn(List.of(session("here", true), session("phone", false), session("old", false)));
        authenticators("a1", "a2");
        QuarkusMock.installMockForType(keycloak, KeycloakAccountService.class);
    }

    static AccountSession session(String id, boolean current) {
        return new AccountSession(id, "Mac", "Mac OS X", "Firefox/145", "10.0.0.1", Instant.EPOCH, Instant.EPOCH, current);
    }

    void authenticators(String... ids) {
        when(keycloak.authenticators("kc-admin")).thenReturn(java.util.Arrays.stream(ids)
                .map(id -> new Authenticator(id, "Phone " + id, Instant.EPOCH)).toList());
    }

    @Test
    void onlyAdminsHaveAccess() {
        given().get(BASE + "/security").then().statusCode(401);
        given().header("X-User-Id", 1).get(BASE + "/security").then().statusCode(403);
        for (String path : List.of("/sessions", "/sessions/old", "/authenticators/a1")) {
            given().delete(BASE + path).then().statusCode(401);
            given().header("X-User-Id", 1).delete(BASE + path).then().statusCode(403);
        }
        Mockito.verifyNoInteractions(keycloak);
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void listsSessionsAndAuthenticators() {
        given().get(BASE + "/security").then().statusCode(200).header("Cache-Control", containsString("no-store"))
                .body("username", is("partyhub-admin")).body("sessions.id", contains("here", "phone", "old"))
                .body("sessions[0].current", is(true)).body("authenticators.name", contains("Phone a1", "Phone a2"));
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void endsOnlyOwnOtherSessions() {
        given().delete(BASE + "/sessions/old").then().statusCode(200);
        verify(keycloak).endSession("old");
        given().delete(BASE + "/sessions/here").then().statusCode(409).body("code", is("current_session"));
        given().delete(BASE + "/sessions/someone-elses").then().statusCode(404);
        verify(keycloak, never()).endSession("here");
        verify(keycloak, never()).endSession("someone-elses");
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void endingAllOthersKeepsTheCurrentSession() {
        given().delete(BASE + "/sessions").then().statusCode(200).body("ended", is(2));
        verify(keycloak).endSession("phone");
        verify(keycloak).endSession("old");
        verify(keycloak, never()).endSession("here");
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void removesAnAuthenticatorButNeverTheLastOrAForeignOne() {
        given().delete(BASE + "/authenticators/password-credential").then().statusCode(404);
        given().delete(BASE + "/authenticators/a1").then().statusCode(200).body("remaining", is(1));
        verify(keycloak).removeCredential("kc-admin", "a1");
        authenticators("a2");
        given().delete(BASE + "/authenticators/a2").then().statusCode(409).body("code", is("last_authenticator"));
        verify(keycloak, Mockito.times(1)).removeCredential(any(), any());
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void removingNeedsARecentSignIn() {
        when(reauth.recentlyAuthenticated()).thenReturn(false);
        given().delete(BASE + "/authenticators/a1").then().statusCode(409).body("code", is("reauth_required"));
        verify(keycloak, never()).removeCredential(any(), any());
    }

    @Test
    @TestSecurity(user = "partyhub-admin", roles = "admin")
    void unavailableKeycloakIsReported() {
        when(keycloak.sessions(any())).thenThrow(new KeycloakAccountService.KeycloakUnavailableException("down"));
        given().get(BASE + "/security").then().statusCode(503).body("code", is("keycloak_unavailable"));
        given().delete(BASE + "/sessions").then().statusCode(503);
    }
}
