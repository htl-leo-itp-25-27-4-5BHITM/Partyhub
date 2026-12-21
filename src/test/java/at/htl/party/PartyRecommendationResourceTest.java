package at.htl.party;

import at.htl.TestCleanup;
import at.htl.block.UserBlock;
import at.htl.invitation.Invitation;
import at.htl.location.Location;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@QuarkusTest
class PartyRecommendationResourceTest {
    private static final String FEED = "/api/parties/recommended";
    private final String prefix = "Rec" + System.nanoTime();
    private final List<Long> users = new ArrayList<>();
    @Inject EntityManager em;
    @Inject PartyRecommendationService recommendations;

    @AfterEach
    void cleanup() {
        QuarkusTransaction.requiringNew().run(() -> TestCleanup.removeUsers(em, users));
    }

    private User user() {
        User user = new User();
        user.setDistinctName(prefix + users.size());
        em.persist(user);
        users.add(user.getId());
        return user;
    }

    private Party party(User host, String title, int days) {
        Location location = new Location();
        location.setAddress("Linz");
        location.setLatitude(48.3);
        location.setLongitude(14.3);
        em.persist(location);
        Party party = new Party();
        party.setLocation(location);
        party.setHost_user(host);
        party.setTitle(prefix + title);
        party.setTime_start(LocalDateTime.now().plusDays(days));
        party.setTime_end(party.getTime_start().plusHours(2));
        em.persist(party);
        return party;
    }

    private RequestSpecification feed(Long viewer) {
        return given().header("X-User-Id", viewer).queryParam("q", prefix);
    }

    @Test
    void requiresAuthenticationAndRejectsInvalidFilters() {
        Long viewer = QuarkusTransaction.requiringNew().call(() -> user().getId());
        given().queryParam("user_id", viewer).get(FEED).then().statusCode(401);
        feed(viewer).queryParam("user_latitude", 48).get(FEED).then().statusCode(400);
        feed(viewer).queryParam("language", "xx").get(FEED).then().statusCode(400);
        feed(viewer).queryParam("offset", -1).get(FEED).then().statusCode(400);
        feed(viewer).queryParam("limit", 0).get(FEED).then().statusCode(400);
    }

    @Test
    void recommendationsRespectInvitationRecipientBlocksAndMembership() {
        Long viewer = QuarkusTransaction.requiringNew().call(() -> {
            User me = user();
            User host = user();
            User blocked = user();
            User blocker = user();
            em.persist(new UserBlock(me.getId(), blocked.getId()));
            em.persist(new UserBlock(blocker.getId(), me.getId()));
            party(blocked, "Blocked", 1);
            party(blocker, "Blocker", 1);
            party(me, "Mine", 1);
            party(host, "Joined", 1).getUsers().add(me);
            party(host, "Ended", -1);
            party(host, "Public", 1);
            party(host, "Hidden", 1).setVisibility("PRIVATE");
            Party invited = party(host, "Invited", 1);
            invited.setVisibility("PRIVATE");
            Invitation invitation = new Invitation();
            invitation.setParty(invited);
            invitation.setSender(host);
            invitation.setRecipient(me);
            em.persist(invitation);
            return me.getId();
        });

        feed(viewer).queryParam("include_past", true).get(FEED).then().statusCode(200)
                .header("Cache-Control", containsString("no-store"))
                .body("title", containsInAnyOrder(prefix + "Public", prefix + "Invited"));
        Long stranger = QuarkusTransaction.requiringNew().call(() -> user().getId());
        feed(stranger).queryParam("user_id", viewer).get(FEED).then().statusCode(200)
                .body("title", not(hasItem(prefix + "Invited")));
    }

    @Test
    void emailRequiresAnUnsentPublicFutureMatchWithinTwoWeeks() {
        QuarkusTransaction.requiringNew().run(() -> {
            User me = user();
            User host = user();
            User blocked = user();
            em.persist(new UserBlock(me.getId(), blocked.getId()));
            // Use an isolated date window so unrelated fixture parties cannot influence the email.
            int day = 36500;
            LocalDateTime now = LocalDateTime.now().plusDays(day).withNano(0);
            Party history = party(host, "History", day - 1);
            history.getUsers().add(me);
            history.setTheme(prefix);
            party(user(), "Discovery only", day + 1);
            party(blocked, "Blocked", day + 1).setTheme(prefix);
            party(me, "Mine", day + 1).setTheme(prefix);
            party(host, "Joined", day + 1).getUsers().add(me);
            party(host, "Ongoing", day).setTime_start(now.minusMinutes(1));
            party(host, "Too late", day + 15);
            Party invited = party(host, "Invited", day + 1);
            invited.setVisibility("PRIVATE");
            Invitation invitation = new Invitation();
            invitation.setParty(invited);
            invitation.setSender(host);
            invitation.setRecipient(me);
            em.persist(invitation);
            Party match = party(host, "Last day", day + 14);
            match.setTime_start(now.plusDays(14));

            List<Party> picks = recommendations.recommendForEmail(me.getId(), now, Set.of());
            assertEquals(List.of(match), picks);
            assertEquals("host", picks.getFirst().getRecommendationReason());
            assertTrue(recommendations.recommendForEmail(me.getId(), now, Set.of(match.getId())).isEmpty());
        });
    }

