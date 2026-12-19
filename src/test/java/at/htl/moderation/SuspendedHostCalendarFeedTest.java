package at.htl.moderation;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.location.Location;
import at.htl.party.Party;
import at.htl.report.ReportCategory;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

/** A suspended host's parties are hidden from everyone else, the calendar feed included. */
@QuarkusTest
class SuspendedHostCalendarFeedTest extends TestBase {

    @Inject
    EntityManager em;

    Long guestId;
    Long hostId;

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> {
            List<Long> ids = List.of(guestId, hostId);
            em.createQuery("DELETE FROM UserSuspension s WHERE s.user.id IN :ids").setParameter("ids", ids).executeUpdate();
            em.createQuery("DELETE FROM CalendarSubscription c WHERE c.userId IN :ids").setParameter("ids", ids).executeUpdate();
            TestCleanup.removeUsers(em, ids);
        });
    }

    @Test
    void suspendedHostsPartiesLeaveTheGuestsFeedButStayInTheHostsOwn() {
        QuarkusTransaction.requiringNew().run(() -> {
            User guest = user("feed-guest");
            User host = user("feed-host");
            party(guest, "Guest's own party");
            Party joined = party(host, "Party of a suspended host");
            joined.getUsers().add(guest);
            guestId = guest.getId();
            hostId = host.getId();
        });
        String guestFeed = newFeed(guestId);
        String hostFeed = newFeed(hostId);
        given().get(guestFeed).then().statusCode(200)
                .body(allOf(containsString("Guest's own party"), containsString("Party of a suspended host")));

        QuarkusTransaction.requiringNew().run(() -> em.persist(new UserSuspension(em.find(User.class, hostId),
                LocalDateTime.now().minusHours(1), SuspensionLength.of(SuspensionDuration.DAYS_7),
                ReportCategory.SPAM, null, null, "test", "test")));

        given().get(guestFeed).then().statusCode(200)
                .body(allOf(containsString("Guest's own party"), not(containsString("Party of a suspended host"))));
        given().get(hostFeed).then().statusCode(200)
                .body(containsString("Party of a suspended host"));
    }

    private String newFeed(Long userId) {
        String url = given().header("X-User-Id", userId.toString())
                .post("/api/calendar/subscription").then().statusCode(200).extract().path("url");
        return URI.create(url).getPath();
    }

    private User user(String name) {
        User user = new User();
        user.setDistinctName(name + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setDisplayName(name);
        em.persist(user);
        return user;
    }

    private Party party(User host, String title) {
        Location location = new Location();
        location.setAddress("Feed Street 1");
        location.setLatitude(48.3);
        location.setLongitude(14.3);
        em.persist(location);
        Party party = new Party();
        party.setHost_user(host);
        party.setTitle(title);
        party.setLocation(location);
        party.setVisibility("PRIVATE");
        // Starts after the 7-day suspension, so it is hidden rather than canceled.
        party.setTime_start(LocalDateTime.now().plusDays(30));
        em.persist(party);
        return party;
    }
}
