package at.htl.i18n;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class LocaleRegistryTest {

    private static LocaleRegistry load(InputStream in) throws Exception {
        LocaleRegistry registry = new LocaleRegistry();
        registry.load(new ObjectMapper().readTree(in));
        return registry;
    }

    @Test
    void realRegistryOnlyAcceptsCompleteLanguages() throws Exception {
        Path file = Path.of("src/main/resources/META-INF/resources/i18n/registry.json");
        try (InputStream in = Files.newInputStream(file)) {
            LocaleRegistry registry = load(in);
            assertTrue(registry.isComplete("en"));
            for (JsonNode language : new ObjectMapper().readTree(file.toFile()).get("languages")) {
                String code = language.get("code").asText();
                assertEquals("complete".equals(language.get("status").asText()), registry.isComplete(code), code);
            }
            assertFalse(registry.isComplete("xx"));
            assertFalse(registry.isComplete(null));
            assertEquals("en", registry.defaultLocale());
        }
    }

    @Test
    void keycloakCodesMapBothWays() throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/i18n/test-registry.json")) {
            LocaleRegistry registry = load(in);
            assertEquals("no", registry.complete("nb").orElseThrow().keycloakCode());
            assertEquals("nb", registry.completeByKeycloakCode("no").orElseThrow().code());
            assertEquals("zh-Hans", registry.completeByKeycloakCode("zh-CN").orElseThrow().code());
            assertTrue(registry.completeByKeycloakCode("ko").isEmpty(), "incomplete");
            assertTrue(registry.completeByKeycloakCode("nb").isEmpty(), "app code is not a Keycloak code");
        }
    }

    @Test
    void malformedAndCaseVariantValuesAreRejected() throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/i18n/test-registry.json")) {
            LocaleRegistry registry = load(in);
            for (String value : new String[]{"DE", "de-AT", "../../admin", "", " de", "zh-hans"}) {
                assertFalse(registry.isComplete(value), value);
            }
            assertFalse(registry.isComplete("ko"));
        }
    }
}
