package at.htl.party;

import at.htl.TestBase;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** Host-selected party currency (party-discovery-and-management delta, design D13). */
@QuarkusTest
public class PartyCurrencyTest extends TestBase {

    @Inject
    EntityManager em;

    Long hostId;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        QuarkusTransaction.requiringNew().run(() -> {
            User host = new User();
            host.setUsername("currency-" + n);
            host.setDistinctName("currency_" + n);
            em.persist(host);
            hostId = host.getId();
        });
    }

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> at.htl.TestCleanup.removeUsers(em, List.of(hostId)));
    }

    private static String body(String title, Object fee, String currency) {
        // A fixed pattern: LocalDateTime.toString() drops ":00" seconds, which the API rejects.
        String start = LocalDateTime.now().plusDays(3).format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"));
        return "{\"title\":\"" + title + "\",\"time_start\":\"" + start + "\",\"latitude\":48.3,\"longitude\":14.3,"
                + "\"location_address\":\"Linz\",\"visibility\":\"PUBLIC\""
                + (fee == null ? "" : ",\"fee\":" + fee)
                + (currency == null ? "" : ",\"feeCurrency\":\"" + currency + "\"") + "}";
    }

    private ValidatableResponse create(String json) {
        return given().header("X-User-Id", hostId.toString()).contentType("application/json").body(json)
                .when().post("/api/parties").then();
    }

    private ValidatableResponse update(long id, String json) {
        return given().header("X-User-Id", hostId.toString()).contentType("application/json").body(json)
                .when().put("/api/parties/" + id).then();
    }

    private long createdId(String title, Object fee, String currency) {
        create(body(title, fee, currency)).statusCode(anyOf(is(200), is(201)));
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT p.id FROM Party p WHERE p.title = :t AND p.host_user.id = :h", Long.class)
                .setParameter("t", title).setParameter("h", hostId).getSingleResult());
    }

    private String storedCurrency(long id) {
        return QuarkusTransaction.requiringNew().call(() -> em.find(Party.class, id).getFeeCurrency());
    }

    @Test
    void hostCreatesAPartyInSwissFrancs() {
        long id = createdId("Fondue Night", 15, "CHF");
        assertEquals("CHF", storedCurrency(id));
        given().when().get("/api/parties/" + id).then().statusCode(200)
                .body("fee", is(15.0f)).body("feeCurrency", is("CHF"));
    }

    @Test
    void createWithoutCurrencyStoresEuro() {
        long id = createdId("Plain Party", 10, null);
        assertEquals("EUR", storedCurrency(id));
    }

    @Test
    void updateChangesTheCurrencyAndUpdateWithoutCurrencyKeepsIt() {
        long id = createdId("Swiss Party", 20, "CHF");
        update(id, body("Swiss Party", 25, null)).statusCode(200);
        assertEquals("CHF", storedCurrency(id), "a client without currency support keeps CHF");
        update(id, body("Swiss Party", 25, "USD")).statusCode(200);
        assertEquals("USD", storedCurrency(id));
    }

    @Test
    void invalidCurrenciesAreRejectedWithAFieldCodeAndStateIsKept() {
        long id = createdId("Valid Party", 5, "GBP");
        for (String code : List.of("XYZ", "eur1", "eur", "XAU", "DEM")) {
            create(body("Bad " + code, 5, code)).statusCode(400)
                    .body("fields.find { it.field == 'feeCurrency' }.code", is("valid_currency"));
            update(id, body("Valid Party", 5, code)).statusCode(400);
        }
        assertEquals("GBP", storedCurrency(id));
    }

    @Test
    void feesWithMoreDecimalsThanTheCurrencyAllowsAreRejected() {
        create(body("Yen Party", "500.5", "JPY")).statusCode(400)
                .body("fields.find { it.field == 'fee' }.code", is("fee_fits_currency"));
        create(body("Euro Party", "10.555", null)).statusCode(400)
                .body("fields.find { it.field == 'fee' }.code", is("fee_fits_currency"));
        long id = createdId("Whole Yen Party", 500, "JPY");
        assertEquals("JPY", storedCurrency(id));
        createdId("Dinar Party", "1.125", "KWD");
    }

    @Test
    void zeroFeeInAnyCurrencyIsFree() {
        long id = createdId("Free Dollar Party", 0, "USD");
        given().queryParam("free", true).queryParam("q", "Free Dollar Party")
                .when().get("/api/parties").then().statusCode(200)
                .body("id", hasItem((int) id));
    }

    @Test
    void existingPartiesDefaultToEuro() {
        Long id = QuarkusTransaction.requiringNew().call(() -> {
            at.htl.location.Location location = new at.htl.location.Location();
            location.setLatitude(48.3);
            location.setLongitude(14.3);
            location.setAddress("Linz");
            em.persist(location);
            Party party = new Party();
            party.setLocation(location);
            party.setTitle("Legacy Party");
            party.setFee(12.5);
            party.setHost_user(em.find(User.class, hostId));
            em.persist(party);
            return party.getId();
        });
        assertEquals("EUR", storedCurrency(id));
    }
}
