package at.htl.i18n;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The locale registry (META-INF/resources/i18n/registry.json), shared with the browser app and the
 * Keycloak generator. Account and app languages must be complete. Invitation previews also support partial catalogs.
 */
@ApplicationScoped
public class LocaleRegistry {

    public record Language(String code, String keycloakCode, String dir, boolean complete) {
    }

    @Inject
    ObjectMapper objectMapper;

    @ConfigProperty(name = "partyhub.i18n.registry-path", defaultValue = "META-INF/resources/i18n/registry.json")
    String registryPath;

    private String defaultLocale = "en";
    private Map<String, Language> byCode = Map.of();
    private Map<String, Language> byKeycloakCode = Map.of();

    @PostConstruct
    void load() {
        try (InputStream in = Thread.currentThread().getContextClassLoader().getResourceAsStream(registryPath)) {
            if (in == null) {
                throw new IllegalStateException("Locale registry not found on the classpath: " + registryPath);
            }
            load(objectMapper.readTree(in));
        } catch (IOException e) {
            throw new UncheckedIOException("Locale registry is not valid JSON: " + registryPath, e);
        }
    }

    void load(JsonNode registry) {
        Map<String, Language> codes = new LinkedHashMap<>();
        Map<String, Language> keycloak = new LinkedHashMap<>();
        for (JsonNode entry : registry.path("languages")) {
            String code = entry.path("code").asText();
            String keycloakCode = entry.hasNonNull("keycloak") ? entry.path("keycloak").asText() : code;
            Language language = new Language(code, keycloakCode, entry.path("dir").asText("ltr"),
                    "complete".equals(entry.path("status").asText()));
            codes.put(code, language);
            keycloak.put(keycloakCode, language);
        }
        this.defaultLocale = registry.path("defaultLocale").asText("en");
        this.byCode = Map.copyOf(codes);
        this.byKeycloakCode = Map.copyOf(keycloak);
    }

    public List<Language> registeredLanguages() {
        return List.copyOf(byCode.values());
    }

    /** The complete language with exactly this app code, if any. */
    public Optional<Language> complete(String code) {
        return Optional.ofNullable(code).map(byCode::get).filter(Language::complete);
    }

    public boolean isComplete(String code) {
        return complete(code).isPresent();
    }

    /** The complete language for a Keycloak locale code (e.g. "no" -> nb), e.g. from the token's locale claim. */
    public Optional<Language> completeByKeycloakCode(String keycloakCode) {
        return Optional.ofNullable(keycloakCode).map(byKeycloakCode::get).filter(Language::complete);
    }

    public List<Language> completeLanguages() {
        return byCode.values().stream().filter(Language::complete).toList();
    }

    public String defaultLocale() {
        return defaultLocale;
    }
}
