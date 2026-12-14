package at.htl.report;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.block.UserBlock;
import at.htl.location.Location;
import at.htl.media.Media;
import at.htl.notification.Notification;
import at.htl.notification.SystemNotificationType;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.TestInstance;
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
 * Reporting and the admin review queue. Party users act through the dev {@code X-User-Id} header; admins through
 * {@code @TestSecurity} with the admin role.
 */
@QuarkusTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ReportResourceTest extends TestBase {

    @Inject
    EntityManager em;

    final String tag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    final List<Long> userIds = new ArrayList<>();
    Long reporter, reporter2, reporter3, host, outsider, publicParty, privateParty, ownParty, hostPhoto, ownPhoto;

    /** Created once: the shared test database must not run through user IDs that other tests treat as missing. */
    @BeforeAll
    void fixtures() {
        QuarkusTransaction.requiringNew().run(() -> {
            User r = user("reporter"), r2 = user("reporter2"), r3 = user("reporter3"), h = user("host"), o = user("outsider");
            em.flush();
            reporter = r.getId();
            reporter2 = r2.getId();
            reporter3 = r3.getId();
            host = h.getId();
            outsider = o.getId();
            userIds.addAll(List.of(reporter, reporter2, reporter3, host, outsider));
            Party pub = party("Public " + tag, h, "PUBLIC");
            Party priv = party("Private " + tag, h, "PRIVATE");
            Party own = party("Own " + tag, r, "PUBLIC");
            Media m = new Media(pub, h, "report-host.png");
            Media mine = new Media(pub, r, "report-own.png");
            em.persist(m);
            em.persist(mine);
            em.flush();
            publicParty = pub.getId();
            privateParty = priv.getId();
            ownParty = own.getId();
            hostPhoto = m.getId();
            ownPhoto = mine.getId();
        });
    }

    /** Each test starts without reports, notifications or blocks of the fixture users. */
    @AfterEach
    void resetState() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM ContentReport r WHERE r.reporter.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Notification n WHERE n.recipient.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM UserBlock b WHERE b.blockerId IN :ids OR b.blockedId IN :ids")
                    .setParameter("ids", userIds).executeUpdate();
        });
    }

    @AfterAll
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM ContentReport r WHERE r.reporter.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Media m WHERE m.party.host_user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            TestCleanup.removeUsers(em, userIds);
        });
    }

    User user(String name) {
        User u = new User();
        u.setUsername(name + "_" + tag);
        u.setDistinctName(name + "_" + tag);
        u.setDisplayName("Person " + name);
        u.setEmail(name + "_" + tag + "@example.test");
        em.persist(u);
        return u;
    }

    Party party(String title, User host, String visibility) {
        Location location = new Location();
        location.setAddress("Test street");
        location.setLatitude(48.3);
        location.setLongitude(14.3);
        em.persist(location);
        Party p = new Party();
        p.setTitle(title);
        p.setHost_user(host);
        p.setVisibility(visibility);
        p.setLocation(location);
        p.setTime_start(LocalDateTime.now().plusDays(3));
        em.persist(p);
        return p;
    }

    io.restassured.response.Response report(Long as, String type, Long id, String category, String text) {
        var body = new java.util.HashMap<String, Object>(Map.of("targetType", type, "targetId", id, "category", category));
        if (text != null) body.put("text", text);
        return given().header("X-User-Id", as).contentType("application/json").body(body).post("/api/reports");
    }

    long reports(ReportTargetType type, Long id) {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT COUNT(r) FROM ContentReport r WHERE r.targetType = :t AND r.targetId = :id", Long.class)
                .setParameter("t", type).setParameter("id", id).getSingleResult());
    }

    void storedReport(Long by, ReportTargetType type, Long target, ReportCategory category, LocalDateTime at) {
        QuarkusTransaction.requiringNew().run(() -> em.persist(new ContentReport(em.find(User.class, by), type, target,
                category, null, "label " + target, null, at)));
    }

    List<Notification> feedbackFor(Long userId) {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT n FROM Notification n WHERE n.recipient.id = :id AND n.type = :type", Notification.class)
                .setParameter("id", userId).setParameter("type", SystemNotificationType.REPORT_REVIEWED).getResultList());
    }

    // ---------- reporting ----------

    @Test
    void reportingAVisiblePartyStoresOneOpenReportWithSnapshot() {
        report(reporter, "PARTY", publicParty, "SCAM_PARTY", null).then().statusCode(201).body("status", is("REPORTED"));
        report(reporter, "PARTY", publicParty, "SPAM", null).then().statusCode(200).body("status", is("ALREADY_REPORTED"));
        assertEquals(1, reports(ReportTargetType.PARTY, publicParty));
        ContentReport stored = QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                "SELECT r FROM ContentReport r WHERE r.targetId = :id AND r.targetType = at.htl.report.ReportTargetType.PARTY",
                ContentReport.class).setParameter("id", publicParty).getSingleResult());
        assertEquals(ReportStatus.OPEN, stored.getStatus());
        assertEquals("Public " + tag, stored.getSnapshotLabel());
        assertEquals("host_" + tag, stored.getSnapshotContext());
    }

    @Test
    void invalidReportsAreRejectedAndNotStored() {
        report(reporter, "MEDIA", hostPhoto, "FAKE_PROFILE", null).then().statusCode(400);
        report(reporter, "USER", host, "OTHER", "   ").then().statusCode(400);
        report(reporter, "USER", host, "SPAM", "x".repeat(501)).then().statusCode(400);
        report(reporter, "USER", host, "BORING", null).then().statusCode(400);
        report(reporter, "USER", host, "SPAM", "bell\u0007").then().statusCode(400);
        report(reporter, "PLANET", host, "SPAM", null).then().statusCode(400);
        assertEquals(0, reports(ReportTargetType.USER, host));
        assertEquals(0, reports(ReportTargetType.MEDIA, hostPhoto));
        report(reporter, "USER", host, "OTHER", "Line one\nline two").then().statusCode(201);
    }

    @Test
    void invisibleAndMissingContentLookTheSame() {
        String hidden = report(reporter, "PARTY", privateParty, "SPAM", null).then().statusCode(404).extract().asString();
        String missing = report(reporter, "PARTY", 999_999_999L, "SPAM", null).then().statusCode(404).extract().asString();
        assertEquals(missing, hidden);
        report(reporter, "MEDIA", 999_999_999L, "SPAM", null).then().statusCode(404);
        report(reporter, "USER", 999_999_999L, "SPAM", null).then().statusCode(404);
    }

    @Test
    void ownContentCannotBeReported() {
        report(reporter, "USER", reporter, "SPAM", null).then().statusCode(400).body("error", is("own_content"));
        report(reporter, "PARTY", ownParty, "SPAM", null).then().statusCode(400).body("error", is("own_content"));
        report(reporter, "MEDIA", ownPhoto, "SPAM", null).then().statusCode(400).body("error", is("own_content"));
    }

    @Test
    void photosAndUsersWhoBlockedTheReporterCanBeReported() {
        QuarkusTransaction.requiringNew().run(() -> em.persist(new UserBlock(host, reporter)));
        report(reporter, "USER", host, "HARASSMENT", "Keeps messaging me").then().statusCode(201);
        report(reporter, "MEDIA", hostPhoto, "PRIVACY_VIOLATION", null).then().statusCode(201);
    }

    @Test
    void the21stReportWithin24HoursIsRejected() {
        LocalDateTime now = LocalDateTime.now();
        for (long i = 1; i <= ReportService.DAILY_LIMIT; i++) {
            storedReport(reporter, ReportTargetType.USER, 900_000_000L + i, ReportCategory.SPAM, now.minusHours(1));
        }
        report(reporter, "USER", host, "SPAM", null).then().statusCode(429);
        assertEquals(0, reports(ReportTargetType.USER, host));
        // Older reports do not count.
        report(reporter2, "USER", host, "SPAM", null).then().statusCode(201);
    }

    @Test
    @TestSecurity(user = "report-admin", roles = "admin")
    void adminsCannotReport() {
        given().contentType("application/json")
                .body(Map.of("targetType", "USER", "targetId", host, "category", "SPAM"))
                .post("/api/reports").then().statusCode(403);
    }

    @Test
    void categoriesAreListedPerTarget() {
        given().header("X-User-Id", reporter).get("/api/reports/categories").then().statusCode(200)
                .body("MEDIA.value", hasItem("PRIVACY_VIOLATION"))
                .body("USER.value", not(hasItem("PRIVACY_VIOLATION")))
                .body("PARTY.find { it.value == 'OTHER' }.requiresText", is(true));
        given().get("/api/reports/categories").then().statusCode(401);
    }

    @Test
    void reportedUserSeesNothingAboutTheReport() {
        report(reporter, "USER", host, "SPAM", "secret reason").then().statusCode(201);
        String own = given().header("X-User-Id", host).get("/api/users/" + host).then().statusCode(200).extract().asString();
        String notifications = given().header("X-User-Id", host).get("/api/notifications").then().statusCode(200)
                .extract().asString();
        for (String body : List.of(own, notifications)) {
            assertFalse(body.contains("secret reason"));
            assertFalse(body.contains("reporter_" + tag));
            assertFalse(body.toLowerCase().contains("report"));
        }
    }

    @Inject
    at.htl.notification.NotificationRepository notificationRepository;

    @Test
    void systemNotificationsAppearWithoutSenderAndCanBeFilteredAndDeleted() {
        QuarkusTransaction.requiringNew().run(() -> notificationRepository.createSystemNotification(
                em.find(User.class, reporter), SystemNotificationType.REPORT_REVIEWED, "Thanks for reporting.",
                "notifications.system.reportReviewed.user.noViolation", java.util.Map.of("label", "someone")));
        given().header("X-User-Id", reporter).get("/api/notifications").then().statusCode(200)
                .body("find { it.type == 'REPORT_REVIEWED' }.senderId", nullValue())
                .body("find { it.type == 'REPORT_REVIEWED' }.partyId", nullValue())
                .body("find { it.type == 'REPORT_REVIEWED' }.message", is("Thanks for reporting."));
        int id = given().header("X-User-Id", reporter).get("/api/notifications?type=REPORT_REVIEWED").then().statusCode(200)
                .body("size()", is(1)).extract().path("[0].id");
        given().header("X-User-Id", reporter).get("/api/notifications?type=FOLLOW").then().statusCode(200)
                .body("type", not(hasItem("REPORT_REVIEWED")));
        given().header("X-User-Id", reporter).delete("/api/notifications/" + id).then().statusCode(anyOf(is(200), is(204)));
        assertTrue(feedbackFor(reporter).isEmpty());
    }

    // ---------- admin queue ----------

    @Test
    void adminEndpointsRequireTheAdminRole() {
        for (String path : List.of("/api/admin/reports", "/api/admin/reports/PARTY/1")) {
            given().get(path).then().statusCode(401);
            given().header("X-User-Id", reporter).get(path).then().statusCode(403);
        }
        for (String path : List.of("/api/admin/reports/PARTY/1/review", "/api/admin/reports/PARTY/1/priority", "/api/admin/reports/PARTY/1/resolve")) {
            given().contentType("application/json").body(Map.of("outcome", "DISMISSED")).post(path).then().statusCode(401);
            given().header("X-User-Id", reporter).contentType("application/json").body(Map.of("outcome", "DISMISSED"))
                    .post(path).then().statusCode(403);
        }
    }

    @Test
    @TestSecurity(user = "report-admin", roles = "admin")
    void queueGroupsReportsByTargetAndOrdersByCount() {
        LocalDateTime now = LocalDateTime.now();
        storedReport(reporter, ReportTargetType.PARTY, publicParty, ReportCategory.SCAM_PARTY, now.minusHours(3));
        storedReport(reporter2, ReportTargetType.PARTY, publicParty, ReportCategory.SCAM_PARTY, now.minusHours(2));
        storedReport(reporter3, ReportTargetType.PARTY, publicParty, ReportCategory.DRUGS, now.minusHours(1));
        storedReport(reporter, ReportTargetType.MEDIA, hostPhoto, ReportCategory.NUDITY, now.minusHours(5));

        List<Map<String, Object>> items = given().get("/api/admin/reports?size=50").then().statusCode(200)
                .header("Cache-Control", containsString("no-store"))
                .extract().jsonPath().getList("items");
        int party = indexOf(items, "PARTY", publicParty), photo = indexOf(items, "MEDIA", hostPhoto);
        assertTrue(party >= 0 && photo > party, "three reports rank above one");
        assertEquals(3, ((Number) items.get(party).get("reports")).intValue());
        assertEquals(Map.of("SCAM_PARTY", 2, "DRUGS", 1), items.get(party).get("categories"));
        assertEquals(true, items.get(party).get("targetExists"));

        given().get("/api/admin/reports?targetType=MEDIA&size=50").then().statusCode(200)
                .body("items.targetType", everyItem(is("MEDIA")));
        given().get("/api/admin/reports?targetType=PLANET").then().statusCode(400);
        given().get("/api/admin/reports?status=DISMISSED").then().statusCode(400);
        given().get("/api/admin/reports?size=51").then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "report-admin", roles = "admin")
    void reviewAndResolveMoveAllPendingReportsAndNotifyEachReporter() {
        LocalDateTime now = LocalDateTime.now();
        storedReport(reporter, ReportTargetType.PARTY, publicParty, ReportCategory.SCAM_PARTY, now.minusHours(2));
        storedReport(reporter2, ReportTargetType.PARTY, publicParty, ReportCategory.SPAM, now.minusHours(1));
        String target = "/api/admin/reports/PARTY/" + publicParty;

        given().post(target + "/review").then().statusCode(200).body("inReview", is(2));
        given().get(target).then().statusCode(200)
                .body("pending", is(2))
                .body("reports.status", everyItem(is("IN_REVIEW")))
                .body("reports.reviewStartedBy", everyItem(is("report-admin")))
                .body("reports.reporterHandle", hasItems("reporter_" + tag, "reporter2_" + tag));

        given().contentType("application/json").body(Map.of("outcome", "ACTION_TAKEN", "note", "host warned, internal"))
                .post(target + "/resolve").then().statusCode(200).body("resolved", is(2));
        given().get(target).then().statusCode(200)
                .body("pending", is(0))
                .body("reports.status", everyItem(is("ACTION_TAKEN")))
                .body("reports.resolvedBy", everyItem(is("report-admin")));
        given().contentType("application/json").body(Map.of("outcome", "DISMISSED"))
                .post(target + "/resolve").then().statusCode(409);
        given().post(target + "/review").then().statusCode(409);

        for (Long id : List.of(reporter, reporter2)) {
            List<Notification> feedback = feedbackFor(id);
            assertEquals(1, feedback.size());
            assertNull(feedback.get(0).getSender());
            assertTrue(feedback.get(0).getMessage().contains("took action"));
            assertFalse(feedback.get(0).getMessage().contains("internal"));
        }
        assertTrue(feedbackFor(host).isEmpty(), "the host is never told about reports");
    }

    @Test
    @TestSecurity(user = "report-admin", roles = "admin")
    void dismissingNotifiesWithoutActionAndNewReportsOpenANewEntry() {
        storedReport(reporter, ReportTargetType.USER, host, ReportCategory.SPAM, LocalDateTime.now().minusHours(1));
        given().contentType("application/json").body(Map.of("outcome", "DISMISSED"))
                .post("/api/admin/reports/USER/" + host + "/resolve").then().statusCode(200);
        assertTrue(feedbackFor(reporter).get(0).getMessage().contains("no violation"));

        storedReport(reporter2, ReportTargetType.USER, host, ReportCategory.SPAM, LocalDateTime.now());
        List<Map<String, Object>> items = given().get("/api/admin/reports?targetType=USER&size=50")
                .then().statusCode(200).extract().jsonPath().getList("items");
        int entry = indexOf(items, "USER", host);
        assertTrue(entry >= 0);
        assertEquals(1, ((Number) items.get(entry).get("reports")).intValue());
    }

    @Test
    @TestSecurity(user = "report-admin", roles = "admin")
    void detailKeepsTheSnapshotWhenTheTargetIsGone() {
        storedReport(reporter, ReportTargetType.MEDIA, 999_999_998L, ReportCategory.PRIVACY_VIOLATION, LocalDateTime.now());
        given().get("/api/admin/reports/MEDIA/999999998").then().statusCode(200)
                .body("targetExists", is(false)).body("label", is("label 999999998"));
        given().get("/api/admin/reports/MEDIA/999999997").then().statusCode(404);
        given().get("/api/admin/reports/PLANET/1").then().statusCode(400);
        given().contentType("application/json").body(Map.of("outcome", "MAYBE"))
                .post("/api/admin/reports/MEDIA/999999998/resolve").then().statusCode(400);
        given().contentType("application/json").body(Map.of("outcome", "DISMISSED", "note", "n".repeat(1001)))
                .post("/api/admin/reports/MEDIA/999999998/resolve").then().statusCode(400);
    }

    private static int indexOf(List<Map<String, Object>> items, String type, Long id) {
        for (int i = 0; i < items.size(); i++) {
            if (type.equals(items.get(i).get("targetType")) && ((Number) items.get(i).get("targetId")).longValue() == id) {
                return i;
            }
        }
        return -1;
    }

    // ---------- priorities ----------

    /** Priorities of the fixture targets in queue order. */
    List<Map<String, Object>> queue(String query) {
        List<Map<String, Object>> items = given().get("/api/admin/reports?size=50" + query).then().statusCode(200)
                .extract().jsonPath().getList("items");
        List<Long> own = List.of(publicParty, host, hostPhoto);
        return items.stream().filter(i -> own.contains(((Number) i.get("targetId")).longValue())).toList();
    }

    void setPriority(String target, String priority, int status) {
        given().contentType("application/json").body(Map.of("priority", priority))
                .post("/api/admin/reports/" + target + "/priority").then().statusCode(status);
    }

    @Test
    @TestSecurity(user = "priority-admin", roles = "admin")
    void severeReportsComeFirstAndCanBeFiltered() {
        LocalDateTime now = LocalDateTime.now();
        for (Long by : List.of(reporter, reporter2, reporter3)) {
            storedReport(by, ReportTargetType.PARTY, publicParty, ReportCategory.WRONG_INFORMATION, now.minusHours(3));
        }
        storedReport(reporter, ReportTargetType.MEDIA, hostPhoto, ReportCategory.PRIVACY_VIOLATION, now.minusHours(2));
        storedReport(reporter, ReportTargetType.USER, host, ReportCategory.SPAM, now.minusHours(1));
        storedReport(reporter2, ReportTargetType.USER, host, ReportCategory.VIOLENCE, now);

        assertEquals(List.of("HIGH", "NORMAL", "LOW"), queue("").stream().map(i -> i.get("priority")).toList());
        assertEquals(List.of("USER", "MEDIA", "PARTY"), queue("").stream().map(i -> i.get("targetType")).toList());
        assertEquals(List.of("PARTY"), queue("&priority=LOW").stream().map(i -> i.get("targetType")).toList());
        assertEquals(List.of("USER"), queue("&priority=high&targetType=USER&status=OPEN").stream().map(i -> i.get("targetType")).toList());
        given().get("/api/admin/reports?priority=URGENT").then().statusCode(400);
    }

    @Test
    @TestSecurity(user = "priority-admin", roles = "admin")
    void statusFilterKeepsThePriorityOfAllPendingReports() {
        LocalDateTime now = LocalDateTime.now();
        storedReport(reporter, ReportTargetType.USER, host, ReportCategory.VIOLENCE, now.minusHours(1));
        given().post("/api/admin/reports/USER/" + host + "/review").then().statusCode(200);
        storedReport(reporter2, ReportTargetType.USER, host, ReportCategory.SPAM, now);

        var open = queue("&status=OPEN");
        assertEquals(1, open.size());
        assertEquals("HIGH", open.get(0).get("priority"));
        assertEquals(1, ((Number) open.get(0).get("reports")).intValue());
        assertEquals(2, ((Number) queue("").get(0).get("reports")).intValue());
    }

    @Test
    @TestSecurity(user = "priority-admin", roles = "admin")
    void manualPriorityAppliesUntilASevereReportArrivesOrTheTargetIsResolved() {
        String target = "USER/" + host;
        String detail = "/api/admin/reports/" + target;
        storedReport(reporter, ReportTargetType.USER, host, ReportCategory.SPAM, LocalDateTime.now());
        given().get(detail).then().statusCode(200).body("priority", is("LOW")).body("priorityManual", is(false));

        setPriority(target, "HIGH", 200);
        given().get(detail).then().body("priority", is("HIGH")).body("priorityManual", is(true)).body("automaticPriority", is("LOW"));
        assertEquals("HIGH", queue("&priority=HIGH").get(0).get("priority"));
        given().get("/api/admin/audit?action=SET_REPORT_PRIORITY&targetType=USER&targetId=" + host).then().statusCode(200)
                .body("items[0].affected.previousPriority", is("LOW")).body("items[0].affected.priority", is("HIGH"))
                .body("items[0].affected.manual", is(true)).body("items[0].admin", is("priority-admin"));

        setPriority(target, "AUTOMATIC", 200);
        given().get(detail).then().body("priority", is("LOW")).body("priorityManual", is(false));

        setPriority(target, "LOW", 200);
        storedReport(reporter2, ReportTargetType.USER, host, ReportCategory.VIOLENCE, LocalDateTime.now());
        given().get(detail).then().body("priority", is("HIGH"));
        assertEquals("HIGH", queue("").get(0).get("priority"));

        setPriority(target, "LOW", 200);
        given().contentType("application/json").body(Map.of("outcome", "DISMISSED")).post(detail + "/resolve").then().statusCode(200);
        given().get(detail).then().body("priority", nullValue()).body("priorityManual", is(false));
        setPriority(target, "HIGH", 409);
        storedReport(reporter3, ReportTargetType.USER, host, ReportCategory.FAKE_PROFILE, LocalDateTime.now());
        given().get(detail).then().body("priority", is("NORMAL")).body("priorityManual", is(false));
    }

    @Test
    @TestSecurity(user = "priority-admin", roles = "admin")
    void invalidPrioritiesAreRejected() {
        storedReport(reporter, ReportTargetType.USER, host, ReportCategory.SPAM, LocalDateTime.now());
        setPriority("USER/" + host, "URGENT", 400);
        setPriority("PLANET/1", "HIGH", 400);
        given().contentType("application/json").body("{}").post("/api/admin/reports/USER/" + host + "/priority").then().statusCode(400);
        given().get("/api/admin/reports/USER/" + host).then().body("priority", is("LOW"));
    }
}
