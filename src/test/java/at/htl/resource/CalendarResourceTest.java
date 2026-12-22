package at.htl.resource;

import at.htl.TestBase;
import at.htl.location.Location;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.time.LocalDateTime;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class CalendarResourceTest extends TestBase {
    private static final String SETTINGS = "/api/calendar/subscription";
    @Inject EntityManager em;

    @Test
    void linkManagementRequiresAuthentication() {
        given().get(SETTINGS).then().statusCode(401);
        given().post(SETTINGS).then().statusCode(401);
        given().delete(SETTINGS).then().statusCode(401);
    }

    @Test
    @TestSecurity(user = "calendar-reader")
    void subscribedCalendarTracksCurrentMembershipAndPartyDetails() {
        long[] ids = QuarkusTransaction.requiringNew().call(() -> {
            User reader = user("calendar-reader");
            User host = user("calendar-host");
            Party hosted = party(reader, "Hosted party");
            party(host, "Unrelated private party");
            Party joined = party(host, "Joined, private; party");
            joined.getUsers().add(reader);
            return new long[]{hosted.getId(), joined.getId()};
        });

        long partyId = ids[1];
        given().get(SETTINGS).then().statusCode(200).body("active", is(false));
        String oldUrl = newFeed();
        given().get(SETTINGS).then().statusCode(200).body("active", is(true)).body("url", nullValue());
        String initial = given().get(oldUrl).then().statusCode(200).contentType("text/calendar")
                .header("Cache-Control", "no-store")
                .body(allOf(containsString("Hosted party"), containsString("Joined\\, private\\; party"),
                        containsString("DTSTART:20270120T170000Z"), not(containsString("Unrelated private party"))))
                .extract().asString();
        assertPartyLinks(initial, oldUrl, ids);

        QuarkusTransaction.requiringNew().run(() -> {
            Party party = em.find(Party.class, partyId);
            party.setTitle("Rescheduled party");
            party.setTime_start(party.getTime_start().plusHours(2));
        });
        String uid = "UID:party-" + partyId + "@localhost";
        String updated = given().get(oldUrl).then().statusCode(200)
                .body(allOf(containsString(uid), containsString("Rescheduled party"), containsString("DTSTART:20270120T190000Z")))
                .extract().asString();
        assertPartyLinks(updated, oldUrl, ids);

        QuarkusTransaction.requiringNew().run(() -> em.find(Party.class, partyId).getUsers().clear());
        given().get(oldUrl).then().statusCode(200).body(not(containsString(uid)));

        String newUrl = newFeed();
        given().get(oldUrl).then().statusCode(404);
        given().get(newUrl).then().statusCode(200).body(containsString("Hosted party"));
        given().delete(SETTINGS).then().statusCode(204);
        given().get(newUrl).then().statusCode(404);
    }

    private static void assertPartyLinks(String feed, String feedPath, long[] ids) {
        String token = feedPath.substring(feedPath.lastIndexOf('/') + 1, feedPath.length() - ".ics".length());
        String unfolded = feed.replace("\r\n ", "");
        assertFalse(unfolded.contains(token));
        String[] events = unfolded.split("BEGIN:VEVENT\r\n");
        assertEquals(ids.length + 1, events.length);
        for (long id : ids) {
            String uid = "UID:party-" + id + "@localhost";
            String event = java.util.Arrays.stream(events).filter(e -> e.startsWith(uid + "\r\n"))
                    .findFirst().orElseThrow();
            String link = "http://localhost:8080/advancedPartyInfos/advancedPartyInfos.html?id=" + id;
            assertTrue(event.contains("\r\nURL:" + link + "\r\n"));
            assertTrue(event.contains("\r\nDESCRIPTION:" + link + "\r\n"));
        }
    }

    private String newFeed() {
        String url = given().post(SETTINGS).then().statusCode(200)
                .header("Cache-Control", "no-store").extract().path("url");
        return URI.create(url).getPath();
    }

    private User user(String username) {
        User user = new User();
        user.setKeycloakId(username);
        user.setDistinctName(username);
        user.setDisplayName(username);
        user.setEmail(username + "@example.test");
        em.persist(user);
        return user;
    }

    private Party party(User host, String title) {
        Location location = new Location();
        location.setAddress("Party address");
        em.persist(location);
        Party party = new Party();
        party.setHost_user(host);
        party.setTitle(title);
        party.setLocation(location);
        party.setVisibility("PRIVATE");
        party.setTime_start(LocalDateTime.of(2027, 1, 20, 18, 0));
        em.persist(party);
        return party;
    }
}
