package at.htl.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.jboss.logging.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/** updateLocale against a stub of the Keycloak token and admin user endpoints. */
class KeycloakLocaleUpdateTest {

    private final ObjectMapper json = new ObjectMapper();
    private HttpServer server;
    private KeycloakAccountService service;
    private String storedUser;
    private int putStatus = 204;
    private final List<String> puts = new ArrayList<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/realms/partyhub/protocol/openid-connect/token",
                exchange -> respond(exchange, 200, "{\"access_token\":\"token\"}"));
        server.createContext("/admin/realms/partyhub/users/kc-1", exchange -> {
            if ("PUT".equals(exchange.getRequestMethod())) {
                puts.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                respond(exchange, putStatus, "");
            } else {
                respond(exchange, 200, storedUser);
            }
        });
        server.start();
        service = new KeycloakAccountService();
        service.objectMapper = json;
        service.logger = Logger.getLogger(getClass());
        service.issuer = "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/partyhub";
        service.clientId = "partyhub-backend-admin";
        service.clientSecret = Optional.of("secret");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
        if (bytes.length > 0) {
            exchange.getResponseBody().write(bytes);
        }
        exchange.close();
    }

    @Test
    void setsTheLocaleAndKeepsEverythingElse() throws Exception {
        storedUser = "{\"id\":\"kc-1\",\"username\":\"viki\",\"email\":\"v@example.test\",\"firstName\":\"Viki\","
                + "\"attributes\":{\"picture\":[\"p.png\"]}}";
        service.updateLocale("kc-1", "no");
        assertEquals(1, puts.size());
        JsonNode sent = json.readTree(puts.get(0));
        assertEquals("no", sent.path("attributes").path("locale").path(0).asText());
        assertEquals("p.png", sent.path("attributes").path("picture").path(0).asText());
        assertEquals("v@example.test", sent.path("email").asText());
        assertEquals("Viki", sent.path("firstName").asText());
    }

    @Test
    void doesNotWriteWhenTheValueAlreadyMatches() throws Exception {
        storedUser = "{\"id\":\"kc-1\",\"attributes\":{\"locale\":[\"de\"]}}";
        service.updateLocale("kc-1", "de");
        assertTrue(puts.isEmpty());
    }

    @Test
    void automaticRemovesTheAttribute() throws Exception {
        storedUser = "{\"id\":\"kc-1\",\"attributes\":{\"locale\":[\"de\"],\"picture\":[\"p.png\"]}}";
        service.updateLocale("kc-1", null);
        JsonNode sent = json.readTree(puts.get(0));
        assertFalse(sent.path("attributes").has("locale"));
        assertTrue(sent.path("attributes").has("picture"));
    }

    @Test
    void userWithoutAttributesGetsThem() throws Exception {
        storedUser = "{\"id\":\"kc-1\"}";
        service.updateLocale("kc-1", "fr");
        assertEquals("fr", json.readTree(puts.get(0)).path("attributes").path("locale").path(0).asText());
    }

    @Test
    void refusedWriteIsReportedAsUnavailable() {
        storedUser = "{\"id\":\"kc-1\"}";
        putStatus = 400;
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class, () -> service.updateLocale("kc-1", "fr"));
    }

    @Test
    void unreachableKeycloakIsReportedAsUnavailable() {
        server.stop(0);
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class, () -> service.updateLocale("kc-1", "fr"));
    }
}
