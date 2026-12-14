package at.htl.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

/**
 * Keycloak account operations. E-mail changes use the dedicated
 * "partyhub-backend-admin" service account (client credentials, manage-users only).
 */
@ApplicationScoped
public class KeycloakAccountService {

    /** Keycloak could not be reached or refused the call; the caller keeps its state unchanged. */
    public static class KeycloakUnavailableException extends RuntimeException {
        public KeycloakUnavailableException(String message) {
            super(message);
        }
    }

    @Inject
    Logger logger;

    @Inject
    ObjectMapper objectMapper;

    @ConfigProperty(name = "partyhub.keycloak.issuer")
    String issuer;

    @ConfigProperty(name = "partyhub.keycloak.admin.client-id")
    String clientId;

    @ConfigProperty(name = "partyhub.keycloak.admin.client-secret")
    java.util.Optional<String> clientSecret;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    /** True if a Keycloak account other than {@code ownKeycloakId} uses this e-mail address. */
    public boolean emailUsedByOtherAccount(String email, String ownKeycloakId) {
        String url = adminUrl() + "/users?exact=true&briefRepresentation=true&email="
                + URLEncoder.encode(email, StandardCharsets.UTF_8);
        JsonNode users = send(HttpRequest.newBuilder(URI.create(url)).GET(), "search users by e-mail");
        for (JsonNode user : users) {
            if (!user.path("id").asText().equals(ownKeycloakId)) {
                return true;
            }
        }
        return false;
    }

