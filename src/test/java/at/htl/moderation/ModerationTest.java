package at.htl.moderation;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.admin.AdminIdentity;
import at.htl.invitation.Invitation;
import at.htl.location.Location;
import at.htl.media.Media;
import at.htl.notification.Notification;
import at.htl.notification.SystemNotificationType;
import at.htl.party.Party;
import at.htl.report.ReportCategory;
import at.htl.report.ReportStatus;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.mockito.Mockito;

import java.nio.file.Files;
import java.nio.file.Path;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Suspensions, party cancellation and photo removal. Admin actions run through the service with a stubbed admin
 * identity; their effect is checked through the party users' own endpoints ({@code X-User-Id}).
 */
@QuarkusTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ModerationTest extends TestBase {

    @Inject EntityManager em;
    @ConfigProperty(name = "partyhub.media.upload-dir") String uploadDir;
    @Inject ModerationService moderation;
    @Inject MockMailbox mailbox;

    final String tag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    final List<Long> userIds = new ArrayList<>();
    Long host, guest, invitee, reporter, outsider;
    KeycloakAccountService keycloak;

    // ---------- fixtures ----------

    @BeforeAll
    void users() {
        QuarkusTransaction.requiringNew().run(() -> {
            User h = user("host", "kc-host-" + tag), g = user("guest", null), i = user("invitee", null),
                    r = user("reporter", null), o = user("outsider", null);
            em.flush();
            host = h.getId();
            guest = g.getId();
            invitee = i.getId();
            reporter = r.getId();
            outsider = o.getId();
            userIds.addAll(List.of(host, guest, invitee, reporter, outsider));
        });
    }

    @BeforeEach
    void stubs() {
        AdminIdentity admin = Mockito.mock(AdminIdentity.class);
        Mockito.when(admin.subject()).thenReturn("admin-sub");
        Mockito.when(admin.username()).thenReturn("moderator");
        QuarkusMock.installMockForType(admin, AdminIdentity.class);
        keycloak = Mockito.mock(KeycloakAccountService.class);
        QuarkusMock.installMockForType(keycloak, KeycloakAccountService.class);
        mailbox.clear();
    }

    @AfterEach
    void resetState() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM UserSuspension s WHERE s.user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM AdminAction a").executeUpdate();
            em.createQuery("DELETE FROM ContentReport r WHERE r.reporter.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Notification n WHERE n.recipient.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Invitation i WHERE i.party.host_user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Media m WHERE m.party.host_user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("SELECT p FROM Party p WHERE p.host_user.id IN :ids", Party.class).setParameter("ids", userIds)
                    .getResultList().forEach(em::remove);
        });
    }

    @AfterAll
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> TestCleanup.removeUsers(em, userIds));
    }

    User user(String name, String keycloakId) {
        User u = new User();
        u.setUsername(name + "_" + tag);
        u.setDistinctName(name + "_" + tag);
        u.setDisplayName("Person " + name);
        u.setEmail(name + "_" + tag + "@example.test");
        u.setKeycloakId(keycloakId);
        em.persist(u);
        return u;
    }

    /** A public party of the host, starting {@code startInHours} from now, joined by guest; invitee has a pending invite. */
    long party(String title, long startInHours, Long endInHours) {
        return QuarkusTransaction.requiringNew().call(() -> {
            Location location = new Location();
            location.setAddress("Moderation street");
            location.setLatitude(48.3);
            location.setLongitude(14.3);
            em.persist(location);
            Party p = new Party();
            p.setTitle(title + " " + tag);
            p.setHost_user(em.find(User.class, host));
            p.setVisibility("PUBLIC");
            p.setLocation(location);
            p.setTime_start(LocalDateTime.now().plusHours(startInHours));
            if (endInHours != null) p.setTime_end(LocalDateTime.now().plusHours(endInHours));
            p.getUsers().add(em.find(User.class, guest));
            em.persist(p);
            Invitation invitation = new Invitation();
            invitation.setParty(p);
            invitation.setSender(em.find(User.class, host));
            invitation.setRecipient(em.find(User.class, invitee));
            invitation.setStatus("PENDING");
            em.persist(invitation);
            em.flush();
            return p.getId();
        });
    }

    long media(long partyId) {
        return QuarkusTransaction.requiringNew().call(() -> {
            Media m = new Media(em.find(Party.class, partyId), em.find(User.class, guest), "moderation-" + tag + ".png");
            em.persist(m);
            em.flush();
            return m.getId();
        });
    }

    void report(at.htl.report.ReportTargetType type, long id, ReportCategory category) {
        given().header("X-User-Id", reporter).contentType("application/json")
                .body(java.util.Map.of("targetType", type.name(), "targetId", id, "category", category.name()))
                .post("/api/reports").then().statusCode(201);
    }

    ModerationService.SuspensionResult suspend(long userId, SuspensionDuration duration) {
        return suspend(userId, SuspensionLength.of(duration));
    }

    ModerationService.SuspensionResult suspend(long userId, SuspensionLength length) {
        return QuarkusTransaction.requiringNew().call(() -> moderation.suspend(userId, new ModerationRequests.Suspend(
                length.duration(), length.amount(), length.unit(), ReportCategory.HARASSMENT, "Please be kind to others.", "internal: three complaints"),
                LocalDateTime.now()));
    }

    List<Notification> notifications(long userId, SystemNotificationType type) {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT n FROM Notification n WHERE n.recipient.id = :id AND n.type = :type", Notification.class)
                .setParameter("id", userId).setParameter("type", type).getResultList());
    }

    boolean exists(Class<?> type, long id) {
        return QuarkusTransaction.requiringNew().call(() -> em.find(type, id) != null);
    }

    // ---------- suspensions ----------

    @Test
    void suspensionCancelsPartiesDuringItAndHidesLaterOnes() {
        long soon = party("Soon", 72, null);
        long running = party("Running", -2, null);
        long later = party("Later", 20 * 24, null);
        long over = party("Over", -48, -40L);

        var result = suspend(host, SuspensionDuration.DAYS_7);

        assertEquals(List.of(running, soon), result.canceledParties().stream().map(ModerationService.CanceledParty::id).toList());
        assertFalse(exists(Party.class, soon));
        assertFalse(exists(Party.class, running));
        assertTrue(exists(Party.class, later));
        assertTrue(exists(Party.class, over), "parties that are over are left alone");

        // Guests and pending invitees: one neutral notice per canceled party, no reason, nothing about the host.
        for (long user : List.of(guest, invitee)) {
            List<Notification> notices = notifications(user, SystemNotificationType.PARTY_CANCELED_HOST_UNAVAILABLE);
            assertEquals(2, notices.size());
            notices.forEach(n -> {
                assertNull(n.getSender());
                assertTrue(n.getMessage().endsWith("was canceled."), n.getMessage());
                assertFalse(n.getMessage().toLowerCase().contains("suspend"));
            });
        }
        assertTrue(notifications(host, SystemNotificationType.PARTY_CANCELED_HOST_UNAVAILABLE).isEmpty());

        // The later party is hidden from everyone while the host is suspended.
        given().header("X-User-Id", guest).get("/api/parties/" + later).then().statusCode(404);
        given().header("X-User-Id", outsider).get("/api/parties?q=Later " + tag).then().statusCode(200)
                .body("id", not(hasItem((int) later)));
        given().header("X-User-Id", outsider).get("/api/parties/recommended?q=Later " + tag).then().statusCode(200)
                .body("id", not(hasItem((int) later)));
    }

    @Test
    void hiddenPartyIsUnreachableEverywhereAndSuspendedGuestsLeaveGuestLists() {
        long later = party("Hidden", 20 * 24, null);
        long photo = media(later);
        suspend(host, SuspensionDuration.DAYS_7);

        for (String path : List.of("", "/media", "/joined-members", "/invited-members", "/favorite", "/bring-along", "/join/status")) {
            given().header("X-User-Id", guest).get("/api/parties/" + later + path).then().statusCode(404);
        }
        given().header("X-User-Id", outsider).post("/api/parties/" + later + "/join").then().statusCode(404);
        given().header("X-User-Id", outsider).put("/api/parties/" + later + "/favorite").then().statusCode(404);
        given().header("X-User-Id", guest).get("/api/media/" + photo).then().statusCode(404);
        given().header("X-User-Id", guest).get("/api/media/" + photo + "?variant=preview").then().statusCode(404);
        given().header("X-User-Id", outsider).get("/api/users/" + host + "/parties").then().statusCode(404);

        // A suspended guest stays joined but is not listed to others.
        QuarkusTransaction.requiringNew().run(() -> moderation.lift(host, new ModerationRequests.Lift(null), LocalDateTime.now()));
        given().header("X-User-Id", outsider).get("/api/parties/" + later + "/joined-members").then().statusCode(200)
                .body("userId", hasItem(guest.intValue()));
        suspend(guest, SuspensionDuration.DAYS_7);
        given().header("X-User-Id", outsider).get("/api/parties/" + later + "/joined-members").then().statusCode(200)
                .body("userId", not(hasItem(guest.intValue())));
    }

    @Test
    void suspendedUserSeesOnlyTheSuspensionAndOthersCannotFindThem() {
        suspend(host, SuspensionDuration.DAYS_7);

        given().header("X-User-Id", host).get("/api/users/me").then().statusCode(403)
                .body("error", is("ACCOUNT_SUSPENDED"))
                .body("durationLabel", is("7 days"))
                .body("categoryLabel", is("Harassment or bullying"))
                .body("message", is("Please be kind to others."))
                .body(not(containsString("internal")));
        given().header("X-User-Id", host).contentType("application/json")
                .body(java.util.Map.of("targetType", "USER", "targetId", guest, "category", "SPAM"))
                .post("/api/reports").then().statusCode(403).body("error", is("ACCOUNT_SUSPENDED"));
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200)
                .body("suspended", is(true)).body("permanent", is(false)).body("endsAt", notNullValue());

        given().header("X-User-Id", outsider).get("/api/users/" + host).then().statusCode(404);
        given().header("X-User-Id", outsider).get("/api/users?q=host_" + tag).then().statusCode(200)
                .body("id", not(hasItem(host.intValue())));

        // E-mail with the same information; e-mails stop otherwise.
        var mails = mailbox.getMailsSentTo("host_" + tag + "@example.test");
        assertEquals(1, mails.size());
        assertTrue(mails.get(0).getText().contains("7 days"));
        assertFalse(mails.get(0).getText().contains("internal"));
    }

    @Test
    void secondSuspensionIsRefusedAndLiftingRestoresAccessButNotCanceledParties() {
        long soon = party("Soon", 24, null);
        long later = party("Later", 20 * 24, null);
        suspend(host, SuspensionDuration.DAYS_7);

        var conflict = assertThrows(jakarta.ws.rs.WebApplicationException.class, () -> suspend(host, SuspensionDuration.YEAR_1));
        assertEquals(409, conflict.getResponse().getStatus());

        QuarkusTransaction.requiringNew().run(() -> moderation.lift(host, new ModerationRequests.Lift("cleared up"), LocalDateTime.now()));
        given().header("X-User-Id", host).get("/api/users/me").then().statusCode(200);
        given().header("X-User-Id", guest).get("/api/parties/" + later).then().statusCode(200);
        assertFalse(exists(Party.class, soon), "canceled parties stay canceled");
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200).body("suspended", is(false));
    }

    @Test
    void extendingAppliesTheRuleAgain() {
        long later = party("Later", 20 * 24, null);
        suspend(host, SuspensionDuration.DAYS_7);
        assertTrue(exists(Party.class, later));

        var preview = QuarkusTransaction.requiringNew().call(() -> moderation.suspensionPreview(host, SuspensionLength.of(SuspensionDuration.MONTH_1), LocalDateTime.now()));
        assertEquals(1, preview.parties());
        assertEquals(2, preview.people());

        var changed = QuarkusTransaction.requiringNew().call(() -> moderation.change(host,
                new ModerationRequests.ChangeSuspension(SuspensionDuration.MONTH_1, null, null, null), LocalDateTime.now()));
        assertEquals(1, changed.canceledParties().size());
        assertFalse(exists(Party.class, later));
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200)
                .body("canceledParties.title", hasItem("Later " + tag));
    }

    @Test
    void expiredSuspensionsEndWithoutAnyAction() {
        QuarkusTransaction.requiringNew().run(() -> em.persist(new UserSuspension(em.find(User.class, guest),
                LocalDateTime.now().minusDays(8), SuspensionLength.of(SuspensionDuration.DAYS_7), ReportCategory.SPAM, null, null, "s", "a")));
        given().header("X-User-Id", guest).get("/api/users/me").then().statusCode(200);
    }

    @Test
    void permanentSuspensionDisablesKeycloakAndLiftingEnablesIt() {
        var result = suspend(host, SuspensionDuration.PERMANENT);
        assertEquals("DISABLED", result.keycloak());
        assertNull(result.endsAt());
        Mockito.verify(keycloak).setEnabled("kc-host-" + tag, false);
        Mockito.verify(keycloak).logoutSessions("kc-host-" + tag);

        var lifted = QuarkusTransaction.requiringNew().call(() -> moderation.lift(host, new ModerationRequests.Lift(null), LocalDateTime.now()));
        assertEquals("ENABLED", lifted.keycloak());
        Mockito.verify(keycloak).setEnabled("kc-host-" + tag, true);

        // Users without a Keycloak account (seed data) are still suspended in PartyHub.
        assertEquals("NO_ACCOUNT", suspend(guest, SuspensionDuration.PERMANENT).keycloak());
    }

    @Test
    void keycloakFailureDoesNotUndoTheSuspension() {
        Mockito.doThrow(new KeycloakAccountService.KeycloakUnavailableException("down"))
                .when(keycloak).setEnabled(Mockito.anyString(), Mockito.anyBoolean());
        assertEquals("FAILED", suspend(host, SuspensionDuration.PERMANENT).keycloak());
        given().header("X-User-Id", host).get("/api/users/me").then().statusCode(403);
    }

    @Test
    void categoryMustFitUsers() {
        var invalid = assertThrows(jakarta.ws.rs.WebApplicationException.class, () -> QuarkusTransaction.requiringNew().run(() ->
                moderation.suspend(host, new ModerationRequests.Suspend(SuspensionDuration.DAYS_7, null, null,
                        ReportCategory.PRIVACY_VIOLATION, null, null), LocalDateTime.now())));
        assertEquals(400, invalid.getResponse().getStatus());
    }

    // ---------- custom lengths ----------

    ModerationService.SuspensionResult change(long userId, SuspensionLength length, LocalDateTime now) {
        return QuarkusTransaction.requiringNew().call(() -> moderation.change(userId, new ModerationRequests.ChangeSuspension(
                length.duration(), length.amount(), length.unit(), null), now));
    }

    @Test
    void customSuspensionIsShownAsEnteredAndCancelsOnlyPartiesDuringIt() {
        long running = party("Running", -2, null);
        long soon = party("Soon", 3, null);

        LocalDateTime before = LocalDateTime.now();
        var result = suspend(host, SuspensionLength.custom(5, SuspensionLength.Unit.MINUTES));
        assertEquals("5 minutes", result.durationLabel());
        assertEquals("NOT_NEEDED", result.keycloak());
        Mockito.verifyNoInteractions(keycloak);
        assertFalse(result.endsAt().isBefore(before.plusMinutes(5)));
        assertFalse(result.endsAt().isAfter(LocalDateTime.now().plusMinutes(5)));
        assertEquals(List.of(running), result.canceledParties().stream().map(ModerationService.CanceledParty::id).toList());
        assertTrue(exists(Party.class, soon));

        given().header("X-User-Id", host).get("/api/users/me").then().statusCode(403)
                .body("permanent", is(false)).body("durationLabel", is("5 minutes"));
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200)
                .body("durationLabel", is("5 minutes")).body("remainingSeconds", allOf(greaterThan(200), lessThanOrEqualTo(301)));
        assertTrue(mailbox.getMailsSentTo("host_" + tag + "@example.test").get(0).getText().contains("for 5 minutes."));
    }

    @Test
    void customSuspensionEndsByItself() {
        QuarkusTransaction.requiringNew().run(() -> em.persist(new UserSuspension(em.find(User.class, guest),
                LocalDateTime.now().minusMinutes(6), SuspensionLength.custom(5, SuspensionLength.Unit.MINUTES),
                ReportCategory.SPAM, null, null, "s", "a")));
        given().header("X-User-Id", guest).get("/api/users/me").then().statusCode(200);
    }

    @Test
    void changingCountsFromTheStartAndRejectsLengthsThatAreOver() {
        var original = suspend(host, SuspensionDuration.DAYS_7);
        LocalDateTime nextDay = LocalDateTime.now().plusDays(1);

        var changed = change(host, SuspensionLength.custom(3, SuspensionLength.Unit.DAYS), nextDay);
        // The database keeps microseconds, the first result still has the clock's nanoseconds.
        var difference = java.time.Duration.between(original.endsAt().minusDays(4), changed.endsAt()).abs();
        assertTrue(difference.compareTo(java.time.Duration.ofMillis(1)) < 0, "off by " + difference);
        long entries = auditEntries();

        for (SuspensionLength over : List.of(SuspensionLength.custom(5, SuspensionLength.Unit.MINUTES),
                SuspensionLength.custom(24, SuspensionLength.Unit.HOURS))) {
            var rejected = assertThrows(jakarta.ws.rs.WebApplicationException.class, () -> change(host, over, nextDay));
            assertEquals(400, rejected.getResponse().getStatus());
            var preview = assertThrows(jakarta.ws.rs.WebApplicationException.class, () -> QuarkusTransaction.requiringNew()
                    .call(() -> moderation.suspensionPreview(host, over, nextDay)));
            assertEquals(400, preview.getResponse().getStatus());
        }
        assertEquals(entries, auditEntries(), "rejected changes are not audited");
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200)
                .body("suspended", is(true)).body("durationLabel", is("3 days"));
    }

    @Test
    void changingAPermanentSuspensionToACustomOneEnablesKeycloak() {
        suspend(host, SuspensionDuration.PERMANENT);
        assertEquals("ENABLED", change(host, SuspensionLength.custom(1, SuspensionLength.Unit.HOURS), LocalDateTime.now()).keycloak());
        given().header("X-User-Id", host).get("/api/account/suspension").then().statusCode(200)
                .body("permanent", is(false)).body("durationLabel", is("1 hour"));
    }

    long auditEntries() {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery("SELECT count(a) FROM AdminAction a", Long.class).getSingleResult());
    }

    // ---------- parties and photos ----------

    @Test
    void adminCancellationNotifiesHostGuestsAndInviteesAndResolvesReports() {
        long partyId = party("Scam", 48, null);
        report(at.htl.report.ReportTargetType.PARTY, partyId, ReportCategory.SCAM_PARTY);

        var affected = QuarkusTransaction.requiringNew().call(() -> moderation.cancelParty(partyId,
                new ModerationRequests.CancelParty(ReportCategory.SCAM_PARTY, "No such venue exists.", "checked the address"),
                LocalDateTime.now()));
        assertEquals(3, affected.get("notified"));
        assertEquals(1, affected.get("resolvedReports"));
        assertFalse(exists(Party.class, partyId));

        for (long user : List.of(guest, invitee)) {
            String message = notifications(user, SystemNotificationType.PARTY_CANCELED_BY_ADMIN).get(0).getMessage();
            assertTrue(message.contains("was canceled by PartyHub"));
            assertTrue(message.contains("Fake or scam party"));
            assertTrue(message.contains("No such venue exists."));
            assertFalse(message.contains("checked the address"));
        }
        assertTrue(notifications(host, SystemNotificationType.PARTY_CANCELED_BY_ADMIN).get(0).getMessage()
                .startsWith("PartyHub canceled your party"));
        assertTrue(notifications(reporter, SystemNotificationType.REPORT_REVIEWED).get(0).getMessage().contains("took action"));
        assertEquals(ReportStatus.ACTION_TAKEN, QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                "SELECT r.status FROM ContentReport r WHERE r.targetId = :id", ReportStatus.class)
                .setParameter("id", partyId).getSingleResult()));
    }

    @Test
    void photoRemovalNotifiesTheUploader() throws Exception {
        long partyId = party("Gallery", 48, null);
        long photo = media(partyId);
        Path full = Files.createDirectories(Path.of(uploadDir)).resolve("moderation-" + tag + ".png");
        Path preview = full.resolveSibling(full.getFileName() + ".preview");
        Files.writeString(full, "full");
        Files.writeString(preview, "preview");
        report(at.htl.report.ReportTargetType.MEDIA, photo, ReportCategory.PRIVACY_VIOLATION);

        QuarkusTransaction.requiringNew().run(() -> moderation.removeMedia(photo,
                new ModerationRequests.RemoveMedia(ReportCategory.PRIVACY_VIOLATION, null), LocalDateTime.now()));
        assertFalse(exists(Media.class, photo));
        assertFalse(Files.exists(full));
        assertFalse(Files.exists(preview));
        assertTrue(notifications(guest, SystemNotificationType.MEDIA_REMOVED_BY_ADMIN).get(0).getMessage()
                .contains("Privacy violation"));
        assertEquals(1, notifications(reporter, SystemNotificationType.REPORT_REVIEWED).size());
    }

    // ---------- audit log ----------

    @Test
    void everyActionIsAuditedWithSnapshotsInTheSameTransaction() {
        long partyId = party("Audited", 48, null);
        suspend(guest, SuspensionDuration.DAYS_7);
        QuarkusTransaction.requiringNew().run(() -> moderation.cancelParty(partyId,
                new ModerationRequests.CancelParty(ReportCategory.SPAM, null, "note"), LocalDateTime.now()));

        List<AdminAction> actions = QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                "SELECT a FROM AdminAction a ORDER BY a.id", AdminAction.class).getResultList());
        assertEquals(List.of(AdminAction.Type.SUSPEND_USER, AdminAction.Type.CANCEL_PARTY),
                actions.stream().map(AdminAction::getAction).toList());
        assertEquals("moderator", actions.get(0).getAdminUsername());
        assertEquals("guest_" + tag, actions.get(0).getSnapshot().get("handle"));
        assertEquals("Audited " + tag, actions.get(1).getSnapshot().get("title"));
        assertEquals("note", actions.get(1).getInternalNote());

        // The audit entry joins the action's transaction: it cannot be written on its own.
        AdminAuditLog log = io.quarkus.arc.Arc.container().instance(AdminAuditLog.class).get();
        assertThrows(jakarta.transaction.TransactionalException.class, () -> log.record(new AdminAuditLog.Entry(
                AdminAction.Type.LIFT_SUSPENSION, at.htl.moderation.AuditTarget.USER, 1, null, null, null, null, null),
                LocalDateTime.now()));
    }
}
