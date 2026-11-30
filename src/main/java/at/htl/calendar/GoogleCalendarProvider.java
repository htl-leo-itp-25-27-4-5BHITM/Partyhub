package at.htl.calendar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.quarkus.runtime.LaunchMode;
import io.quarkus.runtime.Startup;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

@Startup
@ApplicationScoped
class GoogleCalendarProvider {
    static final String CALLBACK = "/api/integrations/google-calendar/callback";
    static final String SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";

    @Inject GoogleCalendarConfig config;
    @Inject ObjectMapper json;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();

    private URI redirectUri;
    private SecretKeySpec encryptionKey;
    private ZoneId timeZone;
    private String authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
    private String tokenUrl = "https://oauth2.googleapis.com/token";
    private String eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

    @PostConstruct
    void configure() {
        if (!config.enabled()) return;
        redirectUri = URI.create(config.redirectUri());
        if (redirectUri.getHost() == null || redirectUri.getRawUserInfo() != null ||
                redirectUri.getRawQuery() != null || redirectUri.getRawFragment() != null ||
                !CALLBACK.equals(redirectUri.getPath()) ||
                !("https".equals(redirectUri.getScheme()) || localHttp(redirectUri))) {
            throw new IllegalArgumentException("Invalid Google Calendar callback URI");
        }
        if (config.clientId().filter(value -> !value.isBlank()).isEmpty() ||
                config.clientSecret().filter(value -> !value.isBlank()).isEmpty()) {
            throw new IllegalArgumentException("Google Calendar client ID and secret are required");
        }
        timeZone = ZoneId.of(config.timeZone());
        encryptionKey = CalendarSecrets.key(config.encryptionKey().orElseThrow());
        config.testProvider().ifPresent(origin -> {
            URI uri = URI.create(origin);
            if (LaunchMode.current() == LaunchMode.NORMAL || !localHttp(uri) ||
                    !uri.getRawPath().isEmpty() || uri.getRawUserInfo() != null ||
                    uri.getRawQuery() != null || uri.getRawFragment() != null) {
                throw new IllegalArgumentException("Calendar test provider requires a loopback origin in dev or test mode");
            }
            authorizeUrl = origin + "/authorize";
            tokenUrl = origin + "/token";
            eventsUrl = origin + "/events";
        });
    }

    URI redirectUri() {
        return redirectUri;
    }

    SecretKeySpec encryptionKey() {
        return encryptionKey;
    }

    ZoneId timeZone() {
        return timeZone;
    }

    private static boolean localHttp(URI uri) {
        return "http".equals(uri.getScheme()) &&
                ("localhost".equals(uri.getHost()) || "127.0.0.1".equals(uri.getHost()));
    }

    String authorizationUrl(String state, String verifier) {
        return authorizeUrl + "?" + form(Map.of(
                "client_id", config.clientId().orElseThrow(),
                "redirect_uri", redirectUri.toString(),
                "response_type", "code",
                "scope", SCOPE,
                "access_type", "offline",
                "prompt", "consent select_account",
                "state", state,
                "code_challenge", CalendarSecrets.challenge(verifier),
                "code_challenge_method", "S256"));
    }

    String exchange(String code, String verifier) throws IOException, InterruptedException, Rejected {
        JsonNode result = token(Map.of("grant_type", "authorization_code", "code", code,
                "code_verifier", verifier, "redirect_uri", redirectUri.toString()));
        if (!Arrays.asList(result.path("scope").asText().split("\\s+")).contains(SCOPE)) {
            throw new Rejected(false, false);
        }
        String refresh = result.path("refresh_token").asText();
        if (refresh.isBlank()) throw new Rejected(false, false);
        return refresh;
    }

    JsonNode refresh(String refreshToken) throws IOException, InterruptedException, Rejected {
        JsonNode result = token(Map.of("grant_type", "refresh_token", "refresh_token", refreshToken));
        if (result.path("access_token").asText().isBlank()) throw new Rejected(false, false);
        return result;
    }

    private JsonNode token(Map<String, String> fields) throws IOException, InterruptedException, Rejected {
        Map<String, String> body = new LinkedHashMap<>(fields);
        body.put("client_id", config.clientId().orElseThrow());
        body.put("client_secret", config.clientSecret().orElseThrow());
        HttpRequest request = HttpRequest.newBuilder(URI.create(tokenUrl))
                .timeout(Duration.ofSeconds(6))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form(body))).build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (isTransient(response.statusCode())) throw new Rejected(true, false);
        JsonNode result = json.readTree(response.body());
        if (response.statusCode() != 200 || result == null) {
            throw new Rejected(false, result != null && "invalid_grant".equals(result.path("error").asText()));
        }
        return result;
    }

    void insert(String accessToken, Map<String, Object> event) throws IOException, InterruptedException, Rejected {
        HttpRequest request = HttpRequest.newBuilder(URI.create(eventsUrl))
                .timeout(Duration.ofSeconds(6))
                .header("Authorization", "Bearer " + accessToken)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(event))).build();
        HttpResponse<Void> response = http.send(request, HttpResponse.BodyHandlers.discarding());
        int status = response.statusCode();
        if (status / 100 != 2 && status != 409) {
            throw new Rejected(isTransient(status) || status == 401 || status == 403, false);
        }
    }

    private static boolean isTransient(int status) {
        return status == 408 || status == 429 || status >= 500;
    }

    static String form(Map<String, String> fields) {
        return fields.entrySet().stream()
                .map(entry -> encode(entry.getKey()) + "=" + encode(entry.getValue()))
                .collect(Collectors.joining("&"));
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    static final class Rejected extends Exception {
        final boolean retryable;
        final boolean invalidGrant;

        Rejected(boolean retryable, boolean invalidGrant) {
            this.retryable = retryable;
            this.invalidGrant = invalidGrant;
        }
    }
}
