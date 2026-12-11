package at.htl.admin;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.follow.Follow;
import at.htl.follow.FollowStatus;
import at.htl.history.AttendanceEvent;
import at.htl.history.AttendanceEventType;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.path.json.JsonPath;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Admin API: role enforcement, statistics, rankings, search and details. The H2 database is shared with other
 * test classes, so totals are checked as differences and rankings only by the order of this test's fixtures.
 */
@QuarkusTest
class AdminResourceTest extends TestBase {

    /** Every admin endpoint; the role check must hold for all of them. */
    static final List<String> ADMIN_ENDPOINTS = List.of(
            "/api/admin/stats/overview",
            "/api/admin/rankings/hosts",
            "/api/admin/rankings/parties",
            "/api/admin/rankings/followed",
            "/api/admin/users",
            "/api/admin/users/1",
            "/api/admin/parties",
            "/api/admin/parties/1");

    @Inject
    EntityManager em;

    final String tag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    final List<Long> userIds = new ArrayList<>();
    final List<Long> partyIds = new ArrayList<>();
    /** Follow statuses this test had to create; other test classes insert them themselves. */
    final List<Long> createdStatuses = new ArrayList<>();
    Long hostA, hostB, privateUser, p1, p2, p3, p4;

    // ---------- fixtures ----------

    User user(String name, boolean privateAccount) {
        User u = new User();
        u.setUsername(name + "_" + tag);
        u.setDistinctName(name + "_" + tag);
        u.setDisplayName("Admin Test " + name);
        u.setEmail(name + "_" + tag + "@example.test");
        u.setPhoneNumber("+430000000");
        u.setPrivateAccount(privateAccount);
        em.persist(u);
        userIds.add(null);
        return u;
    }

    Party party(String title, User host, String visibility, LocalDateTime createdAt, User... guests) {
        Party p = new Party();
        p.setTitle(title + " " + tag);
        p.setHost_user(host);
        p.setVisibility(visibility);
        p.setTime_start(LocalDateTime.now().plusDays(5));
        at.htl.location.Location location = new at.htl.location.Location();
        location.setAddress("Admin test street");
        location.setLatitude(48.3);
        location.setLongitude(14.3);
        em.persist(location);
        p.setLocation(location);
        p.getUsers().addAll(List.of(guests));
        em.persist(p);
        em.flush();
        // created_at is set by Hibernate on insert; move it into the past with a bulk update.
        em.createQuery("UPDATE Party p SET p.created_at = :at WHERE p.id = :id")
                .setParameter("at", createdAt).setParameter("id", p.getId()).executeUpdate();
        return p;
    }

    void favorite(User user, Party party) {
        em.createNativeQuery("INSERT INTO favorite (user_id, party_id) VALUES (:u, :p)")
                .setParameter("u", user.getId()).setParameter("p", party.getId()).executeUpdate();
    }

    void follow(User follower, User followed, long status) {
        FollowStatus s = em.find(FollowStatus.class, status);
        if (s == null) {
            s = new FollowStatus();
            s.setStatus_id(status);
            s.setName(status == 2 ? "accepted" : "pending");
            em.persist(s);
            createdStatuses.add(status);
        }
        Follow f = new Follow();
        f.setUser1_id(follower.getId());
        f.setUser2_id(followed.getId());
        f.setStatus(s);
        em.persist(f);
    }

    JsonPath overview() {
        return given().get("/api/admin/stats/overview?range=7d").then().statusCode(200).extract().jsonPath();
    }

    void createFixtures() {
        QuarkusTransaction.requiringNew().run(() -> {
            userIds.clear();
            User a = user("hosta", false), b = user("hostb", false), g1 = user("guest1", false),
                    g2 = user("guest2", false), g3 = user("guest3", true);
            em.flush();
            userIds.clear();
            userIds.addAll(List.of(a.getId(), b.getId(), g1.getId(), g2.getId(), g3.getId()));
            hostA = a.getId();
            hostB = b.getId();
            privateUser = g3.getId();

            LocalDateTime now = LocalDateTime.now();
            Party first = party("Most guests", a, "PUBLIC", now.minusDays(3), g1, g2, g3);
            Party second = party("More favorites", a, "PUBLIC", now.minusDays(3), g1, g2);
            Party third = party("Older tie", a, "PUBLIC", now.minusDays(3), g1, g2);
            Party fourth = party("Newer tie", b, "PRIVATE", now.minusDays(1), g1, g2);
            party("Outside range", b, "PUBLIC", now.minusDays(20));
            p1 = first.getId();
            p2 = second.getId();
            p3 = third.getId();
            p4 = fourth.getId();
            partyIds.addAll(List.of(p1, p2, p3, p4));

            favorite(g1, second);
            favorite(g2, second);
            favorite(g1, third);
            favorite(g1, fourth);

            // g1 joins the first party twice within the range: it counts once.
            em.persist(new AttendanceEvent(first, g1, AttendanceEventType.JOINED, now.minusDays(2)));
            em.persist(new AttendanceEvent(first, g1, AttendanceEventType.JOINED, now.minusDays(1)));
            em.persist(new AttendanceEvent(first, g2, AttendanceEventType.JOINED, now.minusDays(1)));
            em.persist(new AttendanceEvent(fourth, g2, AttendanceEventType.JOINED, now.minusDays(1)));
            em.persist(new AttendanceEvent(fourth, g3, AttendanceEventType.JOINED, now.minusDays(30)));

            follow(g1, b, 2);
            follow(g2, b, 2);
            follow(g3, b, 2);
            follow(g1, a, 2);
            follow(g2, a, 1);
        });
    }

