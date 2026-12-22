package at.htl.party;

import at.htl.TestCleanup;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.HashMap;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class PartyLanguageTest {
    @Inject EntityManager em;
    Long host;
    double latitude = 48.31121;
    String title = "Language Test " + System.nanoTime();

    @BeforeEach
    void setup() {
        host = QuarkusTransaction.requiringNew().call(() -> {
            User user = new User();
            user.setUsername("language-" + System.nanoTime());
            user.setDistinctName("language_" + System.nanoTime());
            em.persist(user);
            return user.getId();
        });
    }

    @AfterEach
    void cleanup() {
        QuarkusTransaction.requiringNew().run(() -> TestCleanup.removeUsers(em, List.of(host)));
    }

    private RequestSpecification write(String code, boolean privateParty) {
        var data = new HashMap<String, Object>();
        data.put("title", title);
        data.put("latitude", latitude);
        data.put("longitude", 14.3);
        data.put("location_address", "Linz");
        data.put("visibility", privateParty ? "PRIVATE" : "PUBLIC");
        data.put("time_start", "2099-01-01T10:00:00");
        if (code != null) data.put("contentLanguage", code);
        return given().header("X-User-Id", host).contentType("application/json").body(data);
    }

    private String create(String language) {
        latitude += 0.001; // TestCleanup removes each party together with its own location.
        return write(language, false).post("/api/parties").then().statusCode(201).extract().header("Location");
    }

    @Test
    void multipleLanguagesApplyBeforePaginationAndRespectVisibility() {
        create(null);
        create("de");
        create("en");
        create("mul");
        latitude += 0.001;
        String privateUrl = write("de", true).post("/api/parties").then().statusCode(201).extract().header("Location");
        given().queryParam("q", title).get("/api/parties").then().statusCode(200)
                .body("contentLanguage", contains("und", "de", "en", "mul"));
        given().queryParam("q", title).queryParam("language", "de", "en").queryParam("limit", 1)
                .queryParam("offset", 1).get("/api/parties").then().statusCode(200)
                .body("contentLanguage", contains("en"));
        given().queryParam("q", title).queryParam("language", "und", "de").get("/api/parties")
                .then().statusCode(200).body("contentLanguage", contains("und", "de"));
        given().header("X-User-Id", host).get(privateUrl).then().statusCode(200).body("contentLanguage", is("de"));
    }

    @Test
    void updatesPreserveOmittedLabelsAndRejectInvalidInput() {
        String url = create("de");
        write(null, false).put(url).then().statusCode(200);
        given().get(url).then().statusCode(200).body("contentLanguage", is("de"));
        write("mul", false).put(url).then().statusCode(200);
        for (String code : List.of("xx", "de,en", "DE", "en'")) {
            write(code, false).post("/api/parties").then().statusCode(400);
            write(code, false).put(url).then().statusCode(400);
            given().queryParam("language", "de", code).get("/api/parties").then().statusCode(400);
        }
        given().get(url).then().statusCode(200).body("contentLanguage", is("mul"));
        write("und", false).put(url).then().statusCode(200);
        given().get(url).then().statusCode(200).body("contentLanguage", is("und"));
    }

    @Test
    void migrationLeavesLegacyContentUnclassified() throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:partyLanguage;MODE=PostgreSQL");
             var statement = connection.createStatement()) {
            statement.execute("create table party (id int primary key)");
            statement.execute("insert into party values (1)");
            statement.execute(Files.readString(Path.of("src/main/resources/db/migration/V35__party_content_language.sql")));
            try (var rows = statement.executeQuery("select content_language from party")) {
                assertTrue(rows.next());
                assertEquals("und", rows.getString(1));
            }
        }
    }
}
