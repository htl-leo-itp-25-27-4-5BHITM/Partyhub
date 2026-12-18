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

class KeycloakDeletionTest {
    private final KeycloakAccountService service = new KeycloakAccountService();
    private HttpServer server;
    private volatile int accountStatus = 401;
    private volatile int deleteStatus = 404;
    private volatile boolean manage;
    private volatile int tokenRequests;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            int status = 200;
            String body = "{}";
            switch (exchange.getRequestURI().getPath()) {
                case "/realms/test/account/linked-accounts" -> status = accountStatus;
                case "/realms/test/protocol/openid-connect/token" -> {
                    tokenRequests++;
                    body = "{\"access_token\":\"service-token\"}";
                }
                case "/admin/realms/test/users/actor/federated-identity" -> {
                    if (!"Bearer service-token".equals(exchange.getRequestHeaders().getFirst("Authorization"))) {
                        status = 403;
                    }
                    body = "[{\"identityProvider\":\"google-register\"}]";
                }
                case "/admin/realms/test/users/actor" -> {
                    if ("DELETE".equals(exchange.getRequestMethod())) status = deleteStatus;
                    else body = "{\"id\":\"actor\",\"access\":{\"manage\":" + manage + "}}";
                }
                default -> status = 400;
            }
            byte[] data = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, data.length);
            exchange.getResponseBody().write(data);
            exchange.close();
        });
        server.start();
        service.issuer = "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/test";
        service.clientId = "backend";
        service.clientSecret = Optional.of("secret");
        service.objectMapper = new ObjectMapper();
        service.logger = Logger.getLogger(getClass());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void onlyAccountAccessDenialsFallBackToTheAuthenticatedSubject() {
        assertTrue(service.registeredWithGoogle("user-token", "actor"));
        accountStatus = 403;
        assertTrue(service.registeredWithGoogle("user-token", "actor"));
        accountStatus = 503;
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class,
                () -> service.registeredWithGoogle("user-token", "actor"));
        assertEquals(2, tokenRequests);
    }

    @Test
    void insufficientAccessFailsBeforeDeletionAndMissingIdentityIsIdempotent() {
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class,
                () -> service.requireDeletionAccess("actor"));
        manage = true;
        service.requireDeletionAccess("actor");
        service.deleteIdentity("actor");
        deleteStatus = 403;
        assertThrows(KeycloakAccountService.KeycloakUnavailableException.class,
                () -> service.deleteIdentity("actor"));
    }
}