    /** Reads the authenticated user's own provider links using their existing access token. */
    public boolean registeredWithGoogle(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) {
            throw new KeycloakUnavailableException("Missing Keycloak access token");
        }
        try {
            HttpResponse<String> response = http.send(HttpRequest.newBuilder(
                            URI.create(issuer + "/account/linked-accounts?linked=true"))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Accept", "application/json")
                    .timeout(Duration.ofSeconds(10)).GET().build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                logger.warnf("Keycloak registration provider lookup failed with HTTP %d", response.statusCode());
                throw new KeycloakUnavailableException("Keycloak refused registration provider lookup");
            }
            JsonNode identities = objectMapper.readTree(response.body());
            if (identities == null || !identities.isArray()) {
                throw new KeycloakUnavailableException("Invalid registration provider response");
            }
            for (JsonNode identity : identities) {
                if ("google-register".equals(identity.path("providerAlias").asText())
                        && identity.path("connected").asBoolean()) {
                    return true;
                }
            }
            return false;
        } catch (IOException e) {
            throw new KeycloakUnavailableException("Keycloak registration provider lookup failed");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new KeycloakUnavailableException("Keycloak registration provider lookup interrupted");
        }
    }

    /** Sets the account's e-mail and marks it verified, since the user just confirmed the link. */
    public void updateEmail(String keycloakId, String email) {
        try {
            String body = objectMapper.writeValueAsString(Map.of("email", email, "emailVerified", true));
            send(HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + keycloakId))
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(body)), "update e-mail");
        } catch (IOException e) {
            throw new KeycloakUnavailableException("Could not build Keycloak request");
        }
    }

    /** Enables or disables the Keycloak account, e.g. for a permanent suspension and when it is lifted. */
    public void setEnabled(String keycloakId, boolean enabled) {
        try {
            String body = objectMapper.writeValueAsString(Map.of("enabled", enabled));
            send(HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + keycloakId))
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(body)), enabled ? "enable account" : "disable account");
        } catch (IOException e) {
            throw new KeycloakUnavailableException("Could not build Keycloak request");
        }
    }

    /**
     * Sets the account's `locale` attribute (Keycloak code, e.g. "no"), or removes it for null
     * ("Automatic"). Reads the full user first and writes it back with only that attribute changed,
     * so other attributes and profile fields stay as they are. Does nothing if the value already matches.
     */
    public void updateLocale(String keycloakId, String keycloakLocale) {
        String userUrl = adminUrl() + "/users/" + keycloakId;
        JsonNode user = send(HttpRequest.newBuilder(URI.create(userUrl)).GET(), "read user for locale");
        if (!(user instanceof com.fasterxml.jackson.databind.node.ObjectNode representation)) {
            throw new KeycloakUnavailableException("Invalid Keycloak user representation");
        }
        JsonNode current = representation.path("attributes").path("locale").path(0);
        String stored = current.isMissingNode() || current.isNull() ? null : current.asText();
        if (java.util.Objects.equals(stored, keycloakLocale)) {
            return;
        }
        com.fasterxml.jackson.databind.node.ObjectNode attributes = representation.has("attributes")
                && representation.get("attributes").isObject()
                ? (com.fasterxml.jackson.databind.node.ObjectNode) representation.get("attributes")
                : representation.putObject("attributes");
        if (keycloakLocale == null) {
            attributes.remove("locale");
        } else {
            attributes.putArray("locale").add(keycloakLocale);
        }
        try {
            send(HttpRequest.newBuilder(URI.create(userUrl))
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(representation))),
                    "update locale");
        } catch (IOException e) {
            throw new KeycloakUnavailableException("Could not build Keycloak request");
        }
    }

    /** Ends every session of the account, so no refresh token keeps it signed in. */
    public void logoutSessions(String keycloakId) {
        send(HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + keycloakId + "/logout"))
                .POST(HttpRequest.BodyPublishers.noBody()), "end sessions");
    }

    /** Keycloak's own "forgot password" page, used as the target of "This wasn't me" links. */
    public String passwordResetUrl() {
        return issuer + "/login-actions/reset-credentials?client_id=frontend";
    }

    public void deleteIdentity(String subject) {
        if (!subject.matches("[a-zA-Z0-9_-]+")) throw new IllegalArgumentException("Invalid subject");
        send(HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + subject)).DELETE(), "delete identity", true);
    }

    private String adminUrl() {
        // https://host/keycloak/realms/partyhub -> https://host/keycloak/admin/realms/partyhub
        int realms = issuer.lastIndexOf("/realms/");
        return issuer.substring(0, realms) + "/admin" + issuer.substring(realms);
    }

    private JsonNode send(HttpRequest.Builder request, String action) {
        return send(request, action, false);
    }

    private JsonNode send(HttpRequest.Builder request, String action, boolean allowMissing) {
        try {
            HttpResponse<String> response = http.send(
                    request.header("Authorization", "Bearer " + serviceAccountToken())
                            .timeout(Duration.ofSeconds(10)).build(),
                    HttpResponse.BodyHandlers.ofString());
            if (allowMissing && response.statusCode() == 404) return objectMapper.createObjectNode();
            if (response.statusCode() >= 300) {
                logger.warnf("Keycloak admin call '%s' failed with HTTP %d", action, response.statusCode());
                throw new KeycloakUnavailableException("Keycloak refused: " + action);
            }
            return response.body() == null || response.body().isBlank()
                    ? objectMapper.createObjectNode() : objectMapper.readTree(response.body());
        } catch (IOException e) {
            logger.warnf("Keycloak admin call '%s' failed: %s", action, e.getMessage());
            throw new KeycloakUnavailableException("Keycloak unreachable: " + action);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new KeycloakUnavailableException("Interrupted: " + action);
        }
    }

    private String serviceAccountToken() throws IOException, InterruptedException {
        String secret = clientSecret.filter(value -> !value.isBlank())
                .orElseThrow(() -> new KeycloakUnavailableException("Keycloak admin client secret is not configured"));
        String form = "grant_type=client_credentials&client_id=" + URLEncoder.encode(clientId, StandardCharsets.UTF_8)
                + "&client_secret=" + URLEncoder.encode(secret, StandardCharsets.UTF_8);
        HttpResponse<String> response = http.send(HttpRequest.newBuilder(URI.create(issuer + "/protocol/openid-connect/token"))
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .timeout(Duration.ofSeconds(10))
                        .POST(HttpRequest.BodyPublishers.ofString(form)).build(),
                HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            logger.warnf("Keycloak service-account login failed with HTTP %d", response.statusCode());
            throw new KeycloakUnavailableException("Keycloak service-account login failed");
        }
        return objectMapper.readTree(response.body()).path("access_token").asText();
    }
}
