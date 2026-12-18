package at.htl.settings;

import at.htl.TestBase;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;

/** Language & Region API and post-login reconciliation (locale-sync spec). Uses i18n/test-registry.json. */
@QuarkusTest
public class LanguageRegionResourceTest extends TestBase {

    @Inject
    EntityManager em;

    KeycloakAccountService keycloak;
    TokenLocale tokenLocale;
    final List<Long> created = new ArrayList<>();
    Long userId;
    String keycloakId;

    @BeforeEach
    void setUp() {
        keycloak = Mockito.mock(KeycloakAccountService.class);
        QuarkusMock.installMockForType(keycloak, KeycloakAccountService.class);
        tokenLocale = Mockito.mock(TokenLocale.class);
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.empty());
        QuarkusMock.installMockForType(tokenLocale, TokenLocale.class);
        userId = persistUser(true);
    }

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> at.htl.TestCleanup.removeUsers(em, created));
        created.clear();
    }

    private Long persistUser(boolean withKeycloakId) {
        long n = System.nanoTime();
        Long[] id = new Long[1];
        QuarkusTransaction.requiringNew().run(() -> {
            User user = new User();
            user.setUsername("lang-" + n);
            user.setDistinctName("lang_" + n);
            if (withKeycloakId) {
                keycloakId = "kc-lang-" + n;
                user.setKeycloakId(keycloakId);
            }
            em.persist(user);
            id[0] = user.getId();
        });
        created.add(id[0]);
        return id[0];
    }

    private io.restassured.response.ValidatableResponse put(String body) {
        return given().header("X-User-Id", userId.toString()).contentType("application/json").body(body)
                .when().put("/api/me/settings/language-region").then();
    }

    private io.restassured.response.ValidatableResponse sync(String body) {
        return given().header("X-User-Id", userId.toString()).contentType("application/json").body(body)
                .when().post("/api/me/settings/language-region/sync").then();
    }

    private UserSettings stored() {
        return QuarkusTransaction.requiringNew().call(() -> em.find(UserSettings.class, userId));
    }

    private void store(String locale) {
        QuarkusTransaction.requiringNew().run(() -> {
            UserSettings settings = em.find(UserSettings.class, userId);
            if (settings == null) {
                settings = new UserSettings(userId);
                em.persist(settings);
            }
            settings.setLocale(locale);
        });
    }

    // --- GET / PUT --------------------------------------------------------------------------------

    @Test
    void defaultsAreAutomatic() {
        given().header("X-User-Id", userId.toString()).when().get("/api/me/settings/language-region")
                .then().statusCode(200)
                .body("locale", nullValue()).body("formatRegion", nullValue()).body("dateFormat", nullValue())
                .body("timeFormat", nullValue()).body("numberRegion", nullValue()).body("weekStart", nullValue());
    }

    @Test
    void ownPreferencesAreStoredReadBackAndNotShared() {
        put("{\"locale\":\"de\",\"formatRegion\":\"AT\",\"dateFormat\":\"ISO\",\"timeFormat\":\"H24\","
                + "\"numberRegion\":\"CH\",\"weekStart\":\"MON\"}")
                .statusCode(200).body("locale", is("de")).body("formatRegion", is("AT"));

        given().header("X-User-Id", userId.toString()).when().get("/api/me/settings/language-region")
                .then().statusCode(200).body("locale", is("de")).body("dateFormat", is("ISO"))
                .body("timeFormat", is("H24")).body("numberRegion", is("CH")).body("weekStart", is("MON"));

        Long other = persistUser(false);
        given().header("X-User-Id", other.toString()).when().get("/api/me/settings/language-region")
                .then().statusCode(200).body("locale", nullValue());
    }

    @Test
    void unsupportedAndIncompleteLanguagesAreRejectedWithAStableCode() {
        put("{\"locale\":\"it\"}").statusCode(200);
        Mockito.clearInvocations(keycloak);

        for (String locale : List.of("xx", "ko", "../../admin", "DE", "und", "mul")) {
            put("{\"locale\":\"" + locale + "\"}")
                    .statusCode(400)
                    .body("error", is("invalid_input")).body("code", is("invalid_input"))
                    .body("fields.field", hasItem("locale")).body("fields.code", hasItem("supported_locale"))
                    .body(not(containsString(locale)));
        }
        assertEquals("it", stored().getLocale());
        Mockito.verifyNoInteractions(keycloak);
    }

    @Test
    void invalidRegionsAndFormatsAreRejected() {
        put("{\"formatRegion\":\"aut\"}").statusCode(400).body("fields.code", hasItem("pattern"));
        put("{\"numberRegion\":\"<b>\"}").statusCode(400).body("fields.field", hasItem("numberRegion"));
        put("{\"dateFormat\":\"YMD\"}").statusCode(400).body("code", is("invalid_input"));
        put("{\"weekStart\":\"FRI\"}").statusCode(400);
        assertNull(stored());
    }

    @Test
    void themeUpdateDoesNotClearLanguageFields() {
        put("{\"locale\":\"fr\",\"timeFormat\":\"H12\"}").statusCode(200);
        given().header("X-User-Id", userId.toString()).contentType("application/json").body("{\"theme\":\"DARK\"}")
                .when().put("/api/me/settings").then().statusCode(200).body("theme", is("DARK"));
        UserSettings settings = stored();
        assertEquals("fr", settings.getLocale());
        assertEquals(TimeFormat.H12, settings.getTimeFormat());
        assertEquals(Theme.DARK, settings.getTheme());
    }

    @Test
    void savedLanguageIsMirroredToKeycloakWithItsKeycloakCode() {
        put("{\"locale\":\"nb\"}").statusCode(200);
        Mockito.verify(keycloak).updateLocale(keycloakId, "no");
        put("{\"locale\":null}").statusCode(200);
        Mockito.verify(keycloak).updateLocale(keycloakId, null);
    }

    @Test
    void keycloakFailureKeepsTheAccountValue() {
        Mockito.doThrow(new KeycloakAccountService.KeycloakUnavailableException("down"))
                .when(keycloak).updateLocale(anyString(), any());
        put("{\"locale\":\"it\"}").statusCode(200).body("locale", is("it"));
        assertEquals("it", stored().getLocale());
    }

    @Test
    void accountsWithoutKeycloakLinkAreNotMirrored() {
        userId = persistUser(false);
        put("{\"locale\":\"de\"}").statusCode(200);
        Mockito.verifyNoInteractions(keycloak);
    }

    @Test
    void aStoredLanguageThatIsNoLongerCompleteReadsAsAutomatic() {
        store("ko");
        given().header("X-User-Id", userId.toString()).when().get("/api/me/settings/language-region")
                .then().statusCode(200).body("locale", nullValue());
    }

    // --- Post-login reconciliation -----------------------------------------------------------------

    @Test
    void storedLanguageWinsOverALoginPageChoiceAndResetsKeycloak() {
        store("it");
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.of("de"));
        sync("{}").statusCode(200).body("locale", is("it"));
        assertEquals("it", stored().getLocale());
        Mockito.verify(keycloak, Mockito.times(1)).updateLocale(keycloakId, "it");
    }

    @Test
    void matchingClaimCausesNoKeycloakWrite() {
        store("fr");
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.of("fr"));
        sync("{\"guestLocale\":\"es\"}").statusCode(200).body("locale", is("fr"));
        Mockito.verifyNoInteractions(keycloak);
    }

    @Test
    void loginPageChoiceIsAdoptedWithoutStoredLanguage() {
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.of("de"));
        sync("{\"guestLocale\":\"es\"}").statusCode(200).body("locale", is("de"));
        assertEquals("de", stored().getLocale());
        Mockito.verifyNoInteractions(keycloak);
    }

    @Test
    void keycloakCodesInTheClaimMapToAppCodes() {
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.of("no"));
        sync("{}").statusCode(200).body("locale", is("nb"));
    }

    @Test
    void guestChoiceIsAdoptedAndMirroredWithoutStoredLanguageOrClaim() {
        sync("{\"guestLocale\":\"es\"}").statusCode(200).body("locale", is("es"));
        assertEquals("es", stored().getLocale());
        Mockito.verify(keycloak).updateLocale(keycloakId, "es");
    }

    @Test
    void guestChoiceIsIgnoredWhenTheAccountHasALanguage() {
        store("de");
        sync("{\"guestLocale\":\"es\"}").statusCode(200).body("locale", is("de"));
        assertEquals("de", stored().getLocale());
        // No claim: Keycloak lacks the language, so it is mirrored (repairs an earlier failed mirror).
        Mockito.verify(keycloak).updateLocale(keycloakId, "de");
    }

    @Test
    void incompleteClaimsAndInvalidGuestValuesAreIgnored() {
        Mockito.when(tokenLocale.keycloakCode()).thenReturn(Optional.of("ko"));
        sync("{\"guestLocale\":\"../../admin\"}").statusCode(200).body("locale", nullValue());
        assertNull(stored());
        Mockito.verifyNoInteractions(keycloak);
        sync("{\"guestLocale\":\"" + "x".repeat(40) + "\"}").statusCode(400);
    }

    @Test
    void syncRequiresAuthentication() {
        given().contentType("application/json").body("{}")
                .when().post("/api/me/settings/language-region/sync").then().statusCode(401);
        given().contentType("application/json").body("{\"locale\":\"de\"}")
                .when().put("/api/me/settings/language-region").then().statusCode(401);
    }
}