    @Test
    void emailRanksBeforeLimitingAndBackfillsPreviouslySentPicks() {
        QuarkusTransaction.requiringNew().run(() -> {
            User me = user();
            User host = user();
            int day = 36500;
            LocalDateTime now = LocalDateTime.now().plusDays(day);
            Party history = party(host, "History", day - 1);
            history.getUsers().add(me);
            history.setTheme(prefix);
            Party weaker = party(host, "Host match", day + 1);
            List<Party> matches = new ArrayList<>();
            for (int i = 0; i < 5; i++) {
                Party match = party(user(), "Theme " + i, day + i + 2);
                match.setTheme(prefix);
                matches.add(match);
            }

            assertEquals(matches, recommendations.recommendForEmail(me.getId(), now, Set.of()));
            Party sent = matches.removeFirst();
            matches.add(weaker);
            assertEquals(matches, recommendations.recommendForEmail(me.getId(), now, Set.of(sent.getId())));
        });
    }

    @Test
    void ranksMatchesBeforePaginationAndKeepsReasonsPersonal() {
        Long viewer = QuarkusTransaction.requiringNew().call(() -> {
            User me = user();
            Party history = party(user(), "History", -2);
            history.setTheme("Techno");
            history.getUsers().add(me);
            party(user(), "First", 1).setTheme("Jazz");
            party(user(), "Match", 2).setTheme("Techno");
            party(user(), "Last", 3).setTheme("Rock");
            return me.getId();
        });

        // The middle party wins regardless of the database's chronological order.
        feed(viewer).queryParam("limit", 1).get(FEED).then().statusCode(200)
                .body("title", contains(prefix + "Match"))
                .body("recommendationReason", contains("theme"));
        feed(viewer).queryParam("offset", 1).queryParam("limit", 2).get(FEED).then().statusCode(200)
                .body("title", containsInAnyOrder(prefix + "First", prefix + "Last"));
        Long stranger = QuarkusTransaction.requiringNew().call(() -> user().getId());
        feed(stranger).get(FEED).then().statusCode(200)
                .body("title", containsInAnyOrder(prefix + "First", prefix + "Match", prefix + "Last"))
                .body("recommendationReason", not(hasItem("theme")));
    }

    @Test
    void savedPartiesStopInfluencingRecommendationsWhenAccessIsLost() {
        Long viewer = QuarkusTransaction.requiringNew().call(() -> user().getId());
        Long favorite = QuarkusTransaction.requiringNew().call(() -> {
            Party saved = party(user(), "Saved", 1);
            saved.setTheme("Techno");
            party(user(), "Candidate", 2).setTheme("techno");
            return saved.getId();
        });
        given().header("X-User-Id", viewer).put("/api/parties/{id}/favorite", favorite)
                .then().statusCode(200);
        feed(viewer).get(FEED).then().statusCode(200)
                .body("title", contains(prefix + "Candidate", prefix + "Saved"))
                .body("recommendationReason", contains("theme", "discover"));
        given().header("X-User-Id", viewer).queryParam("q", prefix + "Candidate")
                .get(FEED).then().statusCode(200).body("recommendationReason", contains("theme"));

        QuarkusTransaction.requiringNew().run(() -> em.find(Party.class, favorite).setVisibility("PRIVATE"));
        feed(viewer).get(FEED).then().statusCode(200)
                .body("title", contains(prefix + "Candidate"))
                .body("recommendationReason", contains("discover"));
    }

    @Test
    void coldStartRespectsFiltersAndUsesOptionalCoordinates() {
        Long viewer = QuarkusTransaction.requiringNew().call(() -> {
            User host = user();
            party(host, "Different language", 1).setContentLanguage("en");
            Party paid = party(host, "Paid", 1);
            paid.setFee(10.0);
            paid.setContentLanguage("de");
            party(host, "Free", 2).setContentLanguage("de");
            return user().getId();
        });
        feed(viewer).queryParam("free", true).queryParam("language", "de")
                .queryParam("user_latitude", 48.3).queryParam("user_longitude", 14.3)
                .get(FEED).then().statusCode(200)
                .body("title", contains(prefix + "Free"))
                .body("recommendationReason", contains("nearby"));
    }
}
