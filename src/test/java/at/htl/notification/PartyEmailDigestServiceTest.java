package at.htl.notification;

import at.htl.TestCleanup;
import at.htl.location.Location;
import at.htl.notificationsettings.UserNotificationSettings;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class PartyEmailDigestServiceTest {
    @Inject PartyEmailDigestService digest;
    @Inject MockMailbox mailbox;
    @Inject EntityManager em;
    private final List<Long> users = new ArrayList<>();
    private final String address = "digest-" + UUID.randomUUID() + "@example.test";
    private final LocalDateTime now = LocalDateTime.now();

    @AfterEach
    void cleanup() {
        QuarkusTransaction.requiringNew().run(() -> TestCleanup.removeUsers(em, users));
    }

    private User user() {
        var user = new User();
        user.setDistinctName("digest" + System.nanoTime());
        em.persist(user);
        users.add(user.getId());
        return user;
    }

    private Party party(User host, String title, int days) {
        var location = new Location();
        location.setAddress("Linz");
        em.persist(location);
        var party = new Party();
        party.setLocation(location);
        party.setHost_user(host);
        party.setTitle(title);
        party.setTime_start(now.plusDays(days));
        party.setTime_end(party.getTime_start().plusHours(2));
        em.persist(party);
        return party;
    }

    private Long fixture() {
        return QuarkusTransaction.requiringNew().call(() -> {
            User me = user(), host = user();
            me.setEmail(address);
            party(host, "History", -1).getUsers().add(me);
            party(host, "First pick", 10);
            party(host, "Private title", 9).setVisibility("PRIVATE");
            return me.getId();
        });
    }

    private void update(Long id, String json) {
        given().header("X-User-Id", id).contentType("application/json").body(json)
                .put("/api/me/notification-settings").then().statusCode(200);
    }

    @Test
    void requiresExplicitConsentAndBothMasterSwitches() {
        Long id = fixture();
        digest.sendWeeklyDigest();
        update(id, "{\"partyUpdates\":true}");
        digest.sendWeeklyDigest();
        update(id, "{\"recommendedParties\":true,\"emailEnabled\":false}");
        digest.sendWeeklyDigest();
        update(id, "{\"emailEnabled\":true,\"allEnabled\":false}");
        digest.sendWeeklyDigest();
        assertTrue(mailbox.getMailsSentTo(address).isEmpty());

        update(id, "{\"allEnabled\":true,\"partyUpdates\":false}");
        digest.sendWeeklyDigest();
        assertEquals(1, mailbox.getMailsSentTo(address).size());
        String body = mailbox.getMailsSentTo(address).getFirst().getText();
        assertTrue(body.contains("First pick"));
        assertFalse(body.contains("Private title"));

        QuarkusTransaction.requiringNew().run(() -> party(em.find(User.class, users.get(1)), "Next pick", 11));
        digest.sendWeeklyDigest();
        assertEquals(1, mailbox.getMailsSentTo(address).size());
        digest.deliver(id, now.plusDays(7));
        assertEquals(2, mailbox.getMailsSentTo(address).size());
        String next = mailbox.getMailsSentTo(address).getLast().getText();
        assertTrue(next.contains("Next pick"));
        assertFalse(next.contains("First pick"));
    }

    @Test
    void onlyTokenHolderCanStopRecommendationsAndGetDoesNotMutate() {
        Long id = fixture();
        update(id, "{\"recommendedParties\":true}");
        digest.sendWeeklyDigest();
        String body = mailbox.getMailsSentTo(address).getFirst().getText();
        String path = body.substring(body.indexOf(RecommendationUnsubscribeResource.PATH)).strip();
        given().get(path).then().statusCode(200).header("Cache-Control", "no-store");
        given().formParam("List-Unsubscribe", "wrong").post(path).then().statusCode(400);
        given().formParam("List-Unsubscribe", "One-Click")
                .post(RecommendationUnsubscribeResource.PATH + "/" + UUID.randomUUID()).then().statusCode(410);
        assertTrue(enabled(id));
        given().formParam("List-Unsubscribe", "One-Click").post(path).then().statusCode(200);
        assertFalse(enabled(id));
        update(id, "{\"recommendedParties\":true}");
        given().formParam("List-Unsubscribe", "One-Click").post(path).then().statusCode(410);
        assertTrue(enabled(id));
    }

    private boolean enabled(Long id) {
        return QuarkusTransaction.requiringNew().call(() -> {
            var settings = em.find(UserNotificationSettings.class, id);
            assertTrue(settings.isEmailEnabled() && settings.isPartyUpdates());
            return settings.isRecommendedParties();
        });
    }
}
