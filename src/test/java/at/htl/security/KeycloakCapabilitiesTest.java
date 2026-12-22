package at.htl.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.jboss.logging.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class KeycloakCapabilitiesTest {
    private HttpServer server;
    private final KeycloakAccountService keycloak = new KeycloakAccountService();
    private String links = "[]";
    private String credentials = "[{\"type\":\"password\"}]";

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String result = switch (exchange.getRequestURI().getPath()) {
                case "/realms/partyhub/protocol/openid-connect/token" -> "{\"access_token\":\"test\"}";
                case "/admin/realms/partyhub/users/kc-1/federated-identity" -> links;
                case "/admin/realms/partyhub/users/kc-1/credentials" -> credentials;
                default -> "{}";
            };
            byte[] bytes = result.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        keycloak.objectMapper = new ObjectMapper();
        keycloak.logger = Logger.getLogger(getClass());
        keycloak.issuer = "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/partyhub";
        keycloak.clientId = "partyhub-backend-admin";
        keycloak.clientSecret = Optional.of("secret");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void googleLoginDoesNotTakeOverALocalAccount() {
        assertTrue(keycloak.capabilities("kc-1").canChangeEmail());
        links = "[{\"identityProvider\":\"google\"}]";
        var linked = keycloak.capabilities("kc-1");
        assertTrue(linked.canChangeEmail());
        assertTrue(linked.canChangePassword());
        assertFalse(linked.googleManaged());
    }

    @Test
    void googleRegistrationOwnsEmailIndependentlyOfLocalCredentials() {
        links = "[{\"identityProvider\":\"google\"},{\"identityProvider\":\"google-register\"}]";
        assertFalse(keycloak.capabilities("kc-1").canChangeEmail());
        credentials = "[{\"type\":\"otp\"}]";
        var google = keycloak.capabilities("kc-1");
        assertTrue(google.googleManaged());
        assertFalse(google.canChangePassword());
        assertFalse(google.canChangeEmail());
    }

    @Test
    void unknownProviderMalformedResponsesAndMissingSubjectFailClosed() {
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class, () -> keycloak.capabilities(null));
        for (String invalid : new String[]{"{}", "[{}]", "[{\"identityProvider\":\"other\"}]"}) {
            links = invalid;
            assertThrows(KeycloakAccountService.KeycloakUnavailableException.class, () -> keycloak.capabilities("kc-1"));
        }
        links = "[]";
        credentials = "{}";
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class, () -> keycloak.capabilities("kc-1"));
    }
}
