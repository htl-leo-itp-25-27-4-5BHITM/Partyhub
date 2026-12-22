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

    boolean googleManaged(String subject) {
        if (subject == null || !subject.matches("[a-zA-Z0-9_-]+")) {
            throw new KeycloakUnavailableException("Missing or invalid account subject");
        }
        String linksUrl = adminUrl() + "/users/" + pathSegment(subject) + "/federated-identity";
        JsonNode links = send(HttpRequest.newBuilder(URI.create(linksUrl)).GET(), "read linked identities");
        if (!links.isArray()) throw new KeycloakUnavailableException("Invalid linked identities");
        boolean googleManaged = false;
        for (JsonNode link : links) {
            switch (link.path("identityProvider").asText("")) {
                case "google-register" -> googleManaged = true;
                case "google" -> { /* Sign-in link alone does not determine registration. */ }
                default -> throw new KeycloakUnavailableException("Unknown identity provider");
            }
        }
        return googleManaged;
    }

    /** Reads the authenticated user's own provider links using their existing access token. */
    public boolean registeredWithGoogle(String accessToken, String subject) {
        if (accessToken == null || accessToken.isBlank()) {
            throw new KeycloakUnavailableException("Missing Keycloak access token");
        }
        try {
            HttpResponse<String> response = http.send(HttpRequest.newBuilder(
                            URI.create(issuer + "/account/linked-accounts?linked=true"))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Accept", "application/json")
                    .timeout(Duration.ofSeconds(10)).GET().build(), HttpResponse.BodyHandlers.ofString());
            // Imported users may lack the account audience. The subject comes from the
            // verified PartyHub principal, never from a request parameter or profile field.
            if (response.statusCode() == 401 || response.statusCode() == 403) {
                return googleManaged(subject);
            }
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

    /** A sign-in link (google) can belong to a local account. Only google-register owns the address. */
    public record AccountCapabilities(boolean googleManaged, boolean canChangePassword) {
        @com.fasterxml.jackson.annotation.JsonProperty
        public boolean canChangeEmail() {
            return !googleManaged && canChangePassword;
        }
    }

    /** Also usable at confirmation time, when the only authority is the request owner's stored subject. */
    public AccountCapabilities capabilities(String subject) {
        boolean googleManaged = googleManaged(subject);
        JsonNode credentials = send(HttpRequest.newBuilder(URI.create(credentialsUrl(subject))).GET(), "read credentials");
        if (!credentials.isArray()) throw new KeycloakUnavailableException("Invalid credentials");
        boolean password = false;
        for (JsonNode credential : credentials) {
            if (!credential.path("type").isTextual()) throw new KeycloakUnavailableException("Invalid credential");
            if ("password".equals(credential.path("type").asText())) password = true;
        }
        return new AccountCapabilities(googleManaged, password);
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

    /** One signed-in browser of an account. Device data comes from the browser's User-Agent. */
    public record AccountSession(String id, String device, String os, String browser, String ipAddress,
                                 java.time.Instant startedAt, java.time.Instant lastAccessAt, boolean current) {}

    /** A registered authenticator app; never contains its secret. */
    public record Authenticator(String id, String name, java.time.Instant createdAt) {}

    /** The sessions of the account that owns {@code accessToken}, current one first, then the latest activity. */
    public java.util.List<AccountSession> sessions(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) {
            throw new KeycloakUnavailableException("Missing Keycloak access token");
        }
        JsonNode devices = sendAs(accessToken, HttpRequest.newBuilder(URI.create(issuer + "/account/sessions/devices"))
                .header("Accept", "application/json").GET(), "list sessions");
        java.util.List<AccountSession> result = new java.util.ArrayList<>();
        for (JsonNode device : devices) {
            for (JsonNode session : device.path("sessions")) {
                result.add(new AccountSession(session.path("id").asText(), known(device.path("device")), known(device.path("os")),
                        known(session.path("browser")), known(session.path("ipAddress")),
                        java.time.Instant.ofEpochSecond(session.path("started").asLong()),
                        java.time.Instant.ofEpochSecond(session.path("lastAccess").asLong()),
                        session.path("current").asBoolean()));
            }
        }
        result.sort(java.util.Comparator.comparing(AccountSession::current).thenComparing(AccountSession::lastAccessAt).reversed());
        return result;
    }

    /** Ends one session. The caller checks that it belongs to the acting account. */
    public void endSession(String sessionId) {
        send(HttpRequest.newBuilder(URI.create(adminUrl() + "/sessions/" + pathSegment(sessionId))).DELETE(), "end session");
    }

    /** The account's authenticator apps, oldest first. */
    public java.util.List<Authenticator> authenticators(String keycloakId) {
        JsonNode credentials = send(HttpRequest.newBuilder(URI.create(credentialsUrl(keycloakId))).GET(), "list credentials");
        java.util.List<Authenticator> result = new java.util.ArrayList<>();
        for (JsonNode credential : credentials) {
            if ("otp".equals(credential.path("type").asText())) {
                result.add(new Authenticator(credential.path("id").asText(), known(credential.path("userLabel")),
                        java.time.Instant.ofEpochMilli(credential.path("createdDate").asLong())));
            }
        }
        result.sort(java.util.Comparator.comparing(Authenticator::createdAt));
        return result;
    }

    /** Removes one credential. The caller checks that it is an authenticator of the acting account. */
    public void removeCredential(String keycloakId, String credentialId) {
        send(HttpRequest.newBuilder(URI.create(credentialsUrl(keycloakId) + "/" + pathSegment(credentialId))).DELETE(),
                "remove credential");
    }

    private String credentialsUrl(String keycloakId) {
        return adminUrl() + "/users/" + pathSegment(keycloakId) + "/credentials";
    }

    private static String pathSegment(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** Null for values Keycloak does not know. */
    private static String known(JsonNode value) {
        String text = value.asText("").strip();
        return text.isEmpty() || "Other".equals(text) || "Unknown".equals(text) ? null : text;
    }

    /** Keycloak's own "forgot password" page, used as the target of "This wasn't me" links. */
    public String passwordResetUrl() {
        return issuer + "/login-actions/reset-credentials?client_id=frontend";
    }

    /** Check the configured service account before committing irreversible local changes. */
    public void requireDeletionAccess(String subject) {
        if (!subject.matches("[a-zA-Z0-9_-]+")) throw new IllegalArgumentException("Invalid subject");
        JsonNode user = send(HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + subject)).GET(),
                "check identity deletion access");
        if (!subject.equals(user.path("id").asText()) || !user.path("access").path("manage").asBoolean()) {
            throw new KeycloakUnavailableException("Identity management unavailable");
        }
    }

    public void deleteIdentity(String subject) {
        if (!subject.matches("[a-zA-Z0-9_-]+")) throw new IllegalArgumentException("Invalid subject");
        sendAs(null, HttpRequest.newBuilder(URI.create(adminUrl() + "/users/" + subject)).DELETE(), "delete identity", true);
    }

    private String adminUrl() {
        // https://host/keycloak/realms/partyhub -> https://host/keycloak/admin/realms/partyhub
        int realms = issuer.lastIndexOf("/realms/");
        return issuer.substring(0, realms) + "/admin" + issuer.substring(realms);
    }

    private JsonNode send(HttpRequest.Builder request, String action) {
        return sendAs(null, request, action);
    }

    /** Calls Keycloak with the given user token, or as the service account when it is null. */
    private JsonNode sendAs(String userToken, HttpRequest.Builder request, String action) {
        return sendAs(userToken, request, action, false);
    }

    private JsonNode sendAs(String userToken, HttpRequest.Builder request, String action, boolean allowMissing) {
        try {
            HttpResponse<String> response = http.send(
                    request.header("Authorization", "Bearer " + (userToken != null ? userToken : serviceAccountToken()))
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