    @BeforeEach
    void noFixturesYet() {
        userIds.clear();
        partyIds.clear();
    }

    @AfterEach
    void cleanUp() {
        if (userIds.isEmpty()) {
            return;
        }
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM AttendanceEvent e WHERE e.user.id IN :ids OR e.party.host_user.id IN :ids")
                    .setParameter("ids", userIds).executeUpdate();
            em.createNativeQuery("DELETE FROM favorite WHERE user_id IN (:ids)").setParameter("ids", userIds).executeUpdate();
            TestCleanup.removeUsers(em, userIds);
            if (!createdStatuses.isEmpty()) {
                em.createQuery("DELETE FROM FollowStatus s WHERE s.status_id IN :ids")
                        .setParameter("ids", createdStatuses).executeUpdate();
            }
        });
        createdStatuses.clear();
    }

    // ---------- access ----------

    @Test
    void anonymousCallersAreUnauthenticated() {
        ADMIN_ENDPOINTS.forEach(path -> given().get(path).then().statusCode(401));
    }

    @Test
    @TestSecurity(user = "admin-api-party-user")
    void ordinaryUsersAreForbidden() {
        ADMIN_ENDPOINTS.forEach(path -> given().get(path).then().statusCode(403).body(not(containsString("total"))));
    }

    @Test
    void devHeaderDoesNotGrantTheAdminRole() {
        ADMIN_ENDPOINTS.forEach(path -> given().header("X-User-Id", "1").get(path).then().statusCode(403));
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void adminIsRefusedOnPartyUserEndpointsAndNotProvisioned() {
        given().get("/api/users/me").then().statusCode(403);
        long rows = QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT COUNT(u) FROM User u WHERE u.keycloakId = :sub", Long.class)
                .setParameter("sub", "admin-api-admin").getSingleResult());
        assertEquals(0L, rows);
        given().get("/api/admin/stats/overview").then().statusCode(200).header("Cache-Control", containsString("no-store"));
    }

    // ---------- overview ----------

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void overviewCountsTotalsAndDeduplicatedJoins() {
        JsonPath before = overview();
        createFixtures();
        JsonPath after = overview();

        assertEquals(5, after.getLong("totals.users") - before.getLong("totals.users"));
        assertEquals(5, after.getLong("totals.parties") - before.getLong("totals.parties"));
        assertEquals(1, after.getLong("totals.privateParties") - before.getLong("totals.privateParties"));
        assertEquals(4, after.getLong("totals.publicParties") - before.getLong("totals.publicParties"));
        // Current guests: 3 + 2 + 2 + 2.
        assertEquals(9, after.getLong("totals.joins") - before.getLong("totals.joins"));
        assertEquals(4, after.getLong("partiesCreated") - before.getLong("partiesCreated"));
        // g1 twice on the first party counts once; the join 30 days ago is outside the range.
        assertEquals(3, after.getLong("joins") - before.getLong("joins"));
        assertEquals("7d", after.getString("range"));
        assertEquals(7, after.getList("series").size());
        long seriesJoins = after.getList("series.joins", Integer.class).stream().mapToLong(Integer::longValue).sum();
        assertEquals(after.getLong("joins"), seriesJoins);
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void overviewDefaultsTo30DaysAndRejectsOtherRanges() {
        given().get("/api/admin/stats/overview").then().statusCode(200)
                .body("range", is("30d")).body("bucket", is("DAY")).body("series", hasSize(30));
        given().get("/api/admin/stats/overview?range=3m").then().statusCode(200).body("bucket", is("WEEK"));
        given().get("/api/admin/stats/overview?range=1y").then().statusCode(400);
        given().get("/api/admin/rankings/hosts?range=2d").then().statusCode(400);
    }

    // ---------- rankings ----------

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void hostsAreRankedByPartiesCreatedInTheRange() {
        createFixtures();
        List<Map<String, Object>> entries = given().get("/api/admin/rankings/hosts?range=7d&limit=50")
                .then().statusCode(200).extract().jsonPath().getList("entries");
        int a = indexOfUser(entries, hostA), b = indexOfUser(entries, hostB);
        assertTrue(a >= 0 && b > a, "host A (3 parties) ranks above host B (1 party in range)");
        assertEquals(3, ((Number) entries.get(a).get("parties")).intValue());
        assertEquals(1, ((Number) entries.get(b).get("parties")).intValue());
        assertEquals("hosta_" + tag, ((Map<?, ?>) entries.get(a).get("user")).get("handle"));
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void partiesAreRankedByGuestsThenFavoritesThenNewest() {
        createFixtures();
        List<Integer> ids = given().get("/api/admin/rankings/parties?range=7d&limit=50")
                .then().statusCode(200).extract().jsonPath().getList("entries.id", Integer.class);
        List<Long> ours = ids.stream().map(Integer::longValue).filter(partyIds::contains).toList();
        // p1: 3 guests; p2: 2 guests, 2 favorites; p4: 2 guests, 1 favorite, newer; p3: 2 guests, 1 favorite, older.
        assertEquals(List.of(p1, p2, p4, p3), ours);
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void mostFollowedCountsOnlyAcceptedFollows() {
        createFixtures();
        List<Map<String, Object>> entries = given().get("/api/admin/rankings/followed?limit=50")
                .then().statusCode(200).extract().jsonPath().getList("entries");
        int a = indexOfUser(entries, hostA), b = indexOfUser(entries, hostB);
        assertTrue(b >= 0 && a > b);
        assertEquals(3, ((Number) entries.get(b).get("followers")).intValue());
        assertEquals(1, ((Number) entries.get(a).get("followers")).intValue());
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void rankingLimitMustBeBetween1And50() {
        given().get("/api/admin/rankings/hosts?limit=0").then().statusCode(400);
        given().get("/api/admin/rankings/parties?limit=51").then().statusCode(400);
        given().get("/api/admin/rankings/followed?limit=50").then().statusCode(200).body("limit", is(50));
        given().get("/api/admin/rankings/hosts").then().statusCode(200).body("limit", is(10));
    }

    // ---------- search and details ----------

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void searchFindsPrivateAccountsAndPrivateParties() {
        createFixtures();
        given().get("/api/admin/users?q=guest3_" + tag).then().statusCode(200)
                .body("total", is(1)).body("items[0].id", is(privateUser.intValue()))
                .body("items[0].privateAccount", is(true));
        given().get("/api/admin/parties?q=Newer tie " + tag).then().statusCode(200)
                .body("total", is(1)).body("items[0].visibility", is("PRIVATE"));
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void searchTreatsWildcardsLiterallyAndPagesAtMost50() {
        createFixtures();
        given().get("/api/admin/users?q=%25").then().statusCode(200).body("total", is(0));
        given().get("/api/admin/users?q=_" + tag + "&size=2&page=1").then().statusCode(200)
                .body("total", is(5)).body("items", hasSize(2)).body("page", is(1));
        given().get("/api/admin/users?size=51").then().statusCode(400);
        given().get("/api/admin/parties?page=-1").then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void userDetailShowsCountsButNoPhoneOrBirthDate() {
        createFixtures();
        String body = given().get("/api/admin/users/" + hostA).then().statusCode(200)
                .body("handle", is("hosta_" + tag))
                .body("email", is("hosta_" + tag + "@example.test"))
                .body("partiesHosted", is(3)).body("partiesJoined", is(0))
                .body("followers", is(1)).body("following", is(0))
                .body("hostedParties", hasSize(3))
                .extract().asString();
        assertFalse(body.contains("phone"));
        assertFalse(body.contains("birth"));
        assertFalse(body.contains("+430000000"));
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void partyDetailShowsGuestsAndFavorites() {
        createFixtures();
        given().get("/api/admin/parties/" + p2).then().statusCode(200)
                .body("guests", is(2)).body("favorites", is(2))
                .body("host.id", is(hostA.intValue()))
                .body("$", not(hasKey("location")));
    }

    @Test
    @TestSecurity(user = "admin-api-admin", roles = "admin")
    void unknownIdsAreNotFound() {
        given().get("/api/admin/users/999999999").then().statusCode(404);
        given().get("/api/admin/parties/999999999").then().statusCode(404);
        given().get("/api/admin/parties/0").then().statusCode(400);
    }

    private static int indexOfUser(List<Map<String, Object>> entries, long userId) {
        for (int i = 0; i < entries.size(); i++) {
            Object id = ((Map<?, ?>) entries.get(i).get("user")).get("id");
            if (((Number) id).longValue() == userId) {
                return i;
            }
        }
        return -1;
    }
}
